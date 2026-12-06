import type { ListeningSync } from "@mudae-watcher/service-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { SyncLink, reconnectDelay, syncSocketUrl } from "../src/sync-link.ts";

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
let link: SyncLink;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  FakeSocket.instances.length = 0;
  received = [];
  link = new SyncLink({
    baseUrl: "https://worker.test",
    token: "secret",
    onListening: (syncs) => {
      received.push(syncs);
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
    expect(syncSocketUrl("https://worker.test").href).toBe("wss://worker.test/bot/syncs/socket");
    expect(syncSocketUrl("http://localhost:8787").href).toBe(
      "ws://localhost:8787/bot/syncs/socket",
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
    expect(socket().url).toBe("wss://worker.test/bot/syncs/socket");
    expect(socket().init).toEqual({ headers: { authorization: "Bearer secret" } });
  });

  it("passes on the syncs to listen for", () => {
    socket().open();
    socket().receive(JSON.stringify({ type: "listening", syncs: [sync] }));

    expect(received).toEqual([[sync]]);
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
});
