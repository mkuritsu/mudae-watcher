import type { Sync, SyncFailure } from "@mudae-watcher/api-contract";
import type { GuildUser, ListeningSync } from "@mudae-watcher/service-contract";

const MINUTE_MS = 60_000;
// To run `$mmkm` once the website asks for it.
export const WAIT_MS = 5 * MINUTE_MS;
// Between two pages of the `$mmkm`.
export const READ_MS = 3 * MINUTE_MS;
// Between two batches of saved characters.
export const SAVE_MS = 5 * MINUTE_MS;
// A finished sync is shown to its requester until then, or until they start the next one.
export const KEEP_FINISHED_MS = 24 * 60 * MINUTE_MS;

// The pages of a sync's `$mmkm` and the names it could not match live in the `Syncs` SQL tables, so
// a record stays small however many characters it holds.
export type SyncPhase =
  | { status: "waiting" }
  | { status: "reading"; messageId: string; pageCount: number; pagesRead: number }
  | { status: "saving"; processed: number; total: number; added: number; missingCount: number }
  | { status: "done"; added: number; removed: number; total: number }
  | { status: "failed"; reason: SyncFailure };

export type SyncRecord = {
  id: string;
  guildId: string;
  // Whose collection it changes.
  userId: string;
  // Who sends the `$mmkm`: the owner, or another member with `$mmkm @owner`.
  requesterId: string;
  // Saved with the characters; the bot sends it with the `$mmkm`.
  user: GuildUser | null;
  // The thumbnail of the `$mmkm` page read last.
  imageUrl: string | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  phase: SyncPhase;
};

export type PageInput = {
  messageId: string;
  page: number;
  pageCount: number;
  imageUrl?: string | null | undefined;
};

export type SavedBatch = { names: number; added: number; missing: number };

export function isActive(record: SyncRecord): boolean {
  const { status } = record.phase;
  return status === "waiting" || status === "reading" || status === "saving";
}

// Until its `$mmkm` is read or it times out.
export function isListening(record: SyncRecord): boolean {
  const { status } = record.phase;
  return status === "waiting" || status === "reading";
}

export function listeningSyncs(records: Iterable<SyncRecord>): Array<ListeningSync> {
  return [...records].flatMap((record) =>
    isListening(record)
      ? [
          {
            syncId: record.id,
            guildId: record.guildId,
            userId: record.userId,
            requesterId: record.requesterId,
          },
        ]
      : [],
  );
}

// Whether a sync is `requesterId`'s of `userId`'s collection: each member syncs a collection on
// their own, unaware of anyone else's sync of it.
export function isRequesterSync(
  record: SyncRecord,
  guildId: string,
  userId: string,
  requesterId: string,
): boolean {
  return (
    record.guildId === guildId && record.userId === userId && record.requesterId === requesterId
  );
}

// The syncs `requesterId` started of one member's collection.
export function requesterSyncs(
  records: Iterable<SyncRecord>,
  guildId: string,
  userId: string,
  requesterId: string,
): Array<SyncRecord> {
  return [...records]
    .filter((record) => isRequesterSync(record, guildId, userId, requesterId))
    .toSorted((a, b) => a.createdAt - b.createdAt);
}

export function newSync(
  fields: Pick<SyncRecord, "id" | "guildId" | "userId" | "requesterId" | "user">,
  now: number,
): SyncRecord {
  return {
    ...fields,
    imageUrl: null,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + WAIT_MS,
    phase: { status: "waiting" },
  };
}

// Whether a page continues the `$mmkm` being read or starts reading over: the user may run `$mmkm`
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
    imageUrl: input.imageUrl ?? record.imageUrl,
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

export function startSaving(record: SyncRecord, total: number, now: number): SyncRecord {
  return {
    ...record,
    updatedAt: now,
    expiresAt: now + SAVE_MS,
    phase: { status: "saving", processed: 0, total, added: 0, missingCount: 0 },
  };
}

// Counts a batch of names the guild matched and saved; a record that stopped saving is unchanged.
export function saveBatch(record: SyncRecord, batch: SavedBatch, now: number): SyncRecord {
  const { phase } = record;
  if (phase.status !== "saving") {
    return record;
  }
  return {
    ...record,
    updatedAt: now,
    expiresAt: now + SAVE_MS,
    phase: {
      ...phase,
      processed: Math.min(phase.processed + batch.names, phase.total),
      added: phase.added + batch.added,
      missingCount: phase.missingCount + batch.missing,
    },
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
    ? finish(record, { status: "failed", reason: expiryReason(record.phase) }, now)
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

// `missing`: the names a finished sync could not match.
export function toSync(record: SyncRecord, missing: ReadonlyArray<string> = []): Sync {
  const common = {
    id: record.id,
    userId: record.userId,
    requesterId: record.requesterId,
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
        imageUrl: record.imageUrl,
      };
    case "saving":
      return {
        ...common,
        status: "saving",
        processed: phase.processed,
        total: phase.total,
        added: phase.added,
        missingCount: phase.missingCount,
        imageUrl: record.imageUrl,
      };
    case "done":
      return {
        ...common,
        status: "done",
        added: phase.added,
        removed: phase.removed,
        total: phase.total,
        missing: [...missing],
      };
    case "failed":
      return { ...common, status: "failed", reason: phase.reason, missing: [...missing] };
  }
}
