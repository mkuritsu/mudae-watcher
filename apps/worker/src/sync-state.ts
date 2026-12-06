import type { Sync, SyncFailure, SyncKind } from "@mudae-watcher/api-contract";
import type { GuildUser, ListeningSync } from "@mudae-watcher/service-contract";

const MINUTE_MS = 60_000;
// To run `$mm` once the website asks for it.
export const WAIT_MS = 5 * MINUTE_MS;
// Between two pages of the `$mm`.
export const READ_MS = 3 * MINUTE_MS;
export const SAVE_MS = 5 * MINUTE_MS;
// A finished sync is shown on the website until then, or until the next one starts.
export const KEEP_FINISHED_MS = 24 * 60 * MINUTE_MS;
// A failed sync names this many of the characters that failed it.
export const LISTED_NAMES = 50;

// The pages of a sync's `$mm` live in the `Syncs` SQL tables, so a record stays small however
// many characters it holds.
export type SyncPhase =
  | { status: "waiting" }
  | { status: "reading"; messageId: string; pageCount: number; pagesRead: number }
  | { status: "saving" }
  | { status: "done"; added: number; removed: number; total: number }
  | { status: "failed"; reason: SyncFailure; names: Array<string>; nameCount: number };

export type SyncRecord = {
  id: string;
  guildId: string;
  kind: SyncKind;
  // Whose collection it changes.
  userId: string;
  requestedBy: string;
  // Saved with the characters; the bot sends it with the `$mm`.
  user: GuildUser | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  phase: SyncPhase;
};

export type PageInput = { messageId: string; page: number; pageCount: number };

export function isActive(record: SyncRecord): boolean {
  const { status } = record.phase;
  return status === "waiting" || status === "reading" || status === "saving";
}

// Only a sync started on the website, and only until its `$mm` is read or it times out.
export function isListening(record: SyncRecord): boolean {
  const { status } = record.phase;
  return record.kind === "harem" && (status === "waiting" || status === "reading");
}

export function listeningSyncs(records: Iterable<SyncRecord>): Array<ListeningSync> {
  return [...records].flatMap((record) =>
    isListening(record)
      ? [{ syncId: record.id, guildId: record.guildId, userId: record.userId }]
      : [],
  );
}

export function visibleSyncs(
  records: Iterable<SyncRecord>,
  guildId: string,
  viewerId: string,
): Array<SyncRecord> {
  return [...records]
    .filter(
      (record) =>
        record.guildId === guildId &&
        (record.userId === viewerId || record.requestedBy === viewerId),
    )
    .toSorted((a, b) => a.createdAt - b.createdAt);
}

export function newSync(
  fields: Pick<SyncRecord, "id" | "guildId" | "kind" | "userId" | "requestedBy" | "user">,
  now: number,
): SyncRecord {
  return {
    ...fields,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + WAIT_MS,
    phase: { status: "waiting" },
  };
}

// Whether a page continues the `$mm` being read or starts reading over: the user may run `$mm`
// again, or claim someone mid-sync, and a new message or page count means a different list.
export function pageStep(
  record: SyncRecord,
  input: PageInput,
  now: number,
): { restart: boolean } | null {
  const { phase } = record;
  if (!isListening(record) || input.page > input.pageCount || record.expiresAt <= now) {
    return null;
  }
  return {
    restart:
      phase.status !== "reading" ||
      phase.messageId !== input.messageId ||
      phase.pageCount !== input.pageCount,
  };
}

export function readPages(
  record: SyncRecord,
  input: PageInput,
  pagesRead: number,
  now: number,
): SyncRecord {
  return {
    ...record,
    updatedAt: now,
    expiresAt: now + READ_MS,
    phase: {
      status: "reading",
      messageId: input.messageId,
      pageCount: input.pageCount,
      pagesRead,
    },
  };
}

export function startSaving(record: SyncRecord, now: number): SyncRecord {
  return { ...record, updatedAt: now, expiresAt: now + SAVE_MS, phase: { status: "saving" } };
}

// No partial syncs: a single name that cannot be matched fails the whole sync.
export function notFound(names: ReadonlyArray<string>): SyncPhase {
  return {
    status: "failed",
    reason: "not-found",
    names: names.slice(0, LISTED_NAMES),
    nameCount: names.length,
  };
}

export function finish(record: SyncRecord, phase: SyncPhase, now: number): SyncRecord {
  return { ...record, updatedAt: now, expiresAt: now + KEEP_FINISHED_MS, phase };
}

function expiryReason(phase: SyncPhase): SyncFailure {
  switch (phase.status) {
    case "waiting":
      return "not-sent";
    case "reading":
      return "expired";
    case "saving":
    case "done":
    case "failed":
      return "error";
  }
}

export function expire(record: SyncRecord, now: number): SyncRecord {
  return isActive(record) && record.expiresAt <= now
    ? finish(
        record,
        { status: "failed", reason: expiryReason(record.phase), names: [], nameCount: 0 },
        now,
      )
    : record;
}

// The earliest time something must happen, never in the past.
export function nextAlarm(times: Iterable<number | null>, now: number): number | null {
  const pending = [...times].filter((time) => time !== null);
  return pending.length > 0 ? Math.max(Math.min(...pending), now) : null;
}

function iso(time: number): string {
  return new Date(time).toISOString();
}

export function toSync(record: SyncRecord): Sync {
  const common = {
    id: record.id,
    kind: record.kind,
    userId: record.userId,
    requestedBy: record.requestedBy,
    startedAt: iso(record.createdAt),
  };
  const { phase } = record;
  switch (phase.status) {
    case "waiting":
      return { ...common, status: "waiting", expiresAt: iso(record.expiresAt) };
    case "reading":
      return {
        ...common,
        status: "reading",
        expiresAt: iso(record.expiresAt),
        pagesRead: phase.pagesRead,
        pageCount: phase.pageCount,
      };
    case "saving":
      return { ...common, status: "saving" };
    case "done":
      return {
        ...common,
        status: "done",
        added: phase.added,
        removed: phase.removed,
        total: phase.total,
      };
    case "failed":
      return {
        ...common,
        status: "failed",
        reason: phase.reason,
        names: phase.names,
        nameCount: phase.nameCount,
      };
  }
}
