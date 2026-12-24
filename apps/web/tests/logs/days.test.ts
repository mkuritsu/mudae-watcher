import type { LogEntry } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { groupByDay } from "../../src/logs/days.ts";

const now = new Date(2026, 11, 24, 0, 30);

function entryAt(id: string, date: Date): LogEntry {
  return {
    id,
    kind: "roll",
    at: date.toISOString(),
    user: null,
    target: null,
    characters: [],
    received: [],
  };
}

describe("groupByDay", () => {
  it("splits the entries by the visitor’s calendar day, keeping their order", () => {
    const days = groupByDay(
      [
        entryAt("4", new Date(2026, 11, 24, 0, 10)),
        entryAt("3", new Date(2026, 11, 23, 23, 50)),
        entryAt("2", new Date(2026, 11, 23, 9)),
        entryAt("1", new Date(2026, 11, 20, 9)),
      ],
      now,
    );

    expect(days.map(({ title, entries }) => [title, entries.map(({ id }) => id)])).toEqual([
      ["Today", ["4"]],
      ["Yesterday", ["3", "2"]],
      ["Sunday, December 20, 2026", ["1"]],
    ]);
  });
});
