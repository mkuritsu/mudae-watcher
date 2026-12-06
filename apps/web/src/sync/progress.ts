import type { Sync, SyncFailure } from "@mudae-watcher/api-contract";

export type SyncStep = {
  title: string;
  detail: string;
  // Between 0 and 1; null while nothing can be counted yet.
  progress: number | null;
  state: "active" | "done" | "failed";
};

const ACTIVE = new Set<Sync["status"]>(["waiting", "reading", "resolving"]);

export function isActiveSync(sync: Sync): boolean {
  return ACTIVE.has(sync.status);
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

// `count` is how many names there are in all; the sync only lists the first ones.
function listNames(names: ReadonlyArray<string>, count: number, limit = 8) {
  const shown = names.slice(0, limit).join(", ");
  const more = Math.max(count, names.length) - Math.min(names.length, limit);
  return more > 0 ? `${shown} and ${plural(more, "more", "more")}` : shown;
}

function failure(
  reason: SyncFailure,
  names: ReadonlyArray<string>,
  count: number,
  unchanged: string,
) {
  switch (reason) {
    case "not-sent":
      return {
        title: "No $mm arrived",
        detail: `Mudae Watcher stopped waiting for your $mm after five minutes. ${unchanged}`,
      };
    case "expired":
      return {
        title: "The sync timed out",
        detail: `Mudae Watcher didn’t see every page of a $mm in time. ${unchanged}`,
      };
    case "timed-out":
      return {
        title: "Matching took too long",
        detail: `mudae.net couldn’t be searched for every character in time. ${unchanged}`,
      };
    case "not-found":
      return {
        title: count === 1 ? "A character wasn’t found" : "Some characters weren’t found",
        detail: `mudae.net has no character named ${listNames(names, count)}. ${unchanged}`,
      };
    case "lookup-failed":
      return {
        title: "mudae.net couldn’t be searched",
        detail: `Looking up ${listNames(names, count)} kept failing. ${unchanged}`,
      };
    case "error":
      return { title: "The sync failed", detail: `Something went wrong. ${unchanged}` };
  }
}

// `target` names whose collection a list adds to, when it isn't the viewer's.
export function describeSync(sync: Sync, target?: string): SyncStep {
  const whose = target ? `${target}’s` : "your";
  switch (sync.status) {
    case "waiting":
      return {
        title: "Send $mm in Discord",
        detail:
          "Just $mm, in any channel of this server Mudae Watcher can see. It waits five minutes for it.",
        progress: null,
        state: "active",
      };
    case "reading":
      return {
        title: "Turn every page",
        detail: `Page ${sync.pagesRead} of ${sync.pageCount} read. Keep going to the last one.`,
        progress: sync.pagesRead / sync.pageCount,
        state: "active",
      };
    case "resolving":
      return {
        title: sync.kind === "harem" ? "Matching your characters" : `Adding to ${whose} collection`,
        detail:
          sync.pausedUntil === null
            ? `${sync.resolved.toLocaleString("en")} of ${plural(sync.total, "character")} found on mudae.net.`
            : `${sync.resolved.toLocaleString("en")} of ${plural(sync.total, "character")} found. mudae.net asked to slow down, so matching is paused for a few minutes.`,
        progress: sync.total === 0 ? 1 : sync.resolved / sync.total,
        state: "active",
      };
    case "done":
      return sync.kind === "harem"
        ? {
            title: "Collection synced",
            detail: `${plural(sync.total, "character")}: ${sync.added} new, ${sync.removed} gone.`,
            progress: 1,
            state: "done",
          }
        : {
            title: `Added to ${whose} collection`,
            detail: `${plural(sync.added, "new character")}, ${sync.total} in all.`,
            progress: 1,
            state: "done",
          };
    case "failed":
      return {
        ...failure(
          sync.reason,
          sync.names,
          sync.nameCount,
          sync.kind === "harem" ? "Your collection didn’t change." : "Nothing was added.",
        ),
        progress: null,
        state: "failed",
      };
  }
}
