import type { Roll } from "@mudae-watcher/service-contract";
import { MAX_ROLLS_PER_REQUEST } from "@mudae-watcher/service-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { BATCH_DELAY_MS, RollBatcher } from "../src/roll-batcher.ts";

const roll: Roll = {
  at: "2026-12-05T12:00:00.000Z",
  userId: "1",
  characterId: "7097270",
  kakera: 41,
};

function createBatcher() {
  const sent: Array<[string, number]> = [];
  const batcher = new RollBatcher((guildId, rolls) => {
    sent.push([guildId, rolls.length]);
    return Promise.resolve();
  });
  return { batcher, sent };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RollBatcher", () => {
  it("sends each guild's burst in one request", () => {
    const { batcher, sent } = createBatcher();
    batcher.add("g1", roll);
    vi.advanceTimersByTime(BATCH_DELAY_MS - 1);
    batcher.add("g1", roll);
    batcher.add("g2", roll);
    expect(sent).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(sent).toEqual([["g1", 2]]);
    vi.advanceTimersByTime(BATCH_DELAY_MS);
    expect(sent).toEqual([
      ["g1", 2],
      ["g2", 1],
    ]);
  });

  it("sends a full request at once", () => {
    const { batcher, sent } = createBatcher();
    for (let index = 0; index <= MAX_ROLLS_PER_REQUEST; index++) {
      batcher.add("g1", roll);
    }
    expect(sent).toEqual([["g1", MAX_ROLLS_PER_REQUEST]]);

    vi.advanceTimersByTime(BATCH_DELAY_MS);
    expect(sent).toEqual([
      ["g1", MAX_ROLLS_PER_REQUEST],
      ["g1", 1],
    ]);
  });

  it("flushes what is waiting and waits for the requests under way", async () => {
    const pending = Promise.withResolvers<undefined>();
    const send = vi.fn<() => Promise<void>>(() => pending.promise);
    const batcher = new RollBatcher(send);
    batcher.add("g1", roll);
    let flushed = false;
    const flushing = batcher.flushAll().then(() => {
      flushed = true;
      return flushed;
    });

    await Promise.resolve();
    expect(send).toHaveBeenCalledOnce();
    expect(flushed).toBe(false);
    pending.resolve(undefined);
    await expect(flushing).resolves.toBe(true);
  });
});
