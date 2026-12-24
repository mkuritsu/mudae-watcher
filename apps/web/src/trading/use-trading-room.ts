import type {
  ChatMessage,
  RoomCommand,
  RoomProblem,
  TradingRoom,
} from "@mudae-watcher/api-contract";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { getTrade, getTradingRoom, isNotFound, parseRoomEvent, roomSocketUrl } from "../api.ts";
import { retryDelay } from "../sync/use-syncs.ts";
import { mergeMessages } from "./chat.ts";

export type RoomFeed = {
  room: TradingRoom;
  messages: ReadonlyArray<ChatMessage>;
  connected: boolean;
  tradeAt: number | null;
  closed: "expired" | "cancelled" | "gone" | null;
  tradeId: string | null;
  problem: { id: number; problem: RoomProblem } | null;
  send: (command: RoomCommand) => void;
};

export function useTradingRoom(guildId: string, initial: TradingRoom): RoomFeed {
  const roomId = initial.id;
  const [room, setRoom] = useState(initial);
  const [messages, setMessages] = useState<ReadonlyArray<ChatMessage>>([]);
  const [connected, setConnected] = useState(false);
  const [tradeAt, setTradeAt] = useState<number | null>(null);
  const [closed, setClosed] = useState<RoomFeed["closed"]>(null);
  const [tradeId, setTradeId] = useState<string | null>(null);
  const [problem, setProblem] = useState<RoomFeed["problem"]>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const leaving = new AbortController();
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let over = false;

    function refresh(queryKey: ReadonlyArray<string>) {
      queryClient.invalidateQueries({ queryKey }).catch((error: unknown) => {
        console.error("Could not refresh after a change in the room:", error);
      });
    }

    function connect() {
      const socket = new WebSocket(roomSocketUrl(guildId, roomId, location.href));
      socketRef.current = socket;
      socket.addEventListener("message", (event) => {
        const update = parseRoomEvent(event.data);
        switch (update?.type) {
          case undefined:
            return;
          case "room":
            failures = 0;
            setConnected(true);
            setRoom(update.room);
            setTradeAt(update.room.tradeInMs === null ? null : Date.now() + update.room.tradeInMs);
            return;
          case "messages":
            setMessages((known) => mergeMessages(known, update.messages));
            return;
          case "problem":
            setProblem((current) => ({ id: (current?.id ?? 0) + 1, problem: update.problem }));
            if (update.problem === "not-yours" || update.problem === "characters-gone") {
              refresh(["collection", guildId]);
            }
            return;
          case "agreed":
            over = true;
            setTradeId(update.tradeId);
            refresh(["trades", guildId]);
            return;
          case "cancelled":
            over = true;
            setClosed("cancelled");
            refresh(["trades", guildId]);
            return;
          case "closed":
            over = true;
            setClosed("expired");
        }
      });
      socket.addEventListener("close", () => {
        setConnected(false);
        if (!leaving.signal.aborted && !over) {
          retryLater();
        }
      });
    }

    function retryLater() {
      retry = setTimeout(reconnect, retryDelay(failures));
      failures += 1;
    }

    function findTrade() {
      getTrade(guildId, roomId, leaving.signal).then(
        (trade) => {
          setTradeId(trade.id);
        },
        (error: unknown) => {
          if (leaving.signal.aborted) {
            return;
          }
          if (isNotFound(error)) {
            setClosed("gone");
          } else {
            retryLater();
          }
        },
      );
    }

    function reconnect() {
      getTradingRoom(guildId, roomId, leaving.signal).then(connect, (error: unknown) => {
        if (leaving.signal.aborted) {
          return;
        }
        if (isNotFound(error)) {
          findTrade();
        } else {
          retryLater();
        }
      });
    }

    connect();
    return () => {
      leaving.abort();
      clearTimeout(retry);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [guildId, roomId, queryClient]);

  const send = useCallback((command: RoomCommand) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(command));
    }
  }, []);

  return { room, messages, connected, tradeAt, closed, tradeId, problem, send };
}
