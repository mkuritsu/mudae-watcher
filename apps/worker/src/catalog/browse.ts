import type { CatalogSeries } from "@mudae-watcher/api-contract";
import { foldText } from "@mudae-watcher/character-search";

const TRIGRAM_LENGTH = 3;

export function trigramQuery(search: string): string | null {
  const letters = Array.from(search.normalize("NFC"));
  if (letters.length < TRIGRAM_LENGTH) {
    return null;
  }
  const trigrams = letters
    .slice(TRIGRAM_LENGTH - 1)
    .map((_, index) => letters.slice(index, index + TRIGRAM_LENGTH).join(""));
  return [...new Set(trigrams)].map(phraseQuery).join(" OR ");
}

export function phraseQuery(text: string): string {
  return `"${text.normalize("NFC").replaceAll('"', '""')}"`;
}

export function prefixPattern(search: string): string {
  return `${search.replaceAll(/[\\%_]/g, String.raw`\$&`)}%`;
}

export function containsPattern(search: string): string {
  return `%${prefixPattern(search)}`;
}

function closeness(series: string, needle: string): number | null {
  const text = foldText(series);
  if (!text.includes(needle)) {
    return null;
  }
  if (text === needle) {
    return 2;
  }
  return Number(text.startsWith(needle));
}

export function searchSeries(
  series: ReadonlyArray<CatalogSeries>,
  search: string,
): Array<CatalogSeries> {
  const needle = foldText(search);
  if (needle === "") {
    return [...series];
  }
  return series
    .flatMap((entry) => {
      const close = closeness(entry.series, needle);
      return close === null ? [] : [{ entry, close }];
    })
    .sort((a, b) => b.close - a.close)
    .map(({ entry }) => entry);
}
