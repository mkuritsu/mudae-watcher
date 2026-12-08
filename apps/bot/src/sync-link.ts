import type {
  BotAnswer,
  BotReply,
  BotRequest,
  ListeningSync,
  WorkerMessage as WorkerMessageType,
} from "@mudae-watcher/service-contract";
import { WorkerMessage } from "@mudae-watcher/service-contract";

import type { RetryPolicy } from "./retry.ts";
import { backoffDelay } from "./retry.ts";

const PING_INTERVAL_MS = 30_000;
const PONG_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 15_000;
// About five minutes of reconnecting before giving up.
const RECONNECT: RetryPolicy = { attempts: 10, minDelayMs: 1000, maxDelayMs: 60_000 };

export type LinkSocket = Pick<WebSocket, "addEventListener" | "send" | "close">;

export type SyncLinkOptions = {
  baseUrl: string;
  token: string;
  onListening: (syncs: Array<ListeningSync>) => void;
  // Answers the worker's questions about the guilds, from Discord.
  onRequest: (request: BotRequest) => Promise<BotAnswer>;
  // Called once every reconnect failed; the link stays stopped.
  onGiveUp: () => void;
  createSocket?: ((url: URL, init: WebSocketInit) => LinkSocket) | undefined;
};

function createWebSocket(url: URL, init: WebSocketInit): LinkSocket {
  return new WebSocket(url, init);
}

export function syncSocketUrl(baseUrl: string): URL {
  const url = new URL("/api/bot/syncs/socket", baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url;
}

function parseMessage(data: unknown): WorkerMessageType | null {
  try {
    return typeof data === "string"
      ? (WorkerMessage.safeParse(JSON.parse(data)).data ?? null)
      : null;
  } catch {
    return null;
  }
}

export function reconnectDelay(failures: number): number {
  return backoffDelay(failures, RECONNECT);
}

export const MAX_RECONNECTS = RECONNECT.attempts;

// Keeps a WebSocket open to the worker, which tells the bot whose `$mmkm` to read and asks it about
// the guilds' members, which only the bot can see. It reconnects with a growing delay, pings to
// notice a connection that died silently, and gives up after MAX_RECONNECTS attempts in a row
// that never opened.
export class SyncLink {
  private readonly options: SyncLinkOptions;
  private socket: LinkSocket | null = null;
  private failures = 0;
  private stopped = false;
  private reconnectTimer: NodeJS.Timeout | undefined;
  private connectTimer: NodeJS.Timeout | undefined;
  private pingTimer: NodeJS.Timeout | undefined;
  private pongTimer: NodeJS.Timeout | undefined;

  constructor(options: SyncLinkOptions) {
    this.options = options;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.connectTimer);
    this.stopPinging();
    this.socket?.close();
    this.socket = null;
  }

  private connect() {
    const { baseUrl, token, createSocket = createWebSocket } = this.options;
    const socket = createSocket(syncSocketUrl(baseUrl), {
      headers: { authorization: `Bearer ${token}` },
    });
    this.socket = socket;
    this.connectTimer = setTimeout(() => {
      socket.close();
    }, CONNECT_TIMEOUT_MS);
    socket.addEventListener("open", () => {
      clearTimeout(this.connectTimer);
      this.failures = 0;
      console.info("[sync] connected to the worker");
      this.startPinging(socket);
    });
    socket.addEventListener("message", (event) => {
      this.receive(socket, event.data);
    });
    socket.addEventListener("close", () => {
      if (this.socket === socket) {
        this.reconnect();
      }
    });
    socket.addEventListener("error", () => {
      socket.close();
    });
  }

  private receive(socket: LinkSocket, data: unknown) {
    clearTimeout(this.pongTimer);
    if (data === "pong") {
      return;
    }
    const message = parseMessage(data);
    if (!message) {
      console.warn("[sync] unexpected message from the worker", { data });
      return;
    }
    switch (message.type) {
      case "listening":
        this.options.onListening(message.syncs);
        return;
      case "request":
        this.answer(socket, message.id, message.request).catch((error: unknown) => {
          console.error("[link] could not answer the worker", { id: message.id, error });
        });
    }
  }

  private async answer(socket: LinkSocket, id: string, request: BotRequest) {
    let answer: BotAnswer;
    try {
      answer = await this.options.onRequest(request);
    } catch (error: unknown) {
      console.error("[link] failed to answer the worker", { request, error });
      answer = { kind: "failed" };
    }
    if (this.socket === socket) {
      socket.send(JSON.stringify({ type: "reply", id, answer } satisfies BotReply));
    }
  }

  private reconnect() {
    clearTimeout(this.connectTimer);
    this.stopPinging();
    this.socket = null;
    // Without the worker, nobody can be listened for.
    this.options.onListening([]);
    if (this.stopped) {
      return;
    }
    if (this.failures >= MAX_RECONNECTS) {
      this.stopped = true;
      console.error(`[sync] could not reconnect to the worker after ${MAX_RECONNECTS} attempts`);
      this.options.onGiveUp();
      return;
    }
    const delay = reconnectDelay(this.failures);
    this.failures += 1;
    console.warn(`[sync] disconnected from the worker, reconnecting in ${delay}ms`);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private startPinging(socket: LinkSocket) {
    this.pingTimer = setInterval(() => {
      socket.send("ping");
      this.pongTimer = setTimeout(() => {
        socket.close();
      }, PONG_TIMEOUT_MS);
    }, PING_INTERVAL_MS);
  }

  private stopPinging() {
    clearInterval(this.pingTimer);
    clearTimeout(this.pongTimer);
  }
}
