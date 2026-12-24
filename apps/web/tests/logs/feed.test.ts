import type { LogEntry } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { countAfter, mergeEntries } from "../../src/logs/feed.ts";

function entry(id: string, second: number, kind: LogEntry["kind"] = "roll"): LogEntry {
  const at = new Date(Date.UTC(2026, 11, 5, 12, 0, second)).toISOString();
  return { id, kind, at, user: null, target: null, characters: [], received: [] };
}

const ids = (entries: ReadonlyArray<LogEntry>) => entries.map(({ id }) => id);

const member = (name: string) => ({
  id: name,
  username: name,
  displayName: name,
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
});

const character = (name: string, series: string) => ({
  id: name,
  name,
  series,
  imageUrl: null,
  kakera: null,
});

describe("mergeEntries", () => {
  it("puts the most recent last, each entry once", () => {
    const page = [entry("10", 5), entry("9", 5), entry("8", 1)];

    expect(ids(mergeEntries(page, [entry("10", 5), entry("11", 3)]))).toEqual([
      "8",
      "11",
      "9",
      "10",
    ]);
  });

  it("keeps one kind", () => {
    expect(
      ids(mergeEntries([entry("1", 1, "claim")], [entry("2", 2)], { kind: "claim", search: "" })),
    ).toEqual(["1"]);
  });
});

describe("mergeEntries with a search", () => {
  const trade: LogEntry = {
    ...entry("1", 1, "trade"),
    user: member("Alice"),
    target: member("Bob"),
    characters: [character("Rem", "Re:Zero")],
    received: [character("Émilia", "Re:Zero")],
  };

  it.each([
    ["alice", 1],
    ["BOB emilia", 1],
    ["re:zero", 1],
    ["alice miku", 0],
  ])("matches %s in %d", (search, count) => {
    expect(mergeEntries([trade], [], { kind: undefined, search })).toHaveLength(count);
  });
});

describe("countAfter", () => {
  it("counts what came after an entry", () => {
    const entries = [entry("1", 1), entry("2", 2), entry("3", 3)];

    expect(countAfter(entries, "1")).toBe(2);
    expect(countAfter(entries, "3")).toBe(0);
    expect(countAfter(entries, null)).toBe(0);
  });
});
