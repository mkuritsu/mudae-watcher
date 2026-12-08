import { Sync } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { PageInput, SyncRecord } from "../../src/syncs/state.ts";
import {
  KEEP_FINISHED_MS,
  READ_MS,
  SAVE_MS,
  WAIT_MS,
  expire,
  finish,
  listeningSyncs,
  newSync,
  nextAlarm,
  pageStep,
  readPages,
  requesterSyncs,
  saveBatch,
  startSaving,
  toSync,
} from "../../src/syncs/state.ts";

const now = Date.parse("2026-12-06T12:00:00.000Z");
const guildId = "100000000000000001";
const userId = "200000000000000002";
const requesterId = "300000000000000003";

const user = {
  userId,
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

function harem(overrides: Partial<SyncRecord> = {}): SyncRecord {
  return {
    ...newSync({ id: "sync-1", guildId, userId, requesterId: userId, user }, now),
    ...overrides,
  };
}

function page(pageNumber: number, overrides: Partial<PageInput> = {}): PageInput {
  return { messageId: "m1", page: pageNumber, pageCount: 2, ...overrides };
}

describe("newSync", () => {
  it("waits five minutes for a $mmkm", () => {
    expect(harem()).toMatchObject({ phase: { status: "waiting" }, expiresAt: now + WAIT_MS });
  });
});

describe("pageStep", () => {
  it("starts reading at the first page it sees", () => {
    expect(pageStep(harem(), page(2), now)).toEqual({ restart: true });
  });

  it("continues the $mmkm being read", () => {
    const reading = readPages(harem(), page(1), 1, now);

    expect(pageStep(reading, page(2), now)).toEqual({ restart: false });
  });

  it.each([
    ["a new $mmkm", { messageId: "m2" }],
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
    expect(pageStep(startSaving(harem(), 10, now), page(1), now)).toBeNull();
  });
});

describe("readPages", () => {
  it("counts the pages and gives the user time for the next one", () => {
    expect(readPages(harem(), page(1), 1, now)).toMatchObject({
      expiresAt: now + READ_MS,
      phase: { status: "reading", messageId: "m1", pageCount: 2, pagesRead: 1 },
    });
  });

  it("keeps the thumbnail of the last page that had one", () => {
    const imageUrl = "https://mudae.net/uploads/1/a.png";
    const first = readPages(harem(), page(1, { imageUrl }), 1, now);

    expect(first.imageUrl).toBe(imageUrl);
    expect(readPages(first, page(2), 2, now).imageUrl).toBe(imageUrl);
    expect(toSync(startSaving(first, 10, now))).toMatchObject({ status: "saving", imageUrl });
  });
});

describe("startSaving", () => {
  it("gives the save a few minutes, with nothing saved yet", () => {
    expect(startSaving(readPages(harem(), page(1), 1, now), 30, now)).toMatchObject({
      expiresAt: now + SAVE_MS,
      phase: { status: "saving", processed: 0, total: 30, added: 0, missingCount: 0 },
    });
  });
});

describe("saveBatch", () => {
  it("counts each batch and gives the next one a few more minutes", () => {
    const first = saveBatch(
      startSaving(harem(), 30, now),
      { names: 25, added: 20, missing: 1 },
      now,
    );
    const second = saveBatch(first, { names: 5, added: 2, missing: 3 }, now + 1000);

    expect(second).toMatchObject({
      expiresAt: now + 1000 + SAVE_MS,
      phase: { status: "saving", processed: 30, total: 30, added: 22, missingCount: 4 },
    });
  });

  it("never counts past the total", () => {
    const saved = saveBatch(startSaving(harem(), 3, now), { names: 25, added: 0, missing: 0 }, now);

    expect(saved.phase).toMatchObject({ processed: 3, total: 3 });
  });

  it("leaves a sync that stopped saving alone", () => {
    const record = finish(harem(), { status: "failed", reason: "error" }, now);

    expect(saveBatch(record, { names: 1, added: 1, missing: 0 }, now)).toBe(record);
  });
});

describe("expire", () => {
  it("stops waiting for a $mmkm after five minutes", () => {
    const record = expire(harem(), now + WAIT_MS);

    expect(record.phase).toEqual({ status: "failed", reason: "not-sent" });
    expect(record.expiresAt).toBe(now + WAIT_MS + KEEP_FINISHED_MS);
    expect(listeningSyncs([record])).toEqual([]);
  });

  it("stops reading a $mmkm whose pages stopped turning", () => {
    const record = expire(readPages(harem(), page(1), 1, now), now + READ_MS);

    expect(record.phase).toMatchObject({ status: "failed", reason: "expired" });
  });

  it("gives up on a save that never finished", () => {
    const record = expire(startSaving(harem(), 10, now), now + SAVE_MS);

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
  it("lists only the syncs that wait for or read a $mmkm", () => {
    const waiting = harem();
    const reading = readPages(harem({ id: "sync-2", userId: "2", requesterId }), page(1), 1, now);
    const saving = startSaving(harem({ id: "sync-3" }), 10, now);

    expect(listeningSyncs([waiting, reading, saving])).toEqual([
      { syncId: "sync-1", guildId, userId, requesterId: userId },
      { syncId: "sync-2", guildId, userId: "2", requesterId },
    ]);
  });
});

describe("requesterSyncs", () => {
  it("shows only the requester's syncs of the member's collection in this guild, oldest first", () => {
    const newer = harem({ createdAt: now + 1 });
    const older = harem({ id: "older", createdAt: now });
    const byAnotherRequester = harem({ id: "another-requester", requesterId });
    const anotherCollection = harem({ id: "another-collection", userId: "9" });
    const elsewhere = harem({ id: "other-guild", guildId: "9" });

    expect(
      requesterSyncs(
        [newer, older, byAnotherRequester, anotherCollection, elsewhere],
        guildId,
        userId,
        userId,
      ),
    ).toEqual([older, newer]);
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
    ["saving", startSaving(harem(), 10, now)],
    ["done", finish(harem(), { status: "done", added: 1, removed: 2, total: 3 }, now)],
    ["failed", finish(harem(), { status: "failed", reason: "not-found" }, now)],
  ])("matches the website's contract when %s", (_, record) => {
    expect(Sync.parse(toSync(record, ["X"]))).toEqual(toSync(record, ["X"]));
  });

  it("lists every name a finished sync could not match", () => {
    const names = Array.from({ length: 120 }, (_, index) => `Character ${index}`);
    const done = finish(harem(), { status: "done", added: 1, removed: 0, total: 1 }, now);

    expect(toSync(done, names)).toMatchObject({ status: "done", missing: names });
  });

  it("tells whose collection it changes and who sends the $mmkm", () => {
    expect(toSync(harem({ requesterId }))).toMatchObject({ userId, requesterId });
  });

  it("counts the pages read", () => {
    expect(toSync(readPages(harem(), page(2), 1, now))).toMatchObject({
      status: "reading",
      pagesRead: 1,
      pageCount: 2,
    });
  });
});
