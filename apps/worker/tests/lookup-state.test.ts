import { describe, expect, it } from "vite-plus/test";

import {
  MAX_FAILURES,
  RELAXED,
  easeUp,
  interleave,
  nextLookup,
  paceOf,
  slowDown,
} from "../src/lookup-state.ts";

const now = Date.parse("2026-12-06T12:00:00.000Z");
const MINUTE_MS = 60_000;

const rem = { characterId: "4190198", name: "Rem", series: "Re:Zero", imageUrl: null };

describe("paceOf", () => {
  it("spaces pages a second and a half apart while mudae.net is happy", () => {
    expect(paceOf(RELAXED, now)).toEqual({ waitMs: 0, intervalMs: 1500 });
  });

  it("waits out a pause and spaces pages further after each rate limit", () => {
    expect(paceOf({ pausedUntil: now + 5000, strikes: 2 }, now)).toEqual({
      waitMs: 5000,
      intervalMs: 6000,
    });
    expect(paceOf({ pausedUntil: 0, strikes: 10 }, now).intervalMs).toBe(12_000);
  });
});

describe("slowDown", () => {
  it("pauses a minute on mudae.net's first rate limit, longer on the next ones", () => {
    const once = slowDown(RELAXED, { source: "mudae", retryAfterMs: null }, now);
    const twice = slowDown(once, { source: "mudae", retryAfterMs: null }, now);

    expect(once).toEqual({ pausedUntil: now + MINUTE_MS, strikes: 1 });
    expect(twice).toEqual({ pausedUntil: now + 2 * MINUTE_MS, strikes: 2 });
  });

  it("honours a longer Retry-After, up to a quarter of an hour", () => {
    expect(
      slowDown(RELAXED, { source: "mudae", retryAfterMs: 5 * MINUTE_MS }, now).pausedUntil,
    ).toBe(now + 5 * MINUTE_MS);
    expect(
      slowDown(RELAXED, { source: "mudae", retryAfterMs: 60 * MINUTE_MS }, now).pausedUntil,
    ).toBe(now + 15 * MINUTE_MS);
  });

  it("never shortens a pause already running", () => {
    const paused = { pausedUntil: now + 10 * MINUTE_MS, strikes: 1 };

    expect(slowDown(paused, { source: "browser", retryAfterMs: null }, now).pausedUntil).toBe(
      now + 10 * MINUTE_MS,
    );
  });

  it("pauses without a strike when Browser Run had no browser", () => {
    expect(slowDown(RELAXED, { source: "browser", retryAfterMs: null }, now)).toEqual({
      pausedUntil: now + MINUTE_MS,
      strikes: 0,
    });
  });
});

describe("easeUp", () => {
  it("takes a strike away", () => {
    expect(easeUp({ pausedUntil: 1, strikes: 2 })).toEqual({ pausedUntil: 1, strikes: 1 });
    expect(easeUp(RELAXED)).toEqual(RELAXED);
  });
});

describe("nextLookup", () => {
  it("settles a found or missing name", () => {
    expect(nextLookup(0, { status: "found", character: rem }, now)).toEqual({
      status: "found",
      character: rem,
    });
    expect(nextLookup(0, { status: "missing" }, now)).toEqual({ status: "missing" });
  });

  it("retries a failed search later each time, then gives up", () => {
    expect(nextLookup(0, { status: "failed" }, now)).toEqual({
      status: "queued",
      failures: 1,
      dueAt: now + 30_000,
    });
    expect(nextLookup(1, { status: "failed" }, now)).toEqual({
      status: "queued",
      failures: 2,
      dueAt: now + 60_000,
    });
    expect(nextLookup(MAX_FAILURES - 1, { status: "failed" }, now)).toEqual({ status: "failed" });
  });

  it("queues a deferred name again without counting a failure", () => {
    expect(nextLookup(2, { status: "deferred" }, now)).toEqual({
      status: "queued",
      failures: 2,
      dueAt: now,
    });
  });
});

describe("interleave", () => {
  it("takes from each queue in turn", () => {
    expect(interleave([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]], 10)).toEqual([
      "a1",
      "b1",
      "c1",
      "a2",
      "c2",
      "a3",
    ]);
  });

  it("stops at the limit, so a big sync can't crowd out a small one", () => {
    const big = Array.from({ length: 1000 }, (_, index) => `big${index}`);

    expect(interleave([big, ["small"]], 3)).toEqual(["big0", "small", "big1"]);
    expect(interleave([], 3)).toEqual([]);
  });
});
