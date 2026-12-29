# How AI was used to make Karaoke Stage

Some people would rather not use software made with AI. This page is here so they can decide with the facts in front of them. It is updated when a new kind of work starts.

## What generative AI models did

- **Code:** wrote most of the app: the library and its storage in the browser, the player, the reading of LRC lyrics, the microphone pitch detection and scoring, the slider for separate vocals, the themes, the settings, and the part that lets the web app open with no internet. Also the desktop app's shell, the Docker image, and the workflows that build and publish them.
- **Tests:** wrote the automated tests.
- **Audits:** looked for bugs in the finished app, reported them ([`AUDIT.md`](AUDIT.md) is the report of October 2026), and fixed the ones Michael chose.
- **Look:** designed the screens, the falling snow and confetti, and the landing page, and put together the desktop app's icon. They also drew the microphone icon of the web app, as code ([`assets/icon/icon.svg`](assets/icon/icon.svg)).
- **Text:** drafted the README, the landing page, the words in the app and this page.
- **Songs:** wrote [`tools/make_songs.py`](tools/make_songs.py), which makes the backing tracks, times the words and lists the notes for scoring. It made the 77 free songs that come with the app. The models also wrote the words and tunes of two of them, *Easter Egg Hunt* and *Halloween on Hallow Hill* ([`tools/seasonal.txt`](tools/seasonal.txt)). The program builds every sound from sine waves and noise, by fixed rules; no AI model makes the audio.

More than one model was used.

## What I did

I had the idea for Karaoke Stage and direct the work. I decide what goes in, and which of the models' proposals and fixes to keep. Songs to sing from the start were my idea too, and so were an Easter and a Halloween song. The rest use the songbook of another of my projects, [Two Voices](https://github.com/retroverse-studios/two-voices). I review, edit and approve what is published.

Michael Borck

## What AI did not make

- [cdgraphics](https://www.npmjs.com/package/cdgraphics), which reads and draws CDG files, was written by other people, and so were [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/) and [Tauri](https://tauri.app/), which the app is built with.
- The CD+Graphics and LRC formats are the work of others, long before this app.
- The typefaces are Quicksand and Mountains of Christmas, by their own designers, under the SIL Open Font License.
- The songs' tunes and words are by their composers and writers, or traditional. Two Voices lists each one in its [`SOURCES.md`](https://github.com/retroverse-studios/two-voices/blob/main/SOURCES.md). The exceptions are the two songs above, the words of *Deck the Den*, and the RetroVerse Originals pack, which generative AI models wrote.

## How the work is checked

- I check the app by using it. I do not review the code line by line; the automated checks below do that job.
- `npm test` runs 156 tests. They cover the reading and checking of lyrics files, storing the library and moving an older one over, pitch detection and scoring, the melody files, playing separate vocals in step, streaks, song titles, folder and ZIP import, category matching, styles and eras, reading an MP3's tags, the free songs, the app's messages, and the notice of a new version.
- `npm run typecheck` checks the code's types. The web site, the Docker image and the desktop apps are published only if this and the tests pass.
- Before version 1.0.2, a program drove the built app in Chrome: adding, playing and deleting songs, scoring with a recorded tone in place of a microphone, measuring that the player fits six window sizes, and reloading the app and playing a song with its web server switched off.
- Before version 1.0.3, a program ran folder import, playing and deleting in the browser engine that the Mac app uses. Before version 1.0.4, ZIP import was checked the same way, there and in Chrome. So were the messages for a sound output that fails, before version 1.0.5, with the failure made by the program.
- Before version 1.1.0, for the vocal slider, a program played a song together with an upside-down copy of itself, in Chrome and in the Mac app's engine. The two cancelled out after every pause and jump, so they stay in step. For scoring with a melody file, it used the lead vocal of a real song in place of a singer: 95% to 97% in tune. With nobody singing and the speakers in the microphone's hearing, the same song still scored 27% to 70%, which is why the app suggests headphones.
- For the songs, the app's own pitch detector was run over each finished track and compared with the tune as written. It heard the right note at least 92% of the time in every song. A program also added all the packs, in Chrome and in a test build of the Mac app. The two new tunes were compared with every tune in the songbook, and a line of *Easter Egg Hunt* that matched *The Battle Hymn of the Republic* was rewritten. A likeness to a song outside the songbook may have been missed.
- Before version 1.2.1, a program moved libraries saved by the older version over to the new storage, in Chrome, in the Mac app's engine and in a test build of the Mac app, and checked that the songs and stars were still there. It also used the windows and the player from the keyboard in Chrome, and checked that the Mac keeps its screen on while a song plays and lets it sleep afterwards.

Mistakes may remain. If you find one, please [open an issue](https://github.com/retroverse-studios/karaoke-stage/issues) or send a pull request.

## The project history

Some commits carry a co-author line for the model that helped. The earliest, and some later ones, do not. Treat the whole of Karaoke Stage as made with AI help.
