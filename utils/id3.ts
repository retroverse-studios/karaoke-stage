/**
 * Reads a song's genre and year from the tags inside its MP3. These come as
 * an ID3v2 tag at the start of the file, an older ID3v1 tag at the end, or
 * both. Many karaoke files have neither.
 */

import { parseYear, SongDetails, styleFromGenre } from './songDetails';

/** Genres that a tag may give by number */
const GENRES = (
  'Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|'
  + 'Rap|Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|'
  + 'Trip-Hop|Vocal|Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|'
  + 'Noise|Alt. Rock|Bass|Soul|Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|'
  + 'Darkwave|Techno-Industrial|Electronic|Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta Rap|'
  + 'Top 40|Christian Rap|Pop/Funk|Jungle|Native American|Cabaret|New Wave|Psychedelic|Rave|Showtunes|'
  + 'Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|Rock & Roll|Hard Rock|Folk|Folk-Rock|'
  + 'National Folk|Swing|Fast-Fusion|Bebop|Latin|Revival|Celtic|Bluegrass|Avantgarde|Gothic Rock|'
  + 'Progressive Rock|Psychedelic Rock|Symphonic Rock|Slow Rock|Big Band|Chorus|Easy Listening|Acoustic|'
  + 'Humour|Speech|Chanson|Opera|Chamber Music|Sonata|Symphony|Booty Bass|Primus|Porn Groove|Satire|'
  + 'Slow Jam|Club|Tango|Samba|Folklore|Ballad|Power Ballad|Rhythmic Soul|Freestyle|Duet|Punk Rock|'
  + 'Drum Solo|A Cappella|Euro-House|Dance Hall|Goa|Drum & Bass|Club-House|Hardcore|Terror|Indie|BritPop|'
  + 'Afro-Punk|Polsk Punk|Beat|Christian Gangsta Rap|Heavy Metal|Black Metal|Crossover|'
  + 'Contemporary Christian|Christian Rock|Merengue|Salsa|Thrash Metal|Anime|JPop|Synthpop|Abstract|'
  + 'Art Rock|Baroque|Bhangra|Big Beat|Breakbeat|Chillout|Downtempo|Dub|EBM|Eclectic|Electro|Electroclash|'
  + 'Emo|Experimental|Garage|Global|IDM|Illbient|Industro-Goth|Jam Band|Krautrock|Leftfield|Lounge|'
  + 'Math Rock|New Romantic|Nu-Breakz|Post-Punk|Post-Rock|Psytrance|Shoegaze|Space Rock|Trop Rock|'
  + 'World Music|Neoclassical|Audiobook|Audio Theatre|Neue Deutsche Welle|Podcast|Indie Rock|G-Funk|'
  + 'Dubstep|Garage Rock|Psybient'
).split('|');

const GENRE_FRAMES = ['TCON', 'TCO'];
// The year the song first came out, before the year of this recording
const YEAR_FRAMES = ['TDOR', 'TORY', 'TOR', 'TDRC', 'TYER', 'TYE'];

const latin1 = (bytes: Uint8Array) => new TextDecoder('windows-1252').decode(bytes);

/** Sizes in tags use seven bits of each byte, or in some versions all eight */
const readSize = (bytes: Uint8Array, bits: 7 | 8) => bytes.reduce((size, byte) => size * 2 ** bits + byte, 0);

/** Tags may put a zero after each 0xFF, so that players don't take it for sound */
const withoutPadding = (bytes: Uint8Array) => bytes.filter((byte, i) => byte !== 0 || bytes[i - 1] !== 0xff);

function decodeText(frame: Uint8Array): string {
  const text = frame.subarray(1);
  switch (frame[0]) {
    case 1: return new TextDecoder(text[0] === 0xfe ? 'utf-16be' : 'utf-16le').decode(text);
    case 2: return new TextDecoder('utf-16be').decode(text);
    case 3: return new TextDecoder().decode(text);
    default: return latin1(text);
  }
}

/** The text frames of an ID3v2 tag that are wanted here, by name */
async function readFrames(file: Blob): Promise<Map<string, string>> {
  const frames = new Map<string, string>();
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (header.length < 10 || latin1(header.subarray(0, 3)) !== 'ID3') return frames;
  const [version, , flags] = header.subarray(3);
  let tag = new Uint8Array(await file.slice(10, 10 + readSize(header.subarray(6), 7)).arrayBuffer());
  if (flags & 0x80 && version < 4) tag = withoutPadding(tag);

  const nameBytes = version === 2 ? 3 : 4;
  const headBytes = version === 2 ? 6 : 10;
  const sizeBits = version === 4 ? 7 : 8;
  let at = 0;
  if (flags & 0x40 && version > 2) {
    at = readSize(tag.subarray(0, 4), sizeBits) + (version === 3 ? 4 : 0);
  }
  while (at + headBytes < tag.length && tag[at] !== 0) {
    const name = latin1(tag.subarray(at, at + nameBytes));
    const size = readSize(tag.subarray(at + nameBytes, at + 2 * nameBytes), sizeBits);
    const frameFlags = version === 4 ? tag[at + 9] : 0;
    let frame = tag.subarray(at + headBytes, at + headBytes + size);
    at += headBytes + size;
    if (!GENRE_FRAMES.includes(name) && !YEAR_FRAMES.includes(name)) continue;
    if (frameFlags & 1) frame = frame.subarray(4);      // its size once more
    if (frameFlags & 2) frame = withoutPadding(frame);
    frames.set(name, decodeText(frame));
  }
  return frames;
}

/** A genre may be a name, a number, or a number with a name after it: "Rock", "17", "(17)Rock" */
function styleFromTag(text: string): SongDetails['style'] {
  const parts = text.replace(/\((\d+)\)/g, '\0$1\0').split('\0').map(part => part.trim());
  return styleFromGenre(parts.map(part => /^\d+$/.test(part) ? GENRES[Number(part)] ?? '' : part).join('/'));
}

/** What the file's tags say of its style and year. Unreadable tags say nothing */
export async function readSongTags(file: Blob): Promise<SongDetails> {
  try {
    const frames = await readFrames(file);
    const details: SongDetails = {
      style: styleFromTag(GENRE_FRAMES.map(name => frames.get(name)).find(Boolean) ?? ''),
      year: YEAR_FRAMES.map(name => parseYear(frames.get(name) ?? '')).find(Boolean)
    };
    const old = new Uint8Array(await file.slice(-128).arrayBuffer());
    if (old.length === 128 && latin1(old.subarray(0, 3)) === 'TAG') {
      details.style ??= styleFromTag(String(old[127]));
      details.year ??= parseYear(latin1(old.subarray(93, 97)));
    }
    return details;
  } catch (err) {
    console.warn("Couldn't read the song's tags", err);
    return {};
  }
}
