import { describe, expect, it } from 'vitest';
import { readSongTags } from './id3';

const bytes = (text: string) => [...text].map(c => c.charCodeAt(0));
const size = (n: number, bits: number) => [3, 2, 1, 0].map(i => (n >> (i * bits)) & (2 ** bits - 1));
const frame = (name: string, body: number[], bits = 8, flags = 0) => [...bytes(name), ...size(body.length, bits), 0, flags, ...body];
const plain = (text: string) => [0, ...bytes(text)];
const wide = (text: string) => [1, 0xff, 0xfe, ...bytes(text).flatMap(b => [b, 0])];
const tag = (version: number, body: number[], flags = 0) => [...bytes('ID3'), version, 0, flags, ...size(body.length, 7), ...body];
const oldTag = (year: string, genre: number) => [...bytes('TAG'), ...Array(90).fill(0), ...bytes(year), ...Array(30).fill(0), genre];
const sound = Array(300).fill(0x55);
const read = (...parts: number[][]) => readSongTags(new Blob([new Uint8Array(parts.flat())]));

describe('readSongTags', () => {
  it('reads version 2.3, past a picture, in either text encoding', async () => {
    const picture = frame('APIC', Array(5000).fill(0xff));
    const padding = Array(50).fill(0);
    expect(await read(tag(3, [...picture, ...frame('TCON', plain('Rock')), ...frame('TYER', plain('1984')), ...padding]), sound))
      .toEqual({ style: 'rock', year: 1984 });
    expect(await read(tag(3, [...frame('TCON', wide('Soul')), ...frame('TYER', wide('1967'))]), sound))
      .toEqual({ style: 'soul', year: 1967 });
  });

  it('reads versions 2.2 and 2.4', async () => {
    const short = (name: string, body: number[]) => [...bytes(name), 0, 0, body.length, ...body];
    expect(await read(tag(2, [...short('TCO', plain('(2)')), ...short('TYE', plain('1973'))]), sound))
      .toEqual({ style: 'country', year: 1973 });
    const long = frame('TIT2', Array(200).fill(0x41), 7);       // its size differs in seven bits and eight
    expect(await read(tag(4, [...long, ...frame('TCON', [3, ...bytes('Karaoke\0Disco')], 7), ...frame('TDRC', plain('1978-11-01'), 7)]), sound))
      .toEqual({ style: 'dance', year: 1978 });
  });

  it('undoes padding after 0xFF, for a whole tag or one frame', async () => {
    const padded = [1, 0xff, 0, 0xfe, ...bytes('Jazz').flatMap(b => [b, 0])];
    // The size counts the text without the padding when the whole tag is padded
    const inTag = [...bytes('TCON'), ...size(padded.length - 1, 8), 0, 0, ...padded, ...frame('TYER', plain('1939'))];
    expect(await read(tag(3, inTag, 0x80), sound)).toEqual({ style: 'jazz', year: 1939 });
    const inFrame = frame('TCON', [...size(padded.length - 1, 7), ...padded], 7, 3);
    expect(await read(tag(4, [...inFrame, ...frame('TDRC', plain('1939'), 7)], 0x80), sound)).toEqual({ style: 'jazz', year: 1939 });
  });

  it('prefers the year a song first came out to the year of the recording', async () => {
    expect((await read(tag(3, [...frame('TYER', plain('2009')), ...frame('TORY', plain('1965'))]), sound)).year).toBe(1965);
  });

  it('reads genres given by number', async () => {
    for (const text of ['17', '(17)', '(17)Karaoke', '(12)Rock']) {
      expect((await read(tag(3, frame('TCON', plain(text))), sound)).style).toBe('rock');
    }
  });

  it('uses the old tag at the end for what the new one lacks', async () => {
    expect(await read(sound, oldTag('1991', 7))).toEqual({ style: 'hiphop', year: 1991 });
    expect(await read(tag(3, frame('TCON', plain('Pop'))), sound, oldTag('1991', 7))).toEqual({ style: 'pop', year: 1991 });
    expect(await read(sound, oldTag('\0\0\0\0', 255))).toEqual({});
  });

  it('says nothing about files with no tags, damaged ones or tiny ones', async () => {
    expect(await read(sound)).toEqual({});
    expect(await read([])).toEqual({});
    expect(await read(tag(3, frame('TCON', plain('Rock'))).slice(0, 14))).toEqual({});
    expect(await read(tag(3, [...bytes('TCON'), 0xff, 0xff, 0xff, 0xff, 0, 0]), sound)).toEqual({});
  });
});
