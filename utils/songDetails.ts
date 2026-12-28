/**
 * A song's style and year, for the two filters beside the search box. Unlike
 * categories they are a short fixed list, and never change the app's look.
 */

export const STYLES = {
  pop: 'Pop',
  rock: 'Rock',
  country: 'Country',
  soul: 'Soul and R&B',
  hiphop: 'Hip-Hop',
  dance: 'Dance',
  jazz: 'Jazz and Swing',
  musicals: 'Musicals and Music Hall',
  folk: 'Folk',
  hymns: 'Hymns and Gospel'
};

export type StyleId = keyof typeof STYLES;

export interface SongDetails {
  style?: StyleId;
  year?: number;
}

// Words in a genre name that tell its style. Genres are free text ("Alt.
// Rock", "Pop/Funk"), and some have no style here, such as "Blues"
const STYLE_WORDS: Record<StyleId, RegExp> = {
  pop: /pop|top 40/,
  rock: /rock|metal|punk|grunge|alternative/,
  country: /country|bluegrass|americana/,
  soul: /soul|funk|motown|\br ?(&|and|n) ?b\b|\brnb\b|rhythm (&|and) blues/,
  hiphop: /hip.?hop|\brap\b/,
  dance: /dance|disco|house|techno|trance|electro|\bclub\b|\bedm\b|\brave\b/,
  jazz: /jazz|swing|big band|bebop|ragtime/,
  musicals: /musicals?\b|show ?tunes?|broadway|cabaret|vaudeville|music hall/,
  folk: /folk|celtic/,
  hymns: /gospel|hymn|worship|spirituals?\b/
};

/** The style of a genre name, by the word that comes first: "Folk-Rock" is folk */
export function styleFromGenre(genre: string): StyleId | undefined {
  let first = Infinity;
  let style: StyleId | undefined;
  for (const id of Object.keys(STYLES) as StyleId[]) {
    const at = genre.toLowerCase().search(STYLE_WORDS[id]);
    if (at >= 0 && at < first) {
      first = at;
      style = id;
    }
  }
  return style;
}

/** The year that starts a text such as "1984" or "1984-06-25" */
export function parseYear(text: string): number | undefined {
  const year = Number(/^\s*(\d{4})(?!\d)/.exec(text)?.[1]);
  return year >= 1000 && year <= new Date().getFullYear() + 1 ? year : undefined;
}

/** A decade's first year, or 0 for everything before 1950 */
export const eraOf = (year: number): number => year < 1950 ? 0 : Math.floor(year / 10) * 10;

export const eraName = (era: number): string =>
  era === 0 ? 'Before 1950' : `${era < 2000 ? era % 100 : era}s`;
