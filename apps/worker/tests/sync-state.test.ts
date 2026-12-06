import { Sync } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { FoundCharacter } from "../src/character-search.ts";
import type { LookupCounts, PageInput, SyncRecord } from "../src/sync-state.ts";
import {
  KEEP_FINISHED_MS,
  MAX_RESOLVE_MS,
  READ_MS,
  RESOLVE_IDLE_MS,
  WAIT_MS,
  distinctCharacters,
  expire,
  finish,
  listeningSyncs,
  newSync,
  nextAlarm,
  pageStep,
  readPages,
  resolution,
  saving,
  startResolving,
  tally,
  toSync,
  uniqueNames,
  uniquelyNamed,
  visibleSyncs,
} from "../src/sync-state.ts";

const now = Date.parse("2026-12-06T12:00:00.000Z");
const guildId = "100000000000000001";
const userId = "200000000000000002";
const admin = "300000000000000003";

const user = {
  userId,
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

const none: LookupCounts = { queued: 0, sent: 0, found: 0, missing: 0, failed: 0 };

function harem(overrides: Partial<SyncRecord> = {}): SyncRecord {
  return {
    ...newSync({ id: "sync-1", guildId, kind: "harem", userId, requestedBy: userId, user }, now),
    ...overrides,
  };
}

function page(pageNumber: number, overrides: Partial<PageInput> = {}): PageInput {
  return { messageId: "m1", page: pageNumber, pageCount: 2, ...overrides };
}

function character(characterId: string, name: string): FoundCharacter {
  return {
    characterId,
    name,
    series: "Series",
    imageUrl: `https://mudae.net/uploads/${characterId}/a.png`,
  };
}

describe("newSync", () => {
  it("waits five minutes for a $mm", () => {
    expect(harem()).toMatchObject({ phase: { status: "waiting" }, expiresAt: now + WAIT_MS });
  });
});

describe("pageStep", () => {
  it("starts reading at the first page it sees", () => {
    expect(pageStep(harem(), page(2), now)).toEqual({ restart: true });
  });

  it("continues the $mm being read", () => {
    const reading = readPages(harem(), page(1), 1, now);

    expect(pageStep(reading, page(2), now)).toEqual({ restart: false });
  });

  it.each([
    ["a new $mm", { messageId: "m2" }],
    ["a different page count", { pageCount: 3 }],
  ])("starts over on %s", (_, change) => {
    const reading = readPages(harem(), page(1), 1, now);

    expect(pageStep(reading, page(2, change), now)).toEqual({ restart: true });
  });

  it("refuses a page past the count", () => {
    expect(pageStep(harem(), page(3), now)).toBeNull();
  });

  it("refuses pages once the sync timed out, even before its alarm", () => {
    expect(pageStep(harem(), page(1), now + WAIT_MS)).toBeNull();
  });

  it("refuses pages once the names are being looked up", () => {
    expect(pageStep(startResolving(harem(), 1, now), page(1), now)).toBeNull();
  });

  it("refuses pages for a list of names", () => {
    expect(pageStep(harem({ kind: "list" }), page(1), now)).toBeNull();
  });
});

describe("readPages", () => {
  it("counts the pages and gives the user time for the next one", () => {
    expect(readPages(harem(), page(1), 1, now)).toMatchObject({
      expiresAt: now + READ_MS,
      phase: { status: "reading", messageId: "m1", pageCount: 2, pagesRead: 1 },
    });
  });
});

describe("uniqueNames", () => {
  it("drops blank names and repeats, ignoring case and spacing", () => {
    expect(uniqueNames(["Rem", " rem ", "", "Satoru  Gojo", "satoru gojo"])).toEqual([
      "Rem",
      "Satoru  Gojo",
    ]);
  });
});

describe("uniquelyNamed", () => {
  it("keeps the characters no other one shares a name with", () => {
    const owned = { ...character("1", "Rem"), ownerId: userId };
    const known = uniquelyNamed([owned, character("2", "Emilia"), character("3", "emilia")]);

    expect([...known]).toEqual([["rem", character("1", "Rem")]]);
  });
});

describe("resolving", () => {
  it("gives the lookups half an hour between answers", () => {
    const record = startResolving(harem(), 2, now);

    expect(record).toMatchObject({
      expiresAt: now + RESOLVE_IDLE_MS,
      phase: { status: "resolving", since: now, total: 2, resolved: 0, saving: false },
    });
  });

  it("counts the settled names and extends the deadline", () => {
    const later = now + 10 * 60_000;

    const record = tally(
      startResolving(harem(), 5, now),
      { ...none, queued: 1, sent: 1, found: 1, missing: 1, failed: 1 },
      later,
    );

    expect(record).toMatchObject({ expiresAt: later + RESOLVE_IDLE_MS, phase: { resolved: 3 } });
  });

  it("never runs past its hard deadline", () => {
    const late = now + MAX_RESOLVE_MS - 60_000;

    expect(tally(startResolving(harem(), 1, now), none, late).expiresAt).toBe(now + MAX_RESOLVE_MS);
  });

  it("marks a sync being saved", () => {
    expect(saving(startResolving(harem(), 1, now)).phase).toMatchObject({ saving: true });
  });
});

describe("resolution", () => {
  it("waits while names are queued or sent", () => {
    expect(resolution({ ...none, queued: 1, missing: 1 })).toEqual({ status: "pending" });
    expect(resolution({ ...none, sent: 1 })).toEqual({ status: "pending" });
  });

  it("fails the whole sync when a name is not found", () => {
    expect(resolution({ ...none, found: 10, missing: 2, failed: 1 })).toEqual({
      status: "failed",
      reason: "not-found",
      count: 2,
    });
  });

  it("fails the whole sync when a lookup kept failing", () => {
    expect(resolution({ ...none, found: 10, failed: 1 })).toEqual({
      status: "failed",
      reason: "lookup-failed",
      count: 1,
    });
  });

  it("is ready once every name is found, or with nothing to look up", () => {
    expect(resolution({ ...none, found: 3 })).toEqual({ status: "ready" });
    expect(resolution(none)).toEqual({ status: "ready" });
  });
});

describe("distinctCharacters", () => {
  it("keeps each character once", () => {
    expect(
      distinctCharacters([character("1", "Rem"), character("1", "rem"), character("2", "Ram")]),
    ).toEqual([character("1", "rem"), character("2", "Ram")]);
  });
});

describe("expire", () => {
  it("stops waiting for a $mm after five minutes", () => {
    const record = expire(harem(), now + WAIT_MS);

    expect(record.phase).toEqual({ status: "failed", reason: "not-sent", names: [], nameCount: 0 });
    expect(record.expiresAt).toBe(now + WAIT_MS + KEEP_FINISHED_MS);
    expect(listeningSyncs([record])).toEqual([]);
  });

  it("stops reading a $mm whose pages stopped turning", () => {
    const record = expire(readPages(harem(), page(1), 1, now), now + READ_MS);

    expect(record.phase).toMatchObject({ status: "failed", reason: "expired" });
  });

  it("stops lookups that took too long", () => {
    const record = expire(startResolving(harem(), 1, now), now + RESOLVE_IDLE_MS);

    expect(record.phase).toMatchObject({ status: "failed", reason: "timed-out" });
  });

  it("leaves a sync in time alone", () => {
    const record = harem();

    expect(expire(record, now + WAIT_MS - 1)).toBe(record);
  });

  it("leaves a finished sync alone", () => {
    const record = finish(harem(), { status: "done", added: 1, removed: 0, total: 1 }, now);

    expect(expire(record, now + KEEP_FINISHED_MS)).toBe(record);
  });
});

describe("listeningSyncs", () => {
  it("lists only the harem syncs that wait for or read a $mm", () => {
    const waiting = harem();
    const reading = readPages(harem({ id: "sync-2", userId: "2" }), page(1), 1, now);
    const resolving = startResolving(harem({ id: "sync-3" }), 1, now);
    const list = harem({ id: "sync-4", kind: "list" });

    expect(listeningSyncs([waiting, reading, resolving, list])).toEqual([
      { syncId: "sync-1", guildId, userId },
      { syncId: "sync-2", guildId, userId: "2" },
    ]);
  });
});

describe("visibleSyncs", () => {
  it("shows the viewer's syncs and those they started, in this guild", () => {
    const own = harem();
    const forOther = harem({ id: "list", kind: "list", userId: "9", requestedBy: admin });
    const elsewhere = harem({ id: "other-guild", guildId: "9" });

    expect(visibleSyncs([own, forOther, elsewhere], guildId, userId)).toEqual([own]);
    expect(visibleSyncs([own, forOther, elsewhere], guildId, admin)).toEqual([forOther]);
  });
});

describe("nextAlarm", () => {
  it("is the earliest time, never in the past", () => {
    expect(nextAlarm([5, null, 3], 0)).toBe(3);
    expect(nextAlarm([5, 3], 4)).toBe(4);
    expect(nextAlarm([null], 0)).toBeNull();
  });
});

describe("toSync", () => {
  it.each([
    ["waiting", harem()],
    ["reading", readPages(harem(), page(1), 1, now)],
    ["resolving", startResolving(harem(), 1, now)],
    ["done", finish(harem(), { status: "done", added: 1, removed: 2, total: 3 }, now)],
    [
      "failed",
      finish(harem(), { status: "failed", reason: "not-found", names: ["X"], nameCount: 1 }, now),
    ],
  ])("matches the website's contract when %s", (_, record) => {
    expect(Sync.parse(toSync(record, null))).toEqual(toSync(record, null));
  });

  it("counts the pages read", () => {
    expect(toSync(readPages(harem(), page(2), 1, now), null)).toMatchObject({
      status: "reading",
      pagesRead: 1,
      pageCount: 2,
    });
  });

  it("says until when mudae.net paused the lookups", () => {
    expect(toSync(startResolving(harem(), 1, now), now + 60_000)).toMatchObject({
      status: "resolving",
      pausedUntil: "2026-12-06T12:01:00.000Z",
    });
  });
});
