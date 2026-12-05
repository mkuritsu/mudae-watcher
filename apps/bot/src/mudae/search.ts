import { z } from "zod";

import { MUDAE_WEBSITE } from "./roll.ts";

const SearchedCharacter = z.object({
  idChar: z.string().regex(/^\d+$/),
  name: z.string().min(1),
  series: z.string().min(1),
});

const CharacterSearchResponse = z.object({ results: z.array(SearchedCharacter) });

export type FoundCharacter = {
  characterId: string;
  characterName: string;
  series: string;
};

export function characterSearchUrl(name: string): URL {
  const url = new URL("/api/search", MUDAE_WEBSITE);
  url.searchParams.set("type", "character");
  url.searchParams.set("name", name);
  return url;
}

export function parseCharacterSearch(body: unknown): Array<FoundCharacter> {
  return CharacterSearchResponse.parse(body).results.map((result) => ({
    characterId: result.idChar,
    characterName: result.name,
    series: result.series,
  }));
}

// mudae.net ranks results by relevance (aliases included), but a character named exactly as typed wins.
export function pickCharacter(
  results: ReadonlyArray<FoundCharacter>,
  name: string,
): FoundCharacter | null {
  const wanted = name.trim().toLowerCase();
  return (
    results.find((result) => result.characterName.toLowerCase() === wanted) ?? results[0] ?? null
  );
}
