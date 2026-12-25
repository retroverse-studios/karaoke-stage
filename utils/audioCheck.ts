/**
 * Whether an audio file can be decoded. Nothing is sent to the speakers, so
 * this tells a damaged file from a sound output that isn't working. The low
 * sample rate keeps the decoded copy small.
 */
export async function canDecodeAudio(file: Blob | undefined): Promise<boolean> {
  if (!file?.size) return false;
  try {
    await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer());
    return true;
  } catch {
    return false;
  }
}
