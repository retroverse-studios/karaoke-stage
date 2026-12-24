#!/usr/bin/env python3
"""make_carols: make karaoke songs (MP3 + LRC) from a Two Voices songbook.

The tunes, chords and words come from the Two Voices project
(https://github.com/retroverse-studios/two-voices), read with its own parser,
so every syllable is timed to the note it is sung on. The backing track is
synthesised here, with no samples: a guide melody, a soft chord pad, a bass
and, for the lively songs, sleigh bells.

Usage:
  python3 tools/make_carols.py                      every Christmas song
  python3 tools/make_carols.py "Silent Night"       one song
Needs numpy and ffmpeg. Writes to songs/christmas/, which git ignores.
"""
import argparse
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RATE = 44100

# Per song: semitones to transpose for ordinary voices (top note about D5),
# how much slower than the cartridge to sing it, and whether it has bells.
STYLE = {
    "Jingle Bells": (2, 1.1, True),
    "We Wish You a Merry Christmas": (0, 1.05, True),
    "Deck the Halls": (-3, 1.1, True),
    "Good King Wenceslas": (0, 1.05, False),
    "Silent Night": (-3, 1.2, False),
    "Hark! The Herald Angels Sing": (-2, 1.1, False),
    "Deck the Den": (-3, 1.1, True),
}
CHORD = re.compile(r"^([A-G])([#b]?)(m?)(7?)(?::(\d+))?$")
INTRO_BARS = 4
# Levels. The app scores a singer against the strongest pitch in the whole mix,
# so the backing stays well under the guide melody.
PAD, BASS, WET = 0.03, 0.10, 0.08


# ------------------------------------------------------------------ the score

def chord_events(songc, song, bar_lens):
    """(start, length, pitch classes with the root first), in sixteenths."""
    _, per_beat = songc.bar_units(song["time"])
    out, t = [], 0
    bars = [b.split() for b in song["chords"].split("|") if b.split()]
    if len(bars) != len(bar_lens):
        sys.exit(f"{song['title']}: {len(bars)} chord bars, {len(bar_lens)} melody bars")
    for bar, length in zip(bars, bar_lens):
        if bar != ["-"]:
            segs = []
            for tok in bar:
                m = CHORD.match(tok)
                if not m:
                    sys.exit(f"{song['title']}: cannot read the chord '{tok}'")
                root = songc.NOTE_PC[m[1]] + {"#": 1, "b": -1, "": 0}[m[2]]
                tones = [root, root + (3 if m[3] else 4), root + 7] + ([root + 10] if m[4] else [])
                segs.append((tones, int(m[5]) * per_beat if m[5] else None))
            unset = sum(1 for s in segs if s[1] is None)
            left = length - sum(s[1] or 0 for s in segs)
            at = t
            for tones, units in segs:
                units = units or left // unset
                out.append((at, units, tones))
                at += units
        t += length
    return out


def syllables(verse):
    """Per word: [(text, index of the note it starts on)]."""
    words, note, carry = [], 0, False
    for tok in verse["text"].replace("/", " / ").split():
        core = tok.replace("|", "")
        if tok == "/" or not core:
            continue
        if core == "_":
            note += 1
            continue
        split = core.endswith("-")
        if not carry:
            words.append([])
        for part in core.rstrip("-").split("-"):
            if part != "_":
                words[-1].append([part, note])
            note += 1
        carry = split
    return words


def lyric_lines(songbook, song, verse):
    """The verse's lines, each a list of (text, note index) segments."""
    words, timing = songbook.verse_words(song, verse)
    sylls = syllables(verse)
    if len(words) != len(sylls):
        sys.exit(f"{song['title']}: {len(words)} words but {len(sylls)} read here")
    for word, parts in zip(words, sylls):
        # the songbook restores hyphens ("newborn" is written "new-born")
        rest = word["text"]
        for i, part in enumerate(parts):
            end = rest.index(part[0]) + len(part[0])
            if i == len(parts) - 1:
                end = len(rest)
            part[0], rest = rest[:end], rest[end:]
        word["parts"] = parts
    lines = []
    for line in songbook.break_lines_by_bars(words, timing):
        segs = []
        for i, word in enumerate(line):
            for j, (text, note) in enumerate(word["parts"]):
                lead = " " if i and not j else ""
                segs.append([lead + text, note])
        segs[0][0] = songbook.fix_line(segs[0][0])
        lines.append(segs)
    return lines


# ------------------------------------------------------------------ the sound

def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def envelope(n, attack, release):
    env = np.ones(n)
    a, r = min(n // 2, int(attack * RATE)), min(n // 2, int(release * RATE))
    env[:a] = np.linspace(0, 1, a, endpoint=False)
    if r:
        env[-r:] *= np.linspace(1, 0, r) ** 1.5
    return env


def add(buf, start, sound):
    i = int(start * RATE)
    n = min(len(sound), len(buf) - i)
    if n > 0:
        buf[i:i + n] += sound[:n]


def lead(midi, secs):
    """The guide melody: a flute-like tone with a bell on its front."""
    n = int(secs * RATE)
    t = np.arange(n) / RATE
    f = hz(midi)
    vibrato = 0.004 * np.sin(2 * np.pi * 5 * t) * np.clip((t - 0.25) / 0.3, 0, 1)
    phase = 2 * np.pi * np.cumsum(f * (1 + vibrato)) / RATE
    tone = sum(a * np.sin(k * phase) for k, a in ((1, 1.0), (2, 0.35), (3, 0.14), (4, 0.05)))
    bell = np.exp(-t * 5) * (0.5 * np.sin(phase) + 0.25 * np.sin(4 * phase))
    return (tone * (0.75 + 0.25 * np.exp(-t * 2)) + bell) * envelope(n, 0.015, 0.07)


def pad(midi, secs, drift):
    n = int(secs * RATE)
    t = np.arange(n) / RATE
    f = hz(midi) * 2 ** (drift / 1200)
    tone = sum(np.sin(2 * np.pi * f * k * t + k) / k ** 1.8 for k in range(1, 6))
    return tone * envelope(n, 0.12, 0.2)


def bass(midi, secs):
    n = int(secs * RATE)
    t = np.arange(n) / RATE
    f = hz(midi)
    tone = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(4 * np.pi * f * t) + 0.2 * np.sin(6 * np.pi * f * t)
    return tone * np.exp(-t * 2.2) * envelope(n, 0.008, 0.06)


def sleigh_bell(rng):
    n = int(0.16 * RATE)
    t = np.arange(n) / RATE
    ring = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f in (5230, 6470, 7910, 9340))
    return ring * np.exp(-t * 28) * envelope(n, 0.002, 0.02)


def reverb(dry, rng, wet):
    n = int(1.6 * RATE)
    size = 1 << (len(dry) + n).bit_length()
    spectrum = np.fft.rfft(dry, size)
    out = []
    for _ in range(2):
        tail = rng.standard_normal(n) * np.exp(-np.arange(n) / RATE * 4.5)
        # soften the tail so it doesn't hiss
        tail = np.convolve(tail, np.ones(12) / 12, "same")
        tail /= np.sqrt(np.sum(tail ** 2))
        out.append(np.fft.irfft(spectrum * np.fft.rfft(tail, size), size)[:len(dry)] * wet)
    return out


# ------------------------------------------------------------------- one song

def stamp(secs):
    cs = int(round(secs * 100))
    return f"{cs // 6000:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def make(source, title, outdir):
    sys.path.insert(0, os.path.join(source, "tools"))
    import songbook
    import songc
    song = next(s for s in songc.parse_file(os.path.join(source, "songs", "christmas.txt"))["songs"]
                if s["title"] == title)
    shift, slower, bells = STYLE.get(title, (0, 1.1, False))
    unit = int(song["tempo"]) / 60 / 4 * slower     # seconds per sixteenth
    bar, _ = songc.bar_units(song["time"])
    beat = 6 if song["time"].endswith("/8") else 4  # sixteenths per felt beat

    # Lay out the intro (the tune's last bars) and the verses on one timeline.
    # Every section starts on a bar line; a pickup is moved to just before one.
    melody, chords, lyrics, at = [], [], [], 0
    first_notes, total, bar_lens = songbook.melody_notes(song, song["verses"][0])
    pickup = bar_lens[0] if bar_lens[0] < bar else 0
    cut = sum(bar_lens[:-INTRO_BARS])
    base = chord_events(songc, song, bar_lens)
    melody += [(n["start"] - cut, n["units"], n["midi"])
               for n in first_notes if n["midi"] is not None and n["start"] >= cut]
    chords += [(s - cut, u, c) for s, u, c in base if s >= cut]
    at = -(-(total - cut) // bar) * bar + bar       # and a bar to breathe in
    for verse in song["verses"]:
        notes, total, lens = songbook.melody_notes(song, verse)
        if lens != bar_lens:
            sys.exit(f"{title}: a verse's bars differ from the first verse's")
        start = at - pickup
        sung = [n for n in notes if n["midi"] is not None]
        melody += [(start + n["start"], n["units"], n["midi"]) for n in sung]
        chords += [(start + s, u, c) for s, u, c in base]
        for segs in lyric_lines(songbook, song, verse):
            lyrics.append([(start + sung[k]["start"], text) for text, k in segs])
        at += -(-(total - pickup) // bar) * bar + bar

    # --- sound
    rng = np.random.default_rng(1)
    length = int((at * unit + 2.5) * RATE)
    tune, back = np.zeros(length), np.zeros(length)
    for s, u, m in melody:
        add(tune, s * unit, lead(m + shift, u * unit * 0.96))
    for s, u, tones in chords:
        root = 40 + (tones[0] + shift - 40) % 12
        for i, pc in enumerate(tones):
            m = 55 + (pc + shift - 55) % 12
            for drift in (-4, 4):
                add(back, s * unit, PAD * pad(m, u * unit + 0.15, drift + i))
        for k in range(0, u, beat * 2 if bar % 8 == 0 else bar):
            low = root if k % bar == 0 else root + 7 if root + 7 <= 52 else root - 5
            span = min(u - k, beat * 2 if bar % 8 == 0 else bar)
            add(back, (s + k) * unit, BASS * bass(low, span * unit))
    if bells:
        for k in range(0, at - bar, 4):
            add(back, k * unit, (0.05 if k % bar == 0 else 0.028) * sleigh_bell(rng))
    dry = 0.42 * tune + back
    left, right = reverb(dry, rng, WET)
    mix = np.stack([dry + left, dry + right], axis=1)
    mix *= 0.72 / np.abs(mix).max()

    os.makedirs(outdir, exist_ok=True)
    base_path = os.path.join(outdir, title)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-",
         "-b:a", "160k", "-metadata", f"title={title}", "-metadata", "artist=RetroVerse Studios",
         "-metadata", "genre=Karaoke", base_path + ".mp3"],
        input=mix.astype("<f4").tobytes(), check=True)

    # --- words
    out = [f"[ti:{title}]", "[ar:RetroVerse Studios]", f"[00:00.00]\u266a {title} \u266a"]
    for line in lyrics:
        # A line's words must appear a moment before they are sung
        head = max(0, line[0][0] * unit - 0.15)
        out.append(f"[{stamp(head)}]" + "".join(f"<{stamp(t * unit)}>{text}" for t, text in line))
    out.append(f"[{stamp((at - bar) * unit + 0.5)}]")
    with open(base_path + ".lrc", "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    return title, length / RATE, len(lyrics), " ".join(song["source"].split())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("titles", nargs="*", help="songs to make (default: all)")
    ap.add_argument("--source", default=os.path.join(ROOT, "..", "two-voices"), help="the Two Voices project")
    ap.add_argument("-o", "--out", default=os.path.join(ROOT, "songs", "christmas"))
    args = ap.parse_args()
    sys.path.insert(0, os.path.join(args.source, "tools"))
    sys.dont_write_bytecode = True
    import songc
    known = [s["title"] for s in songc.parse_file(os.path.join(args.source, "songs", "christmas.txt"))["songs"]]
    for t in args.titles:
        if t not in known:
            sys.exit(f"no song called '{t}'; there are: {', '.join(known)}")
    titles = args.titles or known
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        done = list(pool.map(make, [args.source] * len(titles), titles, [args.out] * len(titles)))
    for title, secs, lines, _ in done:
        print(f"{title}: {int(secs // 60)}:{int(secs % 60):02d}, {lines} lines")
    if not args.titles:
        with open(os.path.join(args.out, "CREDITS.txt"), "w", encoding="utf-8") as f:
            f.write("Tunes and words, from the Two Voices songbook\n\n")
            f.writelines(f"{title}\n  {source}\n\n" for title, _, _, source in done)


if __name__ == "__main__":
    main()
