import { z } from "zod";

const STORAGE_KEY = "mudae-watcher:catalog-series";
const MAX_REMEMBERED = 200;
const MAX_LISTED = 10;

const StoredHistory = z.array(z.object({ series: z.string(), uses: z.int().min(1) }));

type SeriesUses = z.infer<typeof StoredHistory>[number];

function readHistory(): Array<SeriesUses> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    const parsed = StoredHistory.safeParse(value);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function recordSeriesUse(series: string) {
  const history = readHistory();
  const uses = (history.find((entry) => entry.series === series)?.uses ?? 0) + 1;
  const others = history.filter((entry) => entry.series !== series);
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ series, uses }, ...others].slice(0, MAX_REMEMBERED)),
    );
  } catch (error: unknown) {
    console.error("Could not remember the series:", error);
  }
}

export function mostUsedSeries(): Array<string> {
  return readHistory()
    .sort((a, b) => b.uses - a.uses)
    .slice(0, MAX_LISTED)
    .map(({ series }) => series);
}
