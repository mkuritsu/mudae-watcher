import type { LogEntry, LogKind } from "@mudae-watcher/api-contract";
import { matchesWord, searchWords } from "@mudae-watcher/character-search";

export type LogsFilter = { kind: LogKind | undefined; search: string };

export const NO_LOGS_FILTER: LogsFilter = { kind: undefined, search: "" };

function hasWords(
  { user, target, characters, received }: LogEntry,
  words: ReadonlyArray<string>,
): boolean {
  const members = [user, target].flatMap((member) =>
    member ? [member.displayName, member.username] : [],
  );
  return [...characters, ...received].some(({ name, series }) => {
    const texts = [...members, name ?? "", series ?? ""];
    return words.every((word) => texts.some((text) => matchesWord(text, word)));
  });
}

function compareEntries(a: LogEntry, b: LogEntry): number {
  if (a.at !== b.at) {
    return a.at < b.at ? -1 : 1;
  }
  return Number(a.id) - Number(b.id);
}

export function mergeEntries(
  known: ReadonlyArray<LogEntry>,
  added: ReadonlyArray<LogEntry>,
  { kind, search } = NO_LOGS_FILTER,
): Array<LogEntry> {
  const words = searchWords(search);
  const byId = new Map<string, LogEntry>();
  for (const entry of [...known, ...added]) {
    if (
      (kind === undefined || entry.kind === kind) &&
      (words.length === 0 || hasWords(entry, words))
    ) {
      byId.set(entry.id, entry);
    }
  }
  return [...byId.values()].toSorted(compareEntries);
}

export function countAfter(entries: ReadonlyArray<LogEntry>, id: string | null): number {
  const index = id === null ? -1 : entries.findIndex((entry) => entry.id === id);
  return index === -1 ? 0 : entries.length - index - 1;
}
