import type { LogEntry } from "@mudae-watcher/api-contract";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { logsSocketUrl, parseLogEntries } from "../api.ts";
import { retryDelay } from "../sync/use-syncs.ts";
import { mergeEntries } from "./feed.ts";

export function useLiveLogs(guildId: string): ReadonlyArray<LogEntry> {
  const [arrived, setArrived] = useState<ReadonlyArray<LogEntry>>([]);
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let left = false;

    function connect() {
      socket = new WebSocket(logsSocketUrl(guildId, location.href));
      socket.addEventListener("open", () => {
        failures = 0;
        queryClient.invalidateQueries({ queryKey: ["logs", guildId] }).catch((error: unknown) => {
          console.error("Could not refresh the logs:", error);
        });
      });
      socket.addEventListener("message", (event) => {
        const entries = parseLogEntries(event.data);
        if (entries.length > 0) {
          setArrived((known) => mergeEntries(known, entries));
        }
      });
      socket.addEventListener("close", () => {
        if (!left) {
          retry = setTimeout(connect, retryDelay(failures));
          failures += 1;
        }
      });
    }

    connect();
    return () => {
      left = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [guildId, queryClient]);

  return arrived;
}
