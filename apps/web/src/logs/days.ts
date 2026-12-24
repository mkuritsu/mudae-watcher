import type { LogEntry } from "@mudae-watcher/api-contract";

export type LogDay = { key: string; title: string; entries: Array<LogEntry> };

const dayFormat = new Intl.DateTimeFormat("en", { dateStyle: "full" });

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function dayTitle(date: Date, now: Date): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  switch (dayKey(date)) {
    case dayKey(now):
      return "Today";
    case dayKey(yesterday):
      return "Yesterday";
    default:
      return dayFormat.format(date);
  }
}

export function groupByDay(entries: ReadonlyArray<LogEntry>, now: Date): Array<LogDay> {
  const days = new Map<string, LogDay>();
  for (const entry of entries) {
    const date = new Date(entry.at);
    const key = dayKey(date);
    const day = days.get(key) ?? { key, title: dayTitle(date, now), entries: [] };
    day.entries.push(entry);
    days.set(key, day);
  }
  return [...days.values()];
}
