import { Sync } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { describeSync, isActiveSync } from "../../src/sync/progress.ts";

const common = {
  id: "sync-1",
  userId: "1",
  requestedBy: "1",
  startedAt: "2026-12-06T12:00:00.000Z",
} as const;
const expiresAt = "2026-12-06T12:05:00.000Z";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Fields = DistributiveOmit<Sync, keyof typeof common | "kind" | "expiresAt">;

function harem(sync: Fields): Sync {
  return Sync.parse({ ...common, kind: "harem", expiresAt, ...sync });
}

function list(sync: Fields): Sync {
  return Sync.parse({ ...common, kind: "list", expiresAt, ...sync });
}

describe("describeSync", () => {
  it("asks for a $mm, without a count yet", () => {
    expect(describeSync(harem({ status: "waiting" }))).toMatchObject({
      title: "Send $mm in Discord",
      progress: null,
      state: "active",
    });
  });

  it("counts the pages read", () => {
    expect(describeSync(harem({ status: "reading", pagesRead: 1, pageCount: 4 }))).toMatchObject({
      title: "Turn every page",
      progress: 0.25,
    });
  });

  it("matches the characters", () => {
    expect(describeSync(harem({ status: "saving" }))).toEqual({
      title: "Matching your characters",
      detail: "Finding every character in Mudae Watcher’s database.",
      progress: null,
      state: "active",
    });
  });

  it("names whose collection a list adds to", () => {
    expect(describeSync(list({ status: "saving" }), "Someone")).toMatchObject({
      title: "Adding to Someone’s collection",
    });
  });

  it("sums up a finished sync", () => {
    expect(
      describeSync(harem({ status: "done", added: 3, removed: 1, total: 1200 })),
    ).toMatchObject({
      title: "Collection synced",
      detail: "1,200 characters: 3 new, 1 gone.",
      state: "done",
    });
    expect(describeSync(list({ status: "done", added: 1, removed: 0, total: 9 }))).toMatchObject({
      title: "Added to your collection",
      detail: "1 new character, 9 in all.",
    });
  });

  it("lists the first names the database doesn’t know", () => {
    const names = Array.from({ length: 10 }, (_, index) => `C${index}`);

    expect(
      describeSync(harem({ status: "failed", reason: "not-found", names, nameCount: 10 })).detail,
    ).toBe(
      "Mudae Watcher’s database has no character named C0, C1, C2, C3, C4, C5, C6, C7 and 2 more. Your collection didn’t change.",
    );
  });

  it("counts the names a big sync didn’t list", () => {
    const names = Array.from({ length: 50 }, (_, index) => `C${index}`);

    expect(
      describeSync(harem({ status: "failed", reason: "not-found", names, nameCount: 1234 })).detail,
    ).toContain("C7 and 1,226 more.");
  });

  it("explains a $mm that never came", () => {
    expect(
      describeSync(harem({ status: "failed", reason: "not-sent", names: [], nameCount: 0 })),
    ).toMatchObject({ title: "No $mm arrived", state: "failed" });
  });

  it.each(["expired", "error"] as const)("explains a %s sync", (reason) => {
    expect(
      describeSync(list({ status: "failed", reason, names: ["X"], nameCount: 1 })),
    ).toMatchObject({
      state: "failed",
      detail: expect.stringContaining("Nothing was added."),
    });
  });
});

describe("isActiveSync", () => {
  it("is true until the sync finishes", () => {
    expect(isActiveSync(harem({ status: "waiting" }))).toBe(true);
    expect(isActiveSync(harem({ status: "saving" }))).toBe(true);
    expect(isActiveSync(harem({ status: "done", added: 0, removed: 0, total: 0 }))).toBe(false);
  });
});
