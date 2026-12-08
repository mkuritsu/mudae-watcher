import type { CollectionCharacter, Sync } from "@mudae-watcher/api-contract";

export type FinishedSync = Extract<Sync, { status: "done" | "failed" }>;

// The sync dialog's pages, in the order a sync goes through them.
export const SYNC_PAGES = ["send", "read", "save", "result"] as const;
export type SyncPage = (typeof SYNC_PAGES)[number];

// Every page stays up at least this long, and a page whose step just finished stays this much
// longer, so its last change (the 🔍 reaction, the last page turned) can be seen.
export const PAGE_DWELL_MS = 1100;
export const PAGE_HOLD_MS = 800;

export function isActiveSync(sync: Sync): boolean {
  return sync.status === "waiting" || sync.status === "reading" || sync.status === "saving";
}

export function isFinished(sync: Sync): sync is FinishedSync {
  return !isActiveSync(sync);
}

export function latestSync(syncs: ReadonlyArray<Sync>): Sync | undefined {
  return syncs.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)).at(-1);
}

export function pageOf(sync: Sync | undefined): SyncPage {
  switch (sync?.status) {
    case undefined:
    case "waiting":
      return "send";
    case "reading":
      return "read";
    case "saving":
      return "save";
    case "done":
    case "failed":
      return "result";
  }
}

// The step a failed sync stopped at.
export function failedStep(sync: Sync | undefined): SyncPage | null {
  if (sync?.status !== "failed") {
    return null;
  }
  switch (sync.reason) {
    case "not-sent":
      return "send";
    case "expired":
      return "read";
    case "not-found":
    case "error":
      return "save";
  }
}

// Whether every page of the `$mmkm` was read, even if saving its characters then failed.
export function readEveryPage(sync: Sync | undefined): boolean {
  return sync?.status === "saving" || sync?.status === "done" || failedStep(sync) === "save";
}

export function pageIndex(page: SyncPage): number {
  return SYNC_PAGES.indexOf(page);
}

// The page to show after `shown`: one step at a time, as the sync went through them, but a
// failure goes straight to its result.
export function nextPage(shown: SyncPage, sync: Sync | undefined): SyncPage {
  const target = pageOf(sync);
  if (sync?.status === "failed") {
    return target;
  }
  const next = Math.min(pageIndex(shown) + 1, pageIndex(target));
  return SYNC_PAGES[Math.max(next, pageIndex(shown))] ?? target;
}

// How long to wait before leaving a page shown for `shownMs`, whose step ended `endedMs` ago.
export function switchDelay(shownMs: number, endedMs: number): number {
  return Math.max(PAGE_DWELL_MS - shownMs, PAGE_HOLD_MS - endedMs, 0);
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

// "4:05" for the time left, never below zero.
export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Between 0 and 1.
export function fraction(part: number, whole: number): number {
  return whole > 0 ? Math.min(Math.max(part / whole, 0), 1) : 0;
}

export type SyncResult = {
  title: string;
  detail: string;
  tone: "done" | "failed";
};

// "your", or "Nelly’s" for the collection of another member, named by `owner`.
export function possessive(owner: string | null): string {
  return owner === null ? "your" : `${owner}’s`;
}

// `owner`: the display name of the member whose collection it is, null for the viewer's own.
export function describeResult(sync: FinishedSync, owner: string | null = null): SyncResult {
  const whose = possessive(owner);
  const unchanged = `${owner === null ? "Your" : whose} collection didn’t change.`;
  if (sync.status === "done" && sync.total === 0 && sync.missing.length === 0) {
    const gone = sync.removed > 0 ? ` ${plural(sync.removed, "character")} left it.` : "";
    return {
      title: "The collection is empty",
      detail: `${owner === null ? "Your" : whose} $mmkm lists no characters.${gone}`,
      tone: "done",
    };
  }
  if (sync.status === "done") {
    const changes = [
      `${sync.added.toLocaleString("en")} new`,
      `${sync.removed.toLocaleString("en")} gone`,
    ];
    return {
      title: sync.missing.length > 0 ? "Collection partly synced" : "Collection synced",
      detail: `${plural(sync.total, "character")} in ${whose} collection: ${changes.join(", ")}.`,
      tone: "done",
    };
  }
  switch (sync.reason) {
    case "not-sent":
      return {
        title: "No $mmkm arrived",
        detail: `Mudae Watcher stopped waiting for ${whose} $mmkm after five minutes. ${unchanged}`,
        tone: "failed",
      };
    case "expired":
      return {
        title: "The sync timed out",
        detail: `Mudae Watcher didn’t see every page of ${whose} $mmkm in time. ${unchanged}`,
        tone: "failed",
      };
    case "not-found":
      return {
        title: "No character was found",
        detail: `None of the names in ${whose} $mmkm are in Mudae Watcher’s database. ${unchanged}`,
        tone: "failed",
      };
    case "error":
      return {
        title: "The sync failed",
        detail: `Something went wrong while saving ${whose} characters. Try again in a moment.`,
        tone: "failed",
      };
  }
}

// Adds what a sync just saved to the collection; a character already there is replaced.
export function addToCollection(
  collection: ReadonlyArray<CollectionCharacter>,
  added: ReadonlyArray<CollectionCharacter>,
): Array<CollectionCharacter> {
  const incoming = new Map(added.map((character) => [character.id, character]));
  const kept = collection.map((character) => incoming.get(character.id) ?? character);
  const known = new Set(collection.map(({ id }) => id));
  return [...[...incoming.values()].filter(({ id }) => !known.has(id)), ...kept];
}
