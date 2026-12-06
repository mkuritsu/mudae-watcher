import type { Sync, SyncFailure, SyncKind } from "@mudae-watcher/api-contract";
import type { GuildUser, ListeningSync } from "@mudae-watcher/service-contract";

import type { FoundCharacter } from "./character-search.ts";
import { nameKey } from "./character-search.ts";

const MINUTE_MS = 60_000;
// To run `$mm` once the website asks for it.
export const WAIT_MS = 5 * MINUTE_MS;
// Between two pages of the `$mm`.
export const READ_MS = 3 * MINUTE_MS;
// Between two answers from the lookup queue; longer than mudae.net's longest pause.
export const RESOLVE_IDLE_MS = 30 * MINUTE_MS;
// For every name to be looked up, however big the sync.
export const MAX_RESOLVE_MS = 12 * 60 * MINUTE_MS;
// A finished sync is shown on the website until then, or until the next one starts.
export const KEEP_FINISHED_MS = 24 * 60 * MINUTE_MS;
// A failed sync names this many of the characters that failed it.
export const LISTED_NAMES = 50;

// The names of a sync and the pages of its `$mm` live in the `Syncs` SQL tables, so a record
// stays small however many characters it holds.
export type SyncPhase =
  | { status: "waiting" }
  | { status: "reading"; messageId: string; pageCount: number; pagesRead: number }
  | { status: "resolving"; since: number; total: number; resolved: number; saving: boolean }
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

export type LookupCounts = {
  queued: number;
  sent: number;
  found: number;
  missing: number;
  failed: number;
};

export type Resolution =
  | { status: "pending" }
  | { status: "ready" }
  | { status: "failed"; reason: "not-found" | "lookup-failed"; count: number };

export function isActive(record: SyncRecord): boolean {
  const { status } = record.phase;
  return status === "waiting" || status === "reading" || status === "resolving";
}

// Only a sync started on the website, and only until its `$mm` is read or it times out.
export function isListening(record: SyncRecord): boolean {
  const { status } = record.phase;
  return record.kind === "harem" && (status === "waiting" || status === "reading");
}

export function isResolving(
  record: SyncRecord,
): record is SyncRecord & { phase: Extract<SyncPhase, { status: "resolving" }> } {
  return record.phase.status === "resolving";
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

// Uniquely named, keeping the first spelling of each name.
export function uniqueNames(names: Iterable<string>): Array<string> {
  const byKey = new Map<string, string>();
  for (const name of names) {
    const trimmed = name.trim();
    const key = nameKey(trimmed);
    if (key && !byKey.has(key)) {
      byKey.set(key, trimmed);
    }
  }
  return [...byKey.values()];
}

// The characters that are the only one with their name, by name key.
export function uniquelyNamed(
  characters: ReadonlyArray<FoundCharacter>,
): Map<string, FoundCharacter> {
  const byKey = new Map<string, FoundCharacter | null>();
  for (const { characterId, name, series, imageUrl } of characters) {
    const key = nameKey(name);
    byKey.set(key, byKey.has(key) ? null : { characterId, name, series, imageUrl });
  }
  return new Map(
    [...byKey].flatMap(([key, character]) => (character ? [[key, character] as const] : [])),
  );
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

function resolveDeadline(since: number, now: number) {
  return Math.min(now + RESOLVE_IDLE_MS, since + MAX_RESOLVE_MS);
}

export function startResolving(record: SyncRecord, total: number, now: number): SyncRecord {
  return {
    ...record,
    updatedAt: now,
    expiresAt: resolveDeadline(now, now),
    phase: { status: "resolving", since: now, total, resolved: 0, saving: false },
  };
}

// The queue answered: the sync made progress and has more time.
export function tally(record: SyncRecord, counts: LookupCounts, now: number): SyncRecord {
  const { phase } = record;
  if (phase.status !== "resolving") {
    return record;
  }
  return {
    ...record,
    updatedAt: now,
    expiresAt: resolveDeadline(phase.since, now),
    phase: { ...phase, resolved: counts.found + counts.missing + counts.failed },
  };
}

export function saving(record: SyncRecord): SyncRecord {
  const { phase } = record;
  return phase.status === "resolving" ? { ...record, phase: { ...phase, saving: true } } : record;
}

// No partial syncs: a single name that cannot be matched fails the whole sync.
export function resolution(counts: LookupCounts): Resolution {
  if (counts.queued > 0 || counts.sent > 0) {
    return { status: "pending" };
  }
  if (counts.missing > 0) {
    return { status: "failed", reason: "not-found", count: counts.missing };
  }
  if (counts.failed > 0) {
    return { status: "failed", reason: "lookup-failed", count: counts.failed };
  }
  return { status: "ready" };
}

// Each character once, however many of its names were listed.
export function distinctCharacters(
  characters: ReadonlyArray<FoundCharacter>,
): Array<FoundCharacter> {
  return [...new Map(characters.map((character) => [character.characterId, character])).values()];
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
    case "resolving":
    case "done":
    case "failed":
      return "timed-out";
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

export function toSync(record: SyncRecord, pausedUntil: number | null): Sync {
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
    case "resolving":
      return {
        ...common,
        status: "resolving",
        resolved: phase.resolved,
        total: phase.total,
        pausedUntil: pausedUntil === null ? null : iso(pausedUntil),
      };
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
