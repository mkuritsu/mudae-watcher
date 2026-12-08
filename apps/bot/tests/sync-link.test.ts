import type { BotAnswer, BotRequest, ListeningSync } from "@mudae-watcher/service-contract";
import { BotReply } from "@mudae-watcher/service-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { MAX_RECONNECTS, SyncLink, reconnectDelay, syncSocketUrl } from "../src/sync-link.ts";

class FakeSocket extends EventTarget {
  static readonly instances: Array<FakeSocket> = [];
  readonly url: string;
  readonly init: unknown;
  readonly sent: Array<string> = [];
  closed = false;

  constructor(url: string | URL, init?: unknown) {
    super();
    this.url = String(url);
    this.init = init;
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      this.dispatchEvent(new Event("close"));
    }
  }

  open() {
    this.dispatchEvent(new Event("open"));
  }

  receive(data: string) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const sync: ListeningSync = { syncId: "sync-1", guildId: "1", userId: "2", requesterId: "2" };

let received: Array<Array<ListeningSync>>;
let requests: Array<BotRequest>;
let answerWith: (request: BotRequest) => Promise<BotAnswer>;
let gaveUp: number;
let link: SyncLink;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  FakeSocket.instances.length = 0;
  received = [];
  requests = [];
  answerWith = () => Promise.resolve({ kind: "member", member: null });
  gaveUp = 0;
  link = new SyncLink({
    baseUrl: "https://worker.test",
    token: "secret",
    onListening: (syncs) => {
      received.push(syncs);
    },
    onRequest: (request) => {
      requests.push(request);
      return answerWith(request);
    },
    onGiveUp: () => {
      gaveUp += 1;
    },
    createSocket: (url, init) => new FakeSocket(url, init),
  });
  link.start();
});

afterEach(() => {
  link.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function socket(index = 0) {
  const found = FakeSocket.instances[index];
  if (!found) {
    throw new Error(`no socket ${index}`);
  }
  return found;
}

describe("syncSocketUrl", () => {
  it("uses wss for an https worker and ws otherwise", () => {
    expect(syncSocketUrl("https://worker.test").href).toBe(
      "wss://worker.test/api/bot/syncs/socket",
    );
    expect(syncSocketUrl("http://localhost:8787").href).toBe(
      "ws://localhost:8787/api/bot/syncs/socket",
    );
  });
});

describe("reconnectDelay", () => {
  it("doubles up to a minute", () => {
    expect([0, 1, 2, 10].map(reconnectDelay)).toEqual([1000, 2000, 4000, 60_000]);
  });
});

describe("SyncLink", () => {
  it("connects with the bearer token", () => {
    expect(socket().url).toBe("wss://worker.test/api/bot/syncs/socket");
    expect(socket().init).toEqual({ headers: { authorization: "Bearer secret" } });
  });

  it("passes on the syncs to listen for", () => {
    socket().open();
    socket().receive(JSON.stringify({ type: "listening", syncs: [sync] }));

    expect(received).toEqual([[sync]]);
  });

  it("answers the worker's questions", async () => {
    socket().open();
    const request: BotRequest = { kind: "get-member", guildId: "1", userId: "2" };

    socket().receive(JSON.stringify({ type: "request", id: "q1", request }));

    expect(requests).toEqual([request]);
    await vi.waitFor(() => {
      expect(socket().sent.map((data) => BotReply.parse(JSON.parse(data)))).toEqual([
        { type: "reply", id: "q1", answer: { kind: "member", member: null } },
      ]);
    });
  });

  it("tells the worker when it could not answer", async () => {
    socket().open();
    answerWith = () => Promise.reject(new Error("Discord is down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    socket().receive(
      JSON.stringify({
        type: "request",
        id: "q1",
        request: { kind: "list-members", guildId: "1" },
      }),
    );

    await vi.waitFor(() => {
      expect(socket().sent.map((data) => BotReply.parse(JSON.parse(data)))).toEqual([
        { type: "reply", id: "q1", answer: { kind: "failed" } },
      ]);
    });
  });

  it("ignores messages it cannot read", () => {
    socket().receive("not json");
    socket().receive(JSON.stringify({ type: "something else" }));

    expect(received).toEqual([]);
  });

  it("stops listening and reconnects when the connection drops", () => {
    socket().open();
    socket().close();

    expect(received).toEqual([[]]);
    vi.advanceTimersByTime(reconnectDelay(0));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("closes a connection that stops answering pings", () => {
    socket().open();

    vi.advanceTimersByTime(30_000);
    expect(socket().sent).toEqual(["ping"]);
    vi.advanceTimersByTime(10_000);

    expect(socket().closed).toBe(true);
  });

  it("keeps a connection that answers pings", () => {
    socket().open();

    vi.advanceTimersByTime(30_000);
    socket().receive("pong");
    vi.advanceTimersByTime(10_000);

    expect(socket().closed).toBe(false);
  });

  it("closes a connection that does not open in time", () => {
    vi.advanceTimersByTime(15_000);

    expect(socket().closed).toBe(true);
  });

  it("gives up after every reconnect failed", () => {
    for (let failures = 0; failures < MAX_RECONNECTS; failures += 1) {
      socket(failures).close();
      vi.advanceTimersByTime(reconnectDelay(failures));
    }
    expect(gaveUp).toBe(0);

    socket(MAX_RECONNECTS).close();
    vi.advanceTimersByTime(60_000);

    expect(gaveUp).toBe(1);
    expect(FakeSocket.instances).toHaveLength(MAX_RECONNECTS + 1);
  });

  it("starts counting failures again once a connection opens", () => {
    for (let failures = 0; failures < MAX_RECONNECTS; failures += 1) {
      socket(failures).close();
      vi.advanceTimersByTime(reconnectDelay(failures));
    }
    socket(MAX_RECONNECTS).open();
    socket(MAX_RECONNECTS).close();
    vi.advanceTimersByTime(reconnectDelay(0));

    expect(gaveUp).toBe(0);
    expect(FakeSocket.instances).toHaveLength(MAX_RECONNECTS + 2);
  });
});
