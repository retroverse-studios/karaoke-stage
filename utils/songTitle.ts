/**
 * Song titles from file and folder names.
 */

/** File name without its extension or a trailing zero-padded track number. */
function cleanFileName(fileName: string): string {
  return fileName
    .replace(/\.[^/.]+$/, '')
    // Only zero-padded numbers ("Song - 01") are track numbers. Anything else
    // may be the title itself: "Prince - 1999", "Taylor Swift - 22"
    .replace(/ - 0\d+$/, '')
    .trim();
}

/** Names that say nothing about the song, such as "track01" or "audio". */
const GENERIC_NAME = /^(?:(?:track|audio|song|karaoke|music|disc|cdg|mp3)[\s_-]*\d*|0\d+)$/i;

/**
 * Title for a song file. The file name wins; the folder name is used only
 * when the file name is generic ("Jingle Bells/track01.mp3"), because a
 * folder holding one song is as likely to be named after the artist.
 */
export function songTitleFromFile(fileName: string, folderName?: string): string {
  const title = cleanFileName(fileName);
  if (!folderName) return title;
  if (GENERIC_NAME.test(title)) return folderName.trim();
  // A bare number could be a title or a track number, so keep both parts
  if (/^\d+$/.test(title)) return `${folderName.trim()} - ${title}`;
  return title;
}
