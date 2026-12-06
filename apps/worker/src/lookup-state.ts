import type { FoundCharacter, RateLimit, SearchResult } from "./character-search.ts";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

// A name is searched this many times before it fails its sync.
export const MAX_FAILURES = 3;
const RETRY_DELAY_MS = 30 * SECOND_MS;
// How many names may sit in the queue at once. Syncs share them in turns, so a big sync never
// holds up the others, and the queue never holds more than a few batches' worth.
export const IN_FLIGHT = 40;
// A name sent this long ago without an answer is assumed lost by the queue and sent again.
export const LOST_MS = 15 * MINUTE_MS;

const BASE_INTERVAL_MS = 1500;
const MAX_INTERVAL_MS = 12 * SECOND_MS;
const MAX_STRIKES = 4;
const BASE_PAUSE_MS = MINUTE_MS;
const MAX_PAUSE_MS = 15 * MINUTE_MS;
const BROWSER_PAUSE_MS = MINUTE_MS;

// Not searched: lookups were paused, or no browser was free.
export type LookupResult = SearchResult | { status: "deferred" };

export type LookupReport = { syncId: string; name: string } & LookupResult;

// Why every lookup must wait: mudae.net rate limited them, or Browser Run had no browser.
export type Pause = RateLimit & { source: "mudae" | "browser" };

export type LookupUpdate =
  | { status: "found"; character: FoundCharacter }
  | { status: "missing" }
  | { status: "failed" }
  | { status: "queued"; failures: number; dueAt: number };

// How mudae.net is being treated: each rate limit is a strike that spaces pages further apart.
export type Throttle = { pausedUntil: number; strikes: number };

export const RELAXED: Throttle = { pausedUntil: 0, strikes: 0 };

export type Pace = { waitMs: number; intervalMs: number };

export function paceOf(throttle: Throttle, now: number): Pace {
  return {
    waitMs: Math.max(0, throttle.pausedUntil - now),
    intervalMs: Math.min(BASE_INTERVAL_MS * 2 ** throttle.strikes, MAX_INTERVAL_MS),
  };
}

// mudae.net's `Retry-After` is honoured, up to a quarter of an hour; without one, each repeated
// rate limit pauses longer.
export function slowDown(throttle: Throttle, pause: Pause, now: number): Throttle {
  const backoff =
    pause.source === "mudae"
      ? Math.min(BASE_PAUSE_MS * 2 ** throttle.strikes, MAX_PAUSE_MS)
      : BROWSER_PAUSE_MS;
  const wait = Math.min(Math.max(pause.retryAfterMs ?? 0, backoff), MAX_PAUSE_MS);
  return {
    pausedUntil: Math.max(throttle.pausedUntil, now + wait),
    strikes:
      pause.source === "mudae" ? Math.min(throttle.strikes + 1, MAX_STRIKES) : throttle.strikes,
  };
}

// A batch searched without a rate limit takes one strike away.
export function easeUp(throttle: Throttle): Throttle {
  return { ...throttle, strikes: Math.max(0, throttle.strikes - 1) };
}

// What a name becomes after a lookup; `failures` counts its earlier failed searches.
export function nextLookup(failures: number, result: LookupResult, now: number): LookupUpdate {
  switch (result.status) {
    case "found":
      return { status: "found", character: result.character };
    case "missing":
      return { status: "missing" };
    case "failed":
      return failures + 1 >= MAX_FAILURES
        ? { status: "failed" }
        : { status: "queued", failures: failures + 1, dueAt: now + RETRY_DELAY_MS * 2 ** failures };
    case "deferred":
      return { status: "queued", failures, dueAt: now };
  }
}

// Takes from each queue in turn, up to `limit` items.
export function interleave<T>(queues: ReadonlyArray<ReadonlyArray<T>>, limit: number): Array<T> {
  const picked: Array<T> = [];
  for (let turn = 0; picked.length < limit; turn += 1) {
    const round = queues.flatMap((queue) => {
      const item = queue[turn];
      return item === undefined ? [] : [item];
    });
    if (round.length === 0) {
      break;
    }
    picked.push(...round.slice(0, limit - picked.length));
  }
  return picked;
}
