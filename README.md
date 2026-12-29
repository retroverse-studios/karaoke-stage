# Karaoke Stage

A modern, themed karaoke player supporting CDG+MP3 and LRC formats. Built with React 19, TypeScript, and Vite. Store your karaoke collection in the browser and sing along with synchronized lyrics.

**Try it now:** https://retroverse-studios.github.io/karaoke-stage/ — landing page with the web app, desktop downloads, and self-hosting instructions.

## Features

- **Multi-Format Support** - CDG (CD+Graphics) for classic karaoke, LRC for text-based lyrics (including enhanced LRC word timing)
- **Vocal Slider** - Songs that come with their vocals in a separate file get a slider, from a plain instrumental up to the original recording
- **Singing Score** - Optional microphone pitch detection compares your singing to the song's melody in real time (or to the backing track, for songs with no melody file), with a live pitch meter, streak confetti, and an end-of-song score
- **Themed Categories** - Organize songs by occasion: Christmas, Easter, Birthday, Halloween, Romance, Kids, Neon Party, and more
- **Style and Era Filters** - Show just the Rock, or just the 80s, in any category. Both are read from the MP3's own tags when it has them
- **Favourites** - Star the songs you like, and show just those
- **Custom Categories** - Create your own categories with custom names, emojis, colors, and particle effects
- **Free Songs** - 77 songs to sing right away: carols, nursery rhymes, folk songs, music hall and more
- **Bulk Import** - Import entire folders or ZIP files of karaoke songs with automatic MP3+CDG/LRC pair detection
- **Auto-Categorization** - Smart keyword matching automatically suggests categories based on song titles
- **Made for the Big Screen** - A full screen button, and the screen stays awake while a song plays
- **Dark/Light Mode** - Toggle between dark and light themes
- **Works Offline** - Songs are stored on your device (IndexedDB), and after the first visit the web app opens with no internet. Install it from the browser's menu to run it in its own window. When a newer version has been stored, the library offers to reload
- **Responsive Design** - Works on desktop and tablet devices

## Getting Started

### Prerequisites

- Node.js 20.19+ or 22.12+
- A modern browser

### Installation

```bash
# From a clone of this repository
cd karaoke-stage

# Install dependencies
npm install

# Start development server
npm run dev
```

The app will be available at `http://localhost:3000`

### Building for Production

```bash
npm run build
```

The built files will be in the `dist/` folder.

### Checks

```bash
npm run typecheck   # TypeScript (strict mode)
npm test            # unit tests (vitest)
```

## Usage

### Adding Songs

1. Click **"Add Song"** button
2. **Folder Import**: Click "Select Folder" to import multiple songs at once
3. **ZIP Import**: Click "Select ZIP" and choose one or more ZIP files, such as the karaoke packs [VoxSplit](https://github.com/michael-borck/voxsplit) makes from an ordinary song. Safari may unzip a download by itself; use "Select Folder" for that
4. **Single Upload**: Select an MP3 and a CDG or LRC file, enter a title, and choose categories, a style and a year

An MP3's genre and year tags fill in its style and year. Many karaoke files have no such tags, and some give the year of the karaoke recording and not of the song, so check them.

### Free Songs

**"Browse free songs"**, in an empty library and in the Add Song window, offers 77 songs in 12 packs. Add one pack or all of them (73 MB):

| Pack | Songs | Such as |
|------|-------|---------|
| Christmas | 6 | Jingle Bells, Deck the Halls, Good King Wenceslas |
| Easter and Halloween | 2 | Easter Egg Hunt, Halloween on Hallow Hill |
| Birthday and Party | 6 | Happy Birthday to You, For He's a Jolly Good Fellow, Auld Lang Syne |
| Nursery Rhymes | 9 | Twinkle, Twinkle, Little Star, Mary Had a Little Lamb, Row, Row, Row Your Boat |
| Lullabies | 9 | Brahms' Lullaby, Rock-a-bye, Baby, All Through the Night |
| Campfire and Folk | 8 | Oh My Darling, Clementine, Home on the Range, Low Bridge, Everybody Down |
| Music Hall | 4 | Daisy Bell, Oh! I Do Like to Be Beside the Seaside, In the Good Old Summer Time |
| Around the World | 9 | Sur le Pont d'Avignon, Funiculi, Funicula, Sakura Sakura |
| Australian Bush Songs | 4 | Waltzing Matilda, Click Go the Shears, Botany Bay |
| Marching Songs | 6 | When Johnny Comes Marching Home, The Grand Old Duke of York, The British Grenadiers |
| Hymns and Spirituals | 8 | Amazing Grace, All Things Bright and Beautiful, Michael, Row the Boat Ashore |
| RetroVerse Originals | 6 | The Odd Sock, Rain on the Roof, Pass It On |

They have synthesised backing with a guide tune, timed lyrics, and a melody for the singing score. The web app downloads a pack only when you add it, and then keeps it for offline use; the desktop app has them all inside. Nearly all are old songs in the public domain. The RetroVerse Originals, *Deck the Den*'s words and the two songs in Easter and Halloween are the studio's own. `CREDITS.txt` in each [pack](public/song-packs) says where every tune and its words come from.

### Supported Formats

| Format | Description | File Types |
|--------|-------------|------------|
| **CDG** | Classic karaoke with graphics | `.mp3` + `.cdg` |
| **LRC** | Text-based lyrics (basic and enhanced word timing) | `.mp3` + `.lrc` |

LRC times can be written `[00:12.34]` or `[00:12:34]`. A file with no times in it is refused, because the lyrics could not follow the music.

Both files must have the same base name (e.g., `song.mp3` and `song.cdg`). When a folder contains both a `.cdg` and an `.lrc` for the same song, CDG wins.

Songs are titled from the file name, without a zero-padded track number (`Song - 01.mp3` becomes "Song"). The folder or ZIP name is used only when the file name says nothing, as in `Jingle Bells/track01.mp3`.

### Karaoke Packs

A pack from [VoxSplit](https://github.com/michael-borck/voxsplit) can hold two more files beside the MP3 and LRC, all with the same base name. Both are optional, and both are kept by folder and ZIP import:

| File | What it adds |
|------|--------------|
| `song.vocals.mp3` | The lead vocals on their own. The player shows a **Vocals** slider and remembers its level |
| `song.melody.json` | The notes the lead sings. The singing score uses them |

If a song is already in your library without these files, importing the pack offers to update it. That replaces the song's music and lyrics too; its title and categories stay.

### Making Your Own Songs

`tools/make_songs.py` makes songs, each an MP3 with syllable-timed LRC lyrics and a melody file, from the songbook of [Two Voices](https://github.com/retroverse-studios/two-voices). It needs Python with numpy, ffmpeg, and a copy of Two Voices next to this folder:

```bash
python3 tools/make_songs.py                  # seven Christmas songs, in songs/christmas/
python3 tools/make_songs.py "Amazing Grace"  # one song, from any volume, in songs/more/
python3 tools/make_songs.py --packs          # the free songs, in public/song-packs/
```

It makes any song that has words. The two songs in `tools/seasonal.txt` were written for this app. Git ignores the `songs/` folder. Import from it with **Add Song → Select Folder**. `CREDITS.txt`, beside the songs, says where each tune and its words come from. "We Wish You a Merry Christmas" may still be in copyright in the United States until the end of 2030, so check before you share it; it is not in the packs. Nor are the sea shanties, whose tunes have still to be checked against old prints.

### On a TV or Projector

The button with four corners, at the top right of the library and the player, fills the screen, which stays full from one song to the next. It is left out where the browser doesn't offer full screen, and in the player on narrow screens.

The screen stays awake while a song plays. In a browser this needs HTTPS or `localhost`, and the browser can refuse, for example when the battery is low.

In the player, **Space** plays and pauses. **Escape** leaves full screen, or else goes back to the library.

### Singing Score

Click **"Enable Mic"** in the player to turn on pitch detection. The app finds your pitch by autocorrelation, compares it to the song, shows a live meter, and presents a score summary when the song ends. Microphone audio never leaves the browser.

> **How accurate is the score?** It's a party score, not a judge. Singing the right note an octave up or down counts as in tune, and moments when you don't sing aren't counted.
>
> - **With a melody file**, your pitch is compared to the notes the lead sings. Within about a semitone counts as in tune, and the app allows for a microphone that runs up to 0.2 seconds late.
> - **Without one**, it is compared to the dominant pitch of the whole backing track (bass and drums included), so scores vary by arrangement. Tracks with a clear guide vocal or lead instrument score most sensibly.
>
> **Wear headphones.** The microphone also hears the song from your speakers and can score that instead of you, most of all when the vocals are turned up.

### Keeping Your Library

Songs are stored in the browser (IndexedDB). After your first import the app asks the browser to keep that data, and **Settings → General → Library Storage** shows whether it agreed. Unprotected data can be cleared when the disk runs low, and Safari clears sites that go unused for about a week. Keep your original song folder so you can re-import. If the disk fills up mid-import, the import stops and tells you how many songs were saved.

Version 1.2.1 keeps the list of songs apart from their files, so that a big library opens quickly. It rearranges an existing library the first time it opens, which can take a few seconds. After that, an older version of the app can't open the library.

### Organizing Songs

- Use the category bar to filter songs by theme. The app reopens on the one you used last
- Use the **Style** and **Era** lists beside the search box to narrow down any category. They offer only what your library holds, so they appear once a song has a style or a year
- Click the tag icon on a song card to change its categories, style and year. A song with no category appears under All Songs
- Click **Edit several** to give many songs a style or a year at once. Search or filter first, and "Select all" takes just the songs shown
- Click the star on a song card to make it a favourite. The ⭐ button at the end of the category bar then shows your starred songs from every category
- Click the pencil icon to rename songs
- Create custom categories in Settings > Custom Categories

### Settings

Click **Settings** at the top right to access:
- **General**: Dark/light mode, category display format
- **Show/Hide**: Toggle visibility of categories in the navigation bar
- **Custom Categories**: Create and edit categories with custom emoji, color, and particle effects

## Tech Stack

- **React 19** - UI framework
- **TypeScript** (strict) - Type safety
- **Vite** - Build tool and dev server
- **Tailwind CSS v4** - Styling (compiled at build time via `@tailwindcss/vite`)
- **Vitest** - Unit tests
- **IndexedDB** - Client-side storage for songs
- **Web Audio API** - Microphone capture and pitch detection
- **cdgraphics** - CDG file parsing and rendering
- **File System Access API** - Folder import in Chrome and Edge; elsewhere a folder file input

## Project Structure

```
karaoke-stage/
├── components/
│   ├── Atmosphere.tsx     # Falling particle effects + confetti bursts
│   ├── DialogHost.tsx     # In-app messages and confirmations
│   ├── EditSongsBar.tsx   # Gives several songs a style or year at once
│   ├── ErrorBoundary.tsx  # Crash containment for library/player
│   ├── FullScreenButton.tsx # Fills the screen, where the browser can
│   ├── KaraokeStage.tsx   # Main karaoke player
│   ├── Modal.tsx          # The window that Settings, Add Songs and others share
│   ├── PitchMeter.tsx     # Live pitch match meter
│   ├── SettingsModal.tsx  # Settings UI
│   ├── SingingSummary.tsx # End-of-song score modal
│   ├── SongCard.tsx       # Song list item
│   ├── SongDetailsFields.tsx # The style and year fields
│   ├── SongPacksModal.tsx # The free songs
│   └── UploadModal.tsx    # Single upload + folder and ZIP import UI
├── formats/
│   ├── types.ts           # Renderer interfaces
│   ├── CdgRenderer.ts     # CDG format support
│   ├── LrcRenderer.ts     # LRC format support (+ tests)
│   ├── lyricsFile.ts      # Reads and checks lyrics files on import (+ tests)
│   └── index.ts           # Format factory / detection
├── hooks/
│   ├── usePitchDetection.ts # Mic capture, pitch analysis, scoring
│   ├── useSettings.ts       # Persistent user settings
│   ├── useSongLibrary.ts    # Song CRUD over the storage service
│   └── useWakeLock.ts       # Keeps the screen on while a song plays
├── services/
│   ├── storage.ts           # StorageService interface (swappable for Electron/Tauri)
│   └── IndexedDBStorage.ts  # IndexedDB implementation (+ tests)
├── utils/
│   ├── audioCheck.ts      # Tells a damaged MP3 from a failed sound output
│   ├── categoryMatcher.ts # Keyword-based categorization (+ tests)
│   ├── dialogs.ts         # Queue behind DialogHost (+ tests)
│   ├── folderImport.ts    # Folder scanning logic (+ tests)
│   ├── id3.ts             # Reads genre and year from an MP3's tags (+ tests)
│   ├── melody.ts          # Reads a pack's melody and compares a singer to it (+ tests)
│   ├── offline.ts         # Registers the service worker, notices updates (+ tests)
│   ├── pitchDetection.ts  # Autocorrelation pitch detection (+ tests)
│   ├── songDetails.ts     # The styles and eras (+ tests)
│   ├── songTitle.ts       # Song titles from file names (+ tests)
│   ├── songPacks.ts       # Loads the free songs; songPacks.json lists them (+ tests)
│   ├── storageHealth.ts   # Full-disk detection, persistent storage
│   ├── streak.ts          # Singing streak counter (+ tests)
│   ├── twoTrackPlayer.ts  # Plays a song and its separate vocals in step (+ tests)
│   └── zip.ts             # Reads ZIP files (+ tests)
├── tools/
│   ├── make_songs.py      # Makes the free songs, from the Two Voices songbook
│   └── seasonal.txt       # The Easter and Halloween songs, as notes and words
├── App.tsx                # Main app component
├── constants.tsx          # Theme definitions
├── types.ts               # TypeScript types
├── sw.template.js         # Service worker; the build writes it out as sw.js
└── index.tsx              # Entry point
```

## Ways to Run It

### Web (GitHub Pages)

Pushed to `main`, the site auto-deploys via `.github/workflows/pages.yml`: the landing
page (`landing/`) is served at the site root and the app at `/app/`.

### Docker (self-hosted party box)

```bash
curl -O https://raw.githubusercontent.com/retroverse-studios/karaoke-stage/main/docker-compose.yml
docker compose up -d
# open http://localhost:8080
```

Images are published to `ghcr.io/retroverse-studios/karaoke-stage` (amd64 + arm64) by
`.github/workflows/docker.yml`. Note: microphone scoring needs a secure
context, and so does opening offline — they work on `localhost`, but LAN devices over plain HTTP get playback only.
Front it with an HTTPS reverse proxy (Caddy, Traefik) to enable them everywhere.

### Desktop (Tauri)

Installers for macOS (Apple Silicon + Intel), Windows, and Linux are built by
`.github/workflows/release.yml` when a `v*` tag is pushed, and land on GitHub Releases.
The landing page's download button picks the right one automatically.

Local development:

```bash
npm run desktop:dev     # dev app in a native window
npm run desktop:build   # build installers locally (requires Rust)
```

On an exFAT/external volume, set `CARGO_TARGET_DIR` to an internal disk first — macOS
`._*` metadata files inside `target/` break the build (the `desktop:*` scripts clean the
source tree automatically).

On macOS the WebView is WebKit, which has no `showDirectoryPicker`, so folder import there
uses a file input that accepts folders.

## Browser Support

| Feature | Chrome | Edge | Firefox | Safari |
|---------|--------|------|---------|--------|
| Core playback | Yes | Yes | Yes | Yes |
| Folder and ZIP import | Yes | Yes | Yes | Yes |
| Singing score (mic) | Yes | Yes | Yes | Yes |

## Who made this, and how

Michael Borck had the idea for Karaoke Stage and directs the work. Generative AI models wrote most of the code and text, and he reviews, edits and approves what is published. [`AI-USE.md`](AI-USE.md) says which parts the models made, what they did not make, and how the work is checked.

More of what he makes this way is at [2600.retroverse.studio](https://2600.retroverse.studio/) and [worlds.retroverse.studio](https://worlds.retroverse.studio/), and he wrote about the method in [*Design the Game, Direct the AI*](https://michael-borck.github.io/design-the-game-direct-ai/).

## License

MIT License - see [LICENSE](LICENSE) file for details.

## Acknowledgments

- [cdgraphics](https://www.npmjs.com/package/cdgraphics) - CDG parsing library
- CDG format specification for karaoke graphics
