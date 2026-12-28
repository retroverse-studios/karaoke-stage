#!/usr/bin/env python3
"""make_songs: make karaoke songs (MP3, LRC and melody) from the Two Voices songbook.

The tunes, chords and words come from the Two Voices project
(https://github.com/retroverse-studios/two-voices), read with its own parser,
so every syllable is timed to the note it is sung on. The backing track is
synthesised here, with no samples: a guide melody, a soft chord pad, a bass
and, for the lively songs, sleigh bells.

Usage:
  python3 tools/make_songs.py                       every Christmas song
  python3 tools/make_songs.py "Amazing Grace"       one song, from any volume
  python3 tools/make_songs.py --packs               the song packs that come with the app
Needs numpy and ffmpeg. Writes to songs/, which git ignores, except for
--packs, which writes public/song-packs/ and utils/songPacks.json.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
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
    "Happy Birthday to You": (3, 1.1, False),
    "Auld Lang Syne": (0, 1.05, False),
    "Twinkle, Twinkle, Little Star": (2, 1.1, False),
    "Daisy Bell": (-2, 1.1, False),
}
# Songs with no style of their own are moved so that their middle note is this
MIDDLE_NOTE = 66
SLOWER = 1.1
TIMES = {t: 2 for t in ("Happy Birthday to You", "Hickory Dickory Dock", "Humpty Dumpty", "Baa, Baa, Black Sheep",
                        "The Grand Old Duke of York", "Bye, Baby Bunting")}     # too short to sing once
LINE_BARS = {"Easter Egg Hunt": 2}      # bars to a line of words, where the songbook's rule breaks them badly
MELODY_STEP = 0.02                      # seconds between pitches in the melody file
# The packs that come with the app: volume, name, emoji, categories, style. The
# categories are the app's (constants.tsx), and so are the styles
# (utils/songDetails.ts); a song in no category is under All Songs. Children's
# songs have no style, or most of the packs would be folk.
PACKS = [
    ("christmas", "Christmas", "\U0001f384", ["christmas"], "hymns"),
    ("seasonal", "Easter and Halloween", "\U0001f383", [], None),
    ("birthday-party", "Birthday and Party", "\U0001f382", ["party"], None),
    ("nursery-rhymes", "Nursery Rhymes", "\U0001f411", ["kids"], None),
    ("lullabies", "Lullabies", "\U0001f319", ["kids"], None),
    ("campfire", "Campfire and Folk", "\U0001f525", [], "folk"),
    ("music-hall", "Music Hall", "\U0001f3a9", [], "musicals"),
    ("around-the-world", "Around the World", "\U0001f30d", [], "folk"),
    ("bush-songs", "Australian Bush Songs", "\U0001f998", [], "folk"),
    ("marching", "Marching Songs", "\U0001f941", [], "folk"),
    ("hymns", "Hymns and Spirituals", "\U0001f54a\ufe0f", [], "hymns"),
    ("originals", "RetroVerse Originals", "\u2728", ["kids"], None),
]
# Where a song's categories or style differ from its pack's
CATEGORIES = {
    "Easter Egg Hunt": ["easter"], "Halloween on Hallow Hill": ["halloween"],
    "Happy Birthday to You": ["birthday"], "For He's a Jolly Good Fellow": ["birthday", "party"],
    "Pop Goes the Weasel": ["kids"], "Here We Go Round the Mulberry Bush": ["kids"],
    "This Old Man": ["kids"], "She'll Be Coming Round the Mountain": ["kids"],
    "Daisy Bell": ["love"], "In the Good Old Summer Time": ["love"],
    "Sur le Pont d'Avignon": ["kids"], "Alouette": ["kids"], "La Cucaracha": ["party"],
    "The Grand Old Duke of York": ["kids"], "Yankee Doodle": ["kids"],
    "Go Tell It on the Mountain": ["christmas"], "Pass It On": ["kids", "party"], "Toast It Slow": [],
}
STYLES = {
    "Jingle Bells": None, "Deck the Halls": "folk", "Deck the Den": None,
    "For He's a Jolly Good Fellow": "folk", "Auld Lang Syne": "folk", "When the Saints Go Marching In": "hymns",
    "The Grand Old Duke of York": None, "Toast It Slow": "folk",
    "It's a Long Way to Tipperary": "musicals", "Over There": "musicals",
}
# An early year for each song, from the songbook's notes: when its words were
# first printed or, where the notes don't say, the print they were read from.
# The app shows only the decade, or "Before 1950". A song not here is from 2026.
YEARS = {
    "Jingle Bells": 1857, "Deck the Halls": 1862, "Good King Wenceslas": 1853, "Silent Night": 1818,
    "Hark! The Herald Angels Sing": 1739, "Happy Birthday to You": 1901, "For He's a Jolly Good Fellow": 1846,
    "Auld Lang Syne": 1796, "Pop Goes the Weasel": 1852, "Here We Go Round the Mulberry Bush": 1849,
    "When the Saints Go Marching In": 1923, "Twinkle, Twinkle, Little Star": 1806, "Mary Had a Little Lamb": 1830,
    "Row, Row, Row Your Boat": 1852, "Hickory Dickory Dock": 1744, "Frere Jacques": 1869,
    "Old MacDonald Had a Farm": 1917, "London Bridge Is Falling Down": 1879, "Humpty Dumpty": 1797,
    "Baa, Baa, Black Sheep": 1744, "Brahms' Lullaby": 1868, "Rock-a-bye, Baby": 1887, "All Through the Night": 1884,
    "Sweet and Low": 1850, "Golden Slumbers": 1603, "Sleep, Baby, Sleep": 1918, "Bye, Baby Bunting": 1909,
    "Fais dodo": 1870, "Lavender's Blue": 1877, "Oh My Darling, Clementine": 1884, "Home on the Range": 1910,
    "Low Bridge, Everybody Down": 1912, "On Top of Old Smoky": 1916, "Red River Valley": 1896,
    "Down in the Valley": 1909, "This Old Man": 1906, "She'll Be Coming Round the Mountain": 1927,
    "Daisy Bell": 1892, "Oh! I Do Like to Be Beside the Seaside": 1907, "In the Good Old Summer Time": 1902,
    "Waiting at the Church": 1906, "Sur le Pont d'Avignon": 1911, "Funiculi, Funicula": 1880, "Sakura Sakura": 1888,
    "Alouette": 1879, "Molly Malone": 1876, "Muss i denn": 1824, "Santa Lucia": 1849, "La Cucaracha": 1921,
    "Loch Lomond": 1909, "Waltzing Matilda": 1895, "Click Go the Shears": 1891, "Botany Bay": 1885,
    "Bound for South Australia": 1888, "When Johnny Comes Marching Home": 1863, "The Grand Old Duke of York": 1913,
    "The British Grenadiers": 1859, "Yankee Doodle": 1756, "It's a Long Way to Tipperary": 1912, "Over There": 1917,
    "Amazing Grace": 1779, "All Things Bright and Beautiful": 1848, "Michael, Row the Boat Ashore": 1867,
    "Swing Low, Sweet Chariot": 1872, "Abide with Me": 1847, "Go Tell It on the Mountain": 1909,
    "Down by the Riverside": 1918, "The Battle Hymn of the Republic": 1862,
}
# May be in copyright in the United States until the end of 2030
NOT_IN_PACKS = {"We Wish You a Merry Christmas"}
PACK_DIR = os.path.join(ROOT, "public", "song-packs")
PACK_LIST = os.path.join(ROOT, "utils", "songPacks.json")
# One channel and a low rate: plain synthesised sound loses nothing you would hear
PACK_SOUND = ["-ac", "1", "-b:a", "64k"]

CHORD = re.compile(r"^([A-G])([#b]?)(m?)(7?)(?::(\d+))?$")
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


LETTER_PAIRS = {"ae": "\u00e4", "oe": "\u0153"}


def syllables(songbook, song, verse):
    """Per word: [[text, index of the note it starts on]]."""
    words, note, carry, share = [], 0, False, False
    for tok in verse["text"].replace("/", " / ").split():
        core = tok.replace("|", "")
        if tok == "/" or not core:
            continue
        if core == "_":
            note += 1
            continue
        # "+" at the end: the next word starts on this word's last note
        share_next = core.endswith("+") and len(core) > 1
        core = core.rstrip("+")
        split = core.endswith("-")
        if not carry:
            words.append([])
        for part in core.rstrip("-").split("-"):
            if share:
                note -= 1
                share = False
            if part != "_":
                words[-1].append([songbook.STAND_INS.get(part, part), note])
            note += 1
        carry, share = split, share_next
    joins = songbook.JOIN_NEXT.get(song["title"], set())
    i = 0
    while i < len(words) - 1:
        if "".join(text for text, _ in words[i]) in joins:
            words[i] += words.pop(i + 1)
        i += 1
    return words


def verse_chords(songc, song, verse, bar_lens):
    """A verse with a tune of its own may have its own chords too."""
    return chord_events(songc, {**song, "chords": verse.get("chords", song["chords"])}, bar_lens)


def spell(parts, text):
    """Give the parts of a word the word's proper spelling, which may add
    hyphens ("newborn" is written "new-born") and accents ("Maedele")."""
    out, at = [], 0
    for part, note in parts:
        start = at
        while part:
            same = 2 if part[:2] in LETTER_PAIRS and text[at:at + 1] == LETTER_PAIRS[part[:2]] else 1
            if same == 1 and text[at] == "-" != part[0]:
                at += 1
                continue
            part = part[same:]
            at += 1
        out.append([text[start:at], note])
    out[-1][0] += text[at:]
    return out


def lyric_lines(songbook, song, verse):
    """The verse's lines, each a list of (text, note index) segments."""
    words, timing = songbook.verse_words(song, verse)
    sylls = syllables(songbook, song, verse)
    songbook.accent(words, songbook.ACCENTS.get(song["title"]))
    if len(words) != len(sylls):
        sys.exit(f"{song['title']}: {len(words)} words but {len(sylls)} read here")
    for word, parts in zip(words, sylls):
        word["parts"] = spell(parts, word["text"])
    how = songbook.BREAKS.get(song["title"])
    if how and how[0] != "dp":
        how = None      # wide lines, for the page and not the screen
    if song["title"] in LINE_BARS:
        how = (LINE_BARS[song["title"]], None)
    lines = []
    for line in songbook.break_lines_by_bars(words, timing, how=how):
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


def find_songs(source):
    """Every song in the songbook, and this project's own, by title, with its volume."""
    sys.path.insert(0, os.path.join(source, "tools"))
    sys.dont_write_bytecode = True
    import songc
    folder = os.path.join(source, "songs")
    files = [os.path.join(folder, name) for name in sorted(os.listdir(folder)) if not name.startswith(".")]
    files.append(os.path.join(HERE, "seasonal.txt"))
    return {song["title"]: (os.path.basename(path)[:-4], song)
            for path in files if path.endswith(".txt") for song in songc.parse_file(path)["songs"]}


def lay_out(source, title):
    """Every note, chord and word of a song on one timeline, in sixteenths."""
    _, song = find_songs(source)[title]
    import songbook
    import songc
    if song["verses"][0]["text"].strip().lower() == "none":
        sys.exit(f"{title} has no words to sing")
    all_notes = [n["midi"] for v in song["verses"] for n in songbook.melody_notes(song, v)[0] if n["midi"]]
    middle = (min(all_notes) + max(all_notes)) / 2
    shift, slower, bells = STYLE.get(title, (round(MIDDLE_NOTE - middle), SLOWER, False))
    unit = int(song["tempo"]) / 60 / 4 * slower     # seconds per sixteenth
    bar, _ = songc.bar_units(song["time"])
    beat = 6 if song["time"].endswith("/8") else 4  # sixteenths per felt beat

    # Lay out the intro (the tune's last bars) and the verses on one timeline.
    # Every section starts on a bar line; a pickup is moved to just before one.
    melody, chords, lyrics, at = [], [], [], 0
    first_notes, total, bar_lens = songbook.melody_notes(song, song["verses"][0])
    # Enough bars to find the note in, whatever the tempo
    intro = min(next((n for n in (2, 4) if n * bar * unit >= 6), 8), len(bar_lens) - 1)
    cut = sum(bar_lens[:-intro])
    base = verse_chords(songc, song, song["verses"][0], bar_lens)
    melody += [(n["start"] - cut, n["units"], n["midi"])
               for n in first_notes if n["midi"] is not None and n["start"] >= cut]
    chords += [(s - cut, u, c) for s, u, c in base if s >= cut]
    at = -(-(total - cut) // bar) * bar + bar       # and a bar to breathe in
    first_sung = len(melody)                        # the intro is not for singing
    for verse in song["verses"] * TIMES.get(title, 1):
        notes, total, lens = songbook.melody_notes(song, verse)
        base = verse_chords(songc, song, verse, lens)
        pickup = lens[0] if lens[0] < bar else 0
        start = at - pickup
        sung = [n for n in notes if n["midi"] is not None]
        melody += [(start + n["start"], n["units"], n["midi"]) for n in sung]
        chords += [(start + s, u, c) for s, u, c in base]
        for segs in lyric_lines(songbook, song, verse):
            lyrics.append([(start + sung[k]["start"], text) for text, k in segs])
        at += -(-(total - pickup) // bar) * bar + bar
    return song, unit, bar, beat, shift, bells, melody, first_sung, chords, lyrics, at


def make(source, title, outdir, sound):
    song, unit, bar, beat, shift, bells, melody, first_sung, chords, lyrics, at = lay_out(source, title)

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
         *sound, "-metadata", f"title={title}", "-metadata", "artist=RetroVerse Studios",
         "-metadata", "genre=Karaoke", base_path + ".mp3"],
        input=mix.astype("<f4").tobytes(), check=True)

    # --- the notes to sing, for scoring
    pitches = [None] * (int(length / RATE / MELODY_STEP) + 1)
    for s, u, m in melody[first_sung:]:
        for i in range(round(s * unit / MELODY_STEP), round((s + u * 0.96) * unit / MELODY_STEP)):
            pitches[i] = m + shift
    with open(base_path + ".melody.json", "w", encoding="utf-8") as f:
        json.dump({"format": "karaoke-melody", "version": 1, "step": MELODY_STEP, "midi": pitches},
                  f, separators=(",", ":"))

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


def make_all(jobs, source, sound):
    """Make every (title, folder), with a CREDITS.txt in each folder. Gives the titles' lengths."""
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        n = len(jobs)
        done = list(pool.map(make, [source] * n, [t for t, _ in jobs], [f for _, f in jobs], [sound] * n))
    for title, secs, lines, _ in done:
        print(f"{title}: {int(secs // 60)}:{int(secs % 60):02d}, {lines} lines")
    for folder in dict.fromkeys(f for _, f in jobs):
        with open(os.path.join(folder, "CREDITS.txt"), "w", encoding="utf-8") as f:
            f.write("Where the tunes and words come from\n\n")
            f.writelines(f"{title}\n  {credit}\n\n"
                         for (title, _, _, credit), (_, home) in zip(done, jobs) if home == folder)


def describe(title, categories, style):
    style = STYLES.get(title, style)
    return {"title": title, "categories": CATEGORIES.get(title, categories),
            **({"style": style} if style else {}), "year": YEARS.get(title, 2026)}


def make_packs(source):
    known = find_songs(source)
    packs = [(volume, name, emoji, categories, style,
              [t for t, (v, song) in known.items() if v == volume and t not in NOT_IN_PACKS
               and song["verses"][0]["text"].strip().lower() != "none"])
             for volume, name, emoji, categories, style in PACKS]
    os.makedirs(PACK_DIR, exist_ok=True)
    listing = []
    with tempfile.TemporaryDirectory() as work:
        make_all([(t, os.path.join(work, volume)) for volume, *_, titles in packs for t in titles],
                 source, PACK_SOUND)
        for volume, name, emoji, categories, style, titles in packs:
            path = os.path.join(PACK_DIR, volume + ".zip")
            with zipfile.ZipFile(path, "w") as z:
                for file in sorted(os.listdir(os.path.join(work, volume))):
                    # A fixed date, so the same songs always give the same file
                    info = zipfile.ZipInfo(file, (2026, 1, 1, 0, 0, 0))
                    info.compress_type = zipfile.ZIP_STORED if file.endswith(".mp3") else zipfile.ZIP_DEFLATED
                    info.external_attr = 0o644 << 16
                    with open(os.path.join(work, volume, file), "rb") as f:
                        z.writestr(info, f.read())
            listing.append({"id": volume, "name": name, "emoji": emoji, "bytes": os.path.getsize(path),
                            "songs": [describe(t, categories, style) for t in titles]})
    with open(PACK_LIST, "w", encoding="utf-8") as f:
        json.dump(listing, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{sum(len(p['songs']) for p in listing)} songs, {sum(p['bytes'] for p in listing) / 1e6:.0f} MB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("titles", nargs="*", help="songs to make (default: all the Christmas ones)")
    ap.add_argument("--packs", action="store_true", help="make the song packs that come with the app")
    ap.add_argument("--source", default=os.path.join(ROOT, "..", "two-voices"), help="the Two Voices project")
    ap.add_argument("-o", "--out", help="where to write (default: songs/christmas, or songs/more for named songs)")
    args = ap.parse_args()
    if args.packs:
        if args.titles or args.out:
            ap.error("--packs takes no titles and no --out")
        return make_packs(args.source)
    known = find_songs(args.source)
    for t in args.titles:
        if t not in known:
            sys.exit(f"no song called '{t}'; there are: {', '.join(known)}")
    christmas = [t for t, (volume, _) in known.items() if volume == "christmas"]
    out = args.out or os.path.join(ROOT, "songs", "more" if args.titles else "christmas")
    make_all([(t, out) for t in args.titles or christmas], args.source, ["-b:a", "160k"])


if __name__ == "__main__":
    main()
