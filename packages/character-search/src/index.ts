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
