import type { CollectionCharacter, Sync } from "@mudae-watcher/api-contract";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { parseSyncEvent, syncSocketUrl } from "../api.ts";
import { collectionQuery, membersQuery } from "../queries.ts";
import { addToCollection } from "./progress.ts";

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
// Characters a sync saves arrive in quick batches; the collection takes them in at this pace, so
// re-sorting and sliding the cards stays smooth however large it is.
const ARRIVAL_INTERVAL_MS = 300;
// The last characters a sync added, for its dialog.
const RECENT = 6;

export function retryDelay(failures: number) {
  return Math.min(MIN_RETRY_MS * 2 ** failures, MAX_RETRY_MS);
}

export type SyncFeed = {
  // The viewer's syncs of the collection; null until the first update.
  syncs: Array<Sync> | null;
  // The characters each sync added last, newest last.
  recent: ReadonlyMap<string, ReadonlyArray<CollectionCharacter>>;
};

// The viewer's syncs of a member's collection, streamed by the worker as they progress (no one sees
// anyone else's). The characters any sync of it saves go straight into the collection; once one of
// the viewer's is done, the collection is fetched again for what it took away.
export function useSyncs(guildId: string, userId: string): SyncFeed {
  const [syncs, setSyncs] = useState<Array<Sync> | null>(null);
  const [recent, setRecent] = useState<ReadonlyMap<string, ReadonlyArray<CollectionCharacter>>>(
    new Map(),
  );
  const queryClient = useQueryClient();
  const finished = useRef(new Set<string>());

  useEffect(() => {
    let socket: WebSocket | null = null;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let flush: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let lastFlush = Number.NEGATIVE_INFINITY;
    const pending: Array<{ syncId: string; characters: Array<CollectionCharacter> }> = [];

    function addArrivals() {
      flush = undefined;
      lastFlush = performance.now();
      const batches = pending.splice(0);
      const characters = batches.flatMap((batch) => batch.characters);
      queryClient.setQueryData(
        collectionQuery(guildId, userId).queryKey,
        (collection) => collection && addToCollection(collection, characters),
      );
      setRecent((previous) => {
        const next = new Map(previous);
        for (const { syncId, characters: added } of batches) {
          next.set(syncId, [...(next.get(syncId) ?? []), ...added].slice(-RECENT));
        }
        return next;
      });
    }

    function connect() {
      const current = new WebSocket(syncSocketUrl(guildId, userId, location.href));
      socket = current;
      current.addEventListener("message", (event) => {
        const update = parseSyncEvent(event.data);
        if (update?.type === "syncs") {
          failures = 0;
          setSyncs(update.syncs);
        } else if (update?.type === "characters") {
          pending.push(update);
          flush ??= setTimeout(
            addArrivals,
            Math.max(0, lastFlush + ARRIVAL_INTERVAL_MS - performance.now()),
          );
        }
      });
      current.addEventListener("close", () => {
        if (!closed) {
          retry = setTimeout(connect, retryDelay(failures));
          failures += 1;
        }
      });
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      clearTimeout(flush);
      socket?.close();
      setSyncs(null);
      setRecent(new Map());
    };
  }, [guildId, userId, queryClient]);

  useEffect(() => {
    const done = syncs?.filter((sync) => sync.status === "done" && !finished.current.has(sync.id));
    if (!done?.length) {
      return;
    }
    for (const sync of done) {
      finished.current.add(sync.id);
    }
    Promise.all([
      queryClient.invalidateQueries(collectionQuery(guildId, userId)),
      queryClient.invalidateQueries(membersQuery(guildId)),
      queryClient.invalidateQueries({ queryKey: ["catalog", guildId] }),
    ]).catch((error: unknown) => {
      console.error("Could not refresh the collection:", error);
    });
  }, [guildId, userId, queryClient, syncs]);

  return { syncs, recent };
}
