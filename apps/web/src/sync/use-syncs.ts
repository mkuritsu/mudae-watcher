import type { Sync } from "@mudae-watcher/api-contract";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { parseSyncEvent, syncSocketUrl } from "../api.ts";
import { collectionQuery } from "../queries.ts";

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

export function retryDelay(failures: number) {
  return Math.min(MIN_RETRY_MS * 2 ** failures, MAX_RETRY_MS);
}

// The viewer's syncs in this server, streamed by the worker as they progress; null until the
// first update. A finished sync refreshes the collection once.
export function useSyncs(guildId: string): Array<Sync> | null {
  const [syncs, setSyncs] = useState<Array<Sync> | null>(null);
  const queryClient = useQueryClient();
  const finished = useRef(new Set<string>());

  useEffect(() => {
    let socket: WebSocket | null = null;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    function connect() {
      const current = new WebSocket(syncSocketUrl(guildId, location.href));
      socket = current;
      current.addEventListener("message", (event) => {
        const update = parseSyncEvent(event.data);
        if (update) {
          failures = 0;
          setSyncs(update.syncs);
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
      socket?.close();
      setSyncs(null);
    };
  }, [guildId]);

  useEffect(() => {
    const done = syncs?.filter((sync) => sync.status === "done" && !finished.current.has(sync.id));
    if (!done?.length) {
      return;
    }
    for (const sync of done) {
      finished.current.add(sync.id);
    }
    queryClient.invalidateQueries(collectionQuery(guildId)).catch((error: unknown) => {
      console.error("Could not refresh the collection:", error);
    });
  }, [guildId, queryClient, syncs]);

  return syncs;
}
