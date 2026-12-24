import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { Sync } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { FinishedSync } from "../../src/sync/progress.ts";
import {
  PAGE_DWELL_MS,
  PAGE_HOLD_MS,
  addToCollection,
  describeResult,
  failedStep,
  formatCountdown,
  fraction,
  isActiveSync,
  isFinished,
  latestSync,
  nextPage,
  pageOf,
  readEveryPage,
  switchDelay,
} from "../../src/sync/progress.ts";

const common = {
  id: "sync-1",
  userId: "1",
  requesterId: "1",
  startedAt: "2026-12-06T12:00:00.000Z",
} as const;
const expiresAt = "2026-12-06T12:05:00.000Z";

const waiting = Sync.parse({ ...common, status: "waiting", expiresAt });
const reading = Sync.parse({
  ...common,
  status: "reading",
  expiresAt,
  pagesRead: 1,
  pageCount: 4,
  imageUrl: null,
});
const saving = Sync.parse({
  ...common,
  status: "saving",
  processed: 25,
  total: 80,
  added: 20,
  missingCount: 1,
  imageUrl: null,
});

function finished(data: unknown): FinishedSync {
  const sync = Sync.parse(data);
  if (!isFinished(sync)) {
    throw new Error(`Expected a finished sync, got ${sync.status}`);
  }
  return sync;
}

function done(missing: Array<string> = []) {
  return finished({ ...common, status: "done", added: 3, removed: 1, total: 1200, missing });
}

function empty(removed: number) {
  return finished({ ...common, status: "done", added: 0, removed, total: 0, missing: [] });
}

function failed(reason: string, missing: Array<string> = []) {
  return finished({ ...common, status: "failed", reason, missing });
}

function character(id: string, name = `Character ${id}`): CollectionCharacter {
  return {
    id,
    name,
    uniqueName: name,
    series: "Series",
    gender: "female",
    claimedAt: "2026-12-06T12:00:00.000Z",
    imageUrl: null,
    kakera: null,
    kakeraUpdatedAt: null,
  };
}

describe("isActiveSync", () => {
  it("is true until the sync finishes", () => {
    expect([waiting, reading, saving].every(isActiveSync)).toBe(true);
    expect([done(), failed("error")].some(isActiveSync)).toBe(false);
  });
});

describe("latestSync", () => {
  it("is the one started last", () => {
    const later = { ...done(), id: "sync-2", startedAt: "2026-12-06T13:00:00.000Z" };

    expect(latestSync([later, waiting])).toBe(later);
    expect(latestSync([])).toBeUndefined();
  });
});

describe("pageOf", () => {
  it("gives each step its page", () => {
    expect([undefined, waiting, reading, saving, done(), failed("expired")].map(pageOf)).toEqual([
      "send",
      "send",
      "read",
      "save",
      "result",
      "result",
    ]);
  });
});

describe("nextPage", () => {
  it("stays while the step goes on", () => {
    expect(nextPage("send", waiting)).toBe("send");
    expect(nextPage("read", reading)).toBe("read");
  });

  it("moves one page at a time, even when the sync skipped one", () => {
    expect(nextPage("send", saving)).toBe("read");
    expect(nextPage("read", done())).toBe("save");
    expect(nextPage("save", done())).toBe("result");
  });

  it("goes straight to the result of a failure", () => {
    expect(nextPage("send", failed("not-sent"))).toBe("result");
    expect(nextPage("read", failed("expired"))).toBe("result");
  });
});

describe("failedStep", () => {
  it("is the step a failed sync stopped at", () => {
    expect(failedStep(reading)).toBeNull();
    expect(failedStep(failed("not-sent"))).toBe("send");
    expect(failedStep(failed("expired"))).toBe("read");
    expect(failedStep(failed("not-found"))).toBe("save");
    expect(failedStep(failed("error"))).toBe("save");
  });
});

describe("readEveryPage", () => {
  it("is false while pages are still being turned", () => {
    expect(readEveryPage(undefined)).toBe(false);
    expect(readEveryPage(waiting)).toBe(false);
    expect(readEveryPage(reading)).toBe(false);
  });

  it("stays true when saving the characters fails", () => {
    expect(readEveryPage(saving)).toBe(true);
    expect(readEveryPage(done())).toBe(true);
    expect(readEveryPage(failed("not-found"))).toBe(true);
    expect(readEveryPage(failed("error"))).toBe(true);
  });

  it("is false when the pages stopped coming", () => {
    expect(readEveryPage(failed("not-sent"))).toBe(false);
    expect(readEveryPage(failed("expired"))).toBe(false);
  });
});

describe("switchDelay", () => {
  it("lets a page that just came up stay a while", () => {
    expect(switchDelay(100, 100)).toBe(PAGE_DWELL_MS - 100);
  });

  it("holds a page whose step just ended, however long it was up", () => {
    expect(switchDelay(60_000, 0)).toBe(PAGE_HOLD_MS);
  });

  it("switches at once when both have passed", () => {
    expect(switchDelay(PAGE_DWELL_MS, PAGE_HOLD_MS)).toBe(0);
  });
});

describe("formatCountdown", () => {
  it("shows minutes and seconds, rounding up", () => {
    expect(formatCountdown(299_001)).toBe("5:00");
    expect(formatCountdown(65_000)).toBe("1:05");
    expect(formatCountdown(-5)).toBe("0:00");
  });
});

describe("fraction", () => {
  it("stays between 0 and 1", () => {
    expect(fraction(1, 4)).toBe(0.25);
    expect(fraction(5, 4)).toBe(1);
    expect(fraction(1, 0)).toBe(0);
  });
});

describe("describeResult", () => {
  it("sums up a synced collection", () => {
    expect(describeResult(done())).toEqual({
      title: "Collection synced",
      detail: "1,200 characters in your collection: 3 new, 1 gone.",
      tone: "done",
    });
  });

  it("names the owner of someone else's collection", () => {
    expect(describeResult(done(), "Nelly").detail).toBe(
      "1,200 characters in Nelly’s collection: 3 new, 1 gone.",
    );
    expect(describeResult(failed("not-sent"), "Nelly").detail).toBe(
      "Mudae Watcher stopped waiting for Nelly’s $mmkm after five minutes. Nelly’s collection didn’t change.",
    );
  });

  it("says an empty harem leaves the collection empty", () => {
    expect(describeResult(empty(0), "Jay")).toEqual({
      title: "The collection is empty",
      detail: "Jay’s $mmkm lists no characters.",
      tone: "done",
    });
    expect(describeResult(empty(2)).detail).toBe(
      "Your $mmkm lists no characters. 2 characters left it.",
    );
  });

  it("says so when some names were left out", () => {
    expect(describeResult(done(["Nobody"])).title).toBe("Collection partly synced");
  });

  it.each([
    ["not-sent", "No $mmkm arrived"],
    ["expired", "The sync timed out"],
    ["not-found", "No character was found"],
    ["error", "The sync failed"],
  ])("explains a %s failure", (reason, title) => {
    expect(describeResult(failed(reason))).toMatchObject({ title, tone: "failed" });
  });
});

describe("addToCollection", () => {
  it("adds new characters first and replaces those already there", () => {
    const kept = character("1");
    const updated = { ...character("2"), imageUrl: "https://mudae.net/uploads/2/a.png" };
    const added = character("3");

    expect(addToCollection([kept, character("2")], [updated, added])).toEqual([
      added,
      kept,
      updated,
    ]);
  });
});
