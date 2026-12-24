import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import type { KakeraRange } from "./browse.ts";

const numbers = new Intl.NumberFormat("en");
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The largest unit that fits is used.
const UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; size: number }> = [
  { unit: "year", size: 365 * DAY },
  { unit: "month", size: 30 * DAY },
  { unit: "day", size: DAY },
  { unit: "hour", size: HOUR },
  { unit: "minute", size: MINUTE },
];

export function formatKakera(value: number): string {
  return numbers.format(value);
}

// How long ago Mudae last showed a kakera value: "just now", "5 minutes ago", "yesterday"…
export function kakeraAge(updatedAt: string, now: number): string {
  const elapsed = Math.max(0, now - Date.parse(updatedAt));
  if (elapsed < MINUTE) {
    return "just now";
  }
  const { unit, size } = UNITS.find((candidate) => elapsed >= candidate.size) ?? {
    unit: "minute",
    size: MINUTE,
  };
  return relative.format(-Math.floor(elapsed / size), unit);
}

// Every kakera value in the collection, lowest first, once each: the stops of the range slider.
export function kakeraStops(characters: ReadonlyArray<CollectionCharacter>): Array<number> {
  const values = new Set<number>();
  for (const { kakera } of characters) {
    if (kakera !== null) {
      values.add(kakera);
    }
  }
  return [...values].toSorted((a, b) => a - b);
}

// The slider's thumbs, as indexes of `stops`: the first stop the range reaches and the last.
export type RangeThumbs = { low: number; high: number };

export function rangeThumbs(
  stops: ReadonlyArray<number>,
  { kakeraMin, kakeraMax }: KakeraRange,
): RangeThumbs {
  const last = Math.max(0, stops.length - 1);
  const firstIn = kakeraMin === undefined ? 0 : stops.findIndex((stop) => stop >= kakeraMin);
  const lastIn = kakeraMax === undefined ? last : stops.findLastIndex((stop) => stop <= kakeraMax);
  const low = firstIn === -1 ? last : firstIn;
  return { low, high: Math.max(low, lastIn) };
}

// A range from two bounds, either way round. A bound that reaches past the collection's lowest or
// highest value is left open, so the whole slider filters nothing.
export function kakeraRange(
  stops: ReadonlyArray<number>,
  first: number | undefined,
  second: number | undefined,
): KakeraRange {
  const swap = first !== undefined && second !== undefined && first > second;
  const min = swap ? second : first;
  const max = swap ? first : second;
  const lowest = stops[0];
  const highest = stops.at(-1);
  return {
    kakeraMin: min === undefined || (lowest !== undefined && min <= lowest) ? undefined : min,
    kakeraMax: max === undefined || (highest !== undefined && max >= highest) ? undefined : max,
  };
}

export function formatKakeraRange({ kakeraMin, kakeraMax }: KakeraRange): string {
  if (kakeraMin !== undefined && kakeraMax !== undefined) {
    return kakeraMin === kakeraMax
      ? formatKakera(kakeraMin)
      : `${formatKakera(kakeraMin)}–${formatKakera(kakeraMax)}`;
  }
  if (kakeraMin !== undefined) {
    return `${formatKakera(kakeraMin)}+`;
  }
  return kakeraMax === undefined ? "" : `≤ ${formatKakera(kakeraMax)}`;
}

// Characters without a value add nothing: the total is only of the values Mudae has shown.
export function totalKakera(
  characters: ReadonlyArray<Pick<CollectionCharacter, "kakera">>,
): number {
  let total = 0;
  for (const { kakera } of characters) {
    total += kakera ?? 0;
  }
  return total;
}
