/**
 * Reads ZIP files with the browser's own decompressor. Only the list of
 * contents is loaded at first; each file is read when it is asked for, so a
 * large ZIP is never held in memory whole.
 */

export interface ZipEntry {
  /** Path inside the ZIP, such as "Carols/Silent Night.mp3" */
  path: string;
  /** The unpacked contents */
  read(): Promise<Blob>;
}

const END_RECORD = 0x06054b50;
const LIST_RECORD = 0x02014b50;
const FILE_RECORD = 0x04034b50;
/** The end record is 22 bytes, then a comment of up to 65535 */
const END_BYTES = 22;
const MAX_COMMENT = 0xffff;

/** Far more than any song. A small ZIP can be made to unpack to more than the memory holds */
const MAX_FILE_BYTES = 500e6;

const DAMAGED = "it is damaged or isn't a ZIP";

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** Mac ZIPs hold UTF-8 names without saying so, so try that before the older encoding */
function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** List the files in a ZIP that `wanted` accepts. Throws, with a reason to show, if it can't be used */
export async function listZip(zip: Blob, wanted: (path: string) => boolean): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, zip.size - END_BYTES - MAX_COMMENT);
  const tail = await viewOf(zip.slice(tailStart));
  let end = tail.byteLength - END_BYTES;
  while (end >= 0 && tail.getUint32(end, true) !== END_RECORD) end--;
  if (end < 0) throw new Error(DAMAGED);

  const count = tail.getUint16(end + 10, true);
  const listBytes = tail.getUint32(end + 12, true);
  const listOffset = tail.getUint32(end + 16, true);
  // These values mean the real ones are in the extra records of a "ZIP64" file
  if (count === 0xffff || listBytes === 0xffffffff || listOffset === 0xffffffff) {
    throw new Error('it is too large. Unzip it and use Select Folder');
  }
  const listStart = tailStart + end - listBytes;
  // Offsets are off by this much when something was put in front of the ZIP
  const shift = listStart - listOffset;
  if (shift < 0) throw new Error(DAMAGED);

  const list = await viewOf(zip.slice(listStart, listStart + listBytes));
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== LIST_RECORD) throw new Error(DAMAGED);
    const flags = list.getUint16(at + 8, true);
    const method = list.getUint16(at + 10, true);
    const packedBytes = list.getUint32(at + 20, true);
    const bytes = list.getUint32(at + 24, true);
    const nameBytes = list.getUint16(at + 28, true);
    const nextAt = at + 46 + nameBytes + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    const start = shift + list.getUint32(at + 42, true);
    if (nextAt > list.byteLength) throw new Error(DAMAGED);
    const path = decodeName(new Uint8Array(list.buffer, at + 46, nameBytes)).replace(/\\/g, '/');
    at = nextAt;

    if (path.endsWith('/') || !wanted(path)) continue;
    if (flags & 1) throw new Error('it needs a password. Unzip it and use Select Folder');
    entries.push({ path, read: () => readEntry(zip, start, method, packedBytes, bytes) });
  }
  return entries;
}

async function readEntry(
  zip: Blob, start: number, method: number, packedBytes: number, bytes: number
): Promise<Blob> {
  if (bytes > MAX_FILE_BYTES) throw new Error('a file in it is too large');
  const header = await viewOf(zip.slice(start, start + 30));
  if (header.byteLength < 30 || header.getUint32(0, true) !== FILE_RECORD) throw new Error(DAMAGED);
  const dataStart = start + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const packed = zip.slice(dataStart, dataStart + packedBytes);

  let data: Blob;
  if (method === 0) {
    data = packed;
  } else if (method === 8) {
    data = await unpack(packed, bytes);
  } else {
    throw new Error(`Unsupported ZIP compression (${method})`);
  }
  if (data.size !== bytes) throw new Error(DAMAGED);
  return data;
}

/** Stops as soon as there is more than the ZIP said, however much that would come to */
async function unpack(packed: Blob, bytes: number): Promise<Blob> {
  const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: BlobPart[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > bytes) {
      void reader.cancel().catch(() => {});
      throw new Error(DAMAGED);
    }
    parts.push(next.value);
  }
  return new Blob(parts);
}
