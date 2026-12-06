import { Sync } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { PageInput, SyncRecord } from "../src/sync-state.ts";
import {
  KEEP_FINISHED_MS,
  LISTED_NAMES,
  READ_MS,
  SAVE_MS,
  WAIT_MS,
  expire,
  finish,
  listeningSyncs,
  newSync,
  nextAlarm,
  notFound,
  pageStep,
  readPages,
  startSaving,
  toSync,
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

function harem(overrides: Partial<SyncRecord> = {}): SyncRecord {
  return {
    ...newSync({ id: "sync-1", guildId, kind: "harem", userId, requestedBy: userId, user }, now),
    ...overrides,
  };
}

function page(pageNumber: number, overrides: Partial<PageInput> = {}): PageInput {
  return { messageId: "m1", page: pageNumber, pageCount: 2, ...overrides };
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

  it("refuses pages once the names are being saved", () => {
    expect(pageStep(startSaving(harem(), now), page(1), now)).toBeNull();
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

describe("startSaving", () => {
  it("gives the save a few minutes", () => {
    expect(startSaving(readPages(harem(), page(1), 1, now), now)).toMatchObject({
      expiresAt: now + SAVE_MS,
      phase: { status: "saving" },
    });
  });
});

describe("notFound", () => {
  it("fails the sync, listing the first names", () => {
    const names = Array.from({ length: LISTED_NAMES + 5 }, (_, index) => `C${index}`);

    expect(notFound(names)).toEqual({
      status: "failed",
      reason: "not-found",
      names: names.slice(0, LISTED_NAMES),
      nameCount: LISTED_NAMES + 5,
    });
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

  it("gives up on a save that never finished", () => {
    const record = expire(startSaving(harem(), now), now + SAVE_MS);

    expect(record.phase).toMatchObject({ status: "failed", reason: "error" });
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
    const saving = startSaving(harem({ id: "sync-3" }), now);
    const list = harem({ id: "sync-4", kind: "list" });

    expect(listeningSyncs([waiting, reading, saving, list])).toEqual([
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
    ["saving", startSaving(harem(), now)],
    ["done", finish(harem(), { status: "done", added: 1, removed: 2, total: 3 }, now)],
    [
      "failed",
      finish(harem(), { status: "failed", reason: "not-found", names: ["X"], nameCount: 1 }, now),
    ],
  ])("matches the website's contract when %s", (_, record) => {
    expect(Sync.parse(toSync(record))).toEqual(toSync(record));
  });

  it("counts the pages read", () => {
    expect(toSync(readPages(harem(), page(2), 1, now))).toMatchObject({
      status: "reading",
      pagesRead: 1,
      pageCount: 2,
    });
  });
});
