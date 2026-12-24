/**
 * Reads a lyrics file chosen by the user, and refuses one that could never
 * show anything, so the mistake is found at import and not on stage.
 */

import { KaraokeFormatType } from './types';
import { LrcRenderer } from './LrcRenderer';

/** CDG is a stream of 24-byte packets */
const CDG_PACKET_BYTES = 24;

/** Decode LRC text: UTF-8 or UTF-16 if it says so, otherwise Windows-1252. */
export function decodeLyrics(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Older LRC files are mostly Western European text saved on Windows
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function readLyrics(format: KaraokeFormatType, bytes: Uint8Array): Uint8Array | string {
  if (format === 'cdg') {
    if (bytes.length < CDG_PACKET_BYTES) throw new Error('The CDG file is empty.');
    return bytes;
  }
  const text = decodeLyrics(bytes);
  const lrc = new LrcRenderer();
  lrc.load(text);
  if (!lrc.getLines().some(line => line.text)) {
    throw new Error('The LRC file has no timed lines. Each line needs a time, such as [00:12.50].');
  }
  return text;
}
