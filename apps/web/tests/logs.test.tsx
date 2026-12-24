import type { LogCharacter, LogEntry, LogEvent, ServerMember } from "@mudae-watcher/api-contract";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LATEST_VERSION } from "../src/changelog/read-version.ts";
import { createAppRouter } from "../src/router.tsx";

const avatarUrl = "https://cdn.discordapp.com/embed/avatars/0.png";
const nelly: ServerMember = { id: "801", username: "nelly", displayName: "Nelly", avatarUrl };
const bob: ServerMember = { id: "802", username: "bob", displayName: "Bob", avatarUrl };
const base = "/api/guilds/1001/logs";

function character(id: string, kakera: number | null = null): LogCharacter {
  return { id, name: `Character ${id}`, series: "Some Series", imageUrl: null, kakera };
}

function logged(id: string, entry: Partial<LogEntry>): LogEntry {
  return {
    id,
    kind: "roll",
    at: "2026-12-05T12:00:00.000Z",
    user: nelly,
    target: null,
    characters: [character(id)],
    received: [],
    ...entry,
  };
}

class FakeSocket extends EventTarget {
  static readonly instances: Array<FakeSocket> = [];
  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeSocket.instances.push(this);
  }

  close() {
    this.dispatchEvent(new Event("close"));
  }

  receive(...entries: Array<LogEntry>) {
    const data = JSON.stringify({ type: "entries", entries } satisfies LogEvent);
    act(() => {
      this.dispatchEvent(new MessageEvent("message", { data }));
    });
  }
}

let responses: Map<string, () => Response>;

function respond(path: string, entries: Array<LogEntry>, next: number | null = null) {
  responses.set(path, () => Response.json({ entries, next }));
}

function rows() {
  return [...document.querySelectorAll(".log-line__text")].map((line) => line.textContent);
}

async function openLogs() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const history = createMemoryHistory({ initialEntries: ["/servers/1001/logs"] });
  render(<RouterProvider router={createAppRouter(queryClient, history)} />);
  await screen.findByRole("heading", { name: "Logs" });
  return FakeSocket.instances.at(-1);
}

beforeEach(() => {
  localStorage.setItem("mudae-watcher:changelog", String(LATEST_VERSION));
  FakeSocket.instances.length = 0;
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  const guild = { id: "1001", name: "Harem Enjoyers", iconUrl: null, registered: true };
  responses = new Map([
    ["/api/me", () => Response.json({ user: nelly })],
    ["/api/guilds", () => Response.json({ guilds: [{ ...guild, canManage: false }] })],
  ]);
  vi.stubGlobal("fetch", (path: string) =>
    Promise.resolve(
      responses.get(path)?.() ?? Response.json({ error: "Not found" }, { status: 404 }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("logs tab", () => {
  it("writes each event on a line, the most recent last", async () => {
    respond(base, [
      logged("8", { characters: [{ ...character("8"), name: null, series: null }] }),
      logged("6", { kind: "trade", target: bob, received: [character("7")] }),
      logged("4", {
        kind: "gift",
        target: bob,
        characters: ["1", "2", "3", "4", "5"].map((id) => character(id)),
      }),
      logged("3", { kind: "divorce" }),
      logged("2", { kind: "claim", user: null }),
      logged("1", { characters: [character("1", 1234)] }),
    ]);
    await openLogs();

    expect(rows()).toEqual([
      "Nelly rolled Character 1 1,234 kakera",
      "Someone claimed Character 2",
      "Nelly divorced Character 3",
      "Nelly gave Character 1, Character 2, Character 3 and 2 more to Bob",
      "Nelly traded Character 6 to Bob for Character 7",
      "Nelly rolled a character missing from the catalog",
    ]);
  });

  it("opens a line to show its details", async () => {
    const characters = ["1", "2", "3", "4", "5"].map((id) => character(id));
    respond(base, [logged("1", { kind: "gift", target: bob, characters })]);
    await openLogs();
    const line = screen.getByRole("button", { name: /Nelly gave/ });
    expect(line.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(line);

    expect(line.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelectorAll(".log-details__character")).toHaveLength(5);
    fireEvent.click(line);
    expect(document.querySelector(".log-details")).toBeNull();
  });

  it("adds events as they arrive, only of the kind shown", async () => {
    respond(base, [logged("1", {})]);
    respond(`${base}?kind=claim`, []);
    const socket = await openLogs();
    expect(new URL(socket?.url ?? "").pathname).toBe("/api/guilds/1001/logs/socket");

    socket?.receive(logged("2", { at: "2026-12-05T12:00:01.000Z" }));
    expect(rows()).toEqual(["Nelly rolled Character 1", "Nelly rolled Character 2"]);

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("radio", { name: "Claims" }));
    await screen.findByText(/Nothing here yet/);
    socket?.receive(
      logged("3", { at: "2026-12-05T12:00:02.000Z" }),
      logged("4", { at: "2026-12-05T12:00:03.000Z", kind: "claim" }),
    );
    expect(rows()).toEqual(["Nelly claimed Character 4"]);
  });

  it("searches the events, the ones arriving too", async () => {
    respond(base, [logged("1", {})]);
    respond(`${base}?search=bob`, [logged("5", { user: bob, at: "2026-12-04T12:00:00.000Z" })]);
    respond(`${base}?search=miku`, []);
    const socket = await openLogs();
    const field = screen.getByRole("searchbox");

    fireEvent.change(field, { target: { value: "bob " } });
    await waitFor(() => {
      expect(rows()).toEqual(["Bob rolled Character 5"]);
    });
    socket?.receive(
      logged("6", { at: "2026-12-05T12:00:01.000Z" }),
      logged("7", { at: "2026-12-05T12:00:02.000Z", user: bob }),
    );
    expect(rows()).toEqual(["Bob rolled Character 5", "Bob rolled Character 7"]);

    fireEvent.change(field, { target: { value: "miku" } });
    expect(await screen.findByText("No events match “miku”.")).toBeTruthy();
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
  });

  it("fetches what it missed once connected", async () => {
    respond(base, [logged("1", {})]);
    const socket = await openLogs();
    respond(base, [logged("2", { at: "2026-12-05T12:00:01.000Z" }), logged("1", {})]);

    act(() => {
      socket?.dispatchEvent(new Event("open"));
    });

    await waitFor(() => {
      expect(rows()).toEqual(["Nelly rolled Character 1", "Nelly rolled Character 2"]);
    });
  });

  it("loads older events above when near the top", async () => {
    respond(base, [logged("2", {})], 500);
    respond(`${base}?before=500`, [logged("1", { at: "2026-12-04T12:00:00.000Z" })]);
    await openLogs();

    await waitFor(() => {
      expect(rows()).toEqual(["Nelly rolled Character 1", "Nelly rolled Character 2"]);
    });
  });

  it("offers to try again when older events cannot be loaded", async () => {
    respond(base, [logged("2", {})], 500);
    await openLogs();
    const retry = await screen.findByRole("button", { name: /Try again/ });
    respond(`${base}?before=500`, [logged("1", { at: "2026-12-04T12:00:00.000Z" })]);

    fireEvent.click(retry);

    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
  });
});
