import Fuse from "fuse.js";

const fuseOptions = {
  keys: [
    { name: "name", weight: 2 },
    { name: "series", weight: 1 },
  ],
  threshold: 0.35,
  ignoreLocation: true,
  ignoreDiacritics: true,
};

// Fuzzy, typo-tolerant search over names and series, best matches first; names weigh more.
export function searchCharacters<Character extends { name: string; series: string }>(
  characters: ReadonlyArray<Character>,
  query: string,
): Array<Character> {
  return new Fuse(characters, fuseOptions).search(query).map(({ item }) => item);
}

export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mark}/gu, "")
    .toLowerCase();
}

const MAX_WORDS = 6;
const ANYWHERE_LENGTH = 3;

export function searchWords(search: string): Array<string> {
  const words = foldText(search)
    .split(/\s+/)
    .filter((word) => word !== "");
  return [...new Set(words)].slice(0, MAX_WORDS);
}

export function isPrefixOnly(word: string): boolean {
  return Array.from(word).length < ANYWHERE_LENGTH;
}

export function matchesWord(text: string, word: string): boolean {
  const folded = foldText(text);
  return isPrefixOnly(word) ? folded.startsWith(word) : folded.includes(word);
}
