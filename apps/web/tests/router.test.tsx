import type {
  CatalogCharacter,
  CollectionCharacter,
  Guild,
  Member,
  ServerMember,
  Sync,
  SyncEvent,
  User,
} from "@mudae-watcher/api-contract";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LATEST_VERSION } from "../src/changelog/read-version.ts";
import { COVERS } from "../src/covers.ts";
import { createAppRouter } from "../src/router.tsx";
import { readSettings } from "../src/settings.ts";

const user: User = {
  id: "80351110224678912",
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

const harem: Guild = {
  id: "100000000000000001",
  name: "Harem Enjoyers",
  iconUrl: null,
  registered: true,
  canManage: false,
};
const kakera: Guild = {
  id: "200000000000000002",
  name: "Kakera Lounge",
  iconUrl: "https://cdn.discordapp.com/icons/200000000000000002/abc.webp?size=256",
  registered: true,
  canManage: false,
};
const books: Guild = {
  id: "300000000000000003",
  name: "Book Club",
  iconUrl: null,
  registered: false,
  canManage: false,
};

const characters: Array<CollectionCharacter> = [
  {
    id: "7097270",
    name: "Some Character",
    uniqueName: "Some Character {SS}",
    series: "Some Series",
    gender: "female",
    claimedAt: "2026-12-05T12:00:00.000Z",
    imageUrl: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png",
    kakera: 345,
    kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
  },
  {
    id: "1234567",
    name: "Another Character",
    uniqueName: "Another Character",
    series: "Another Series",
    gender: "male",
    claimedAt: "2026-12-04T12:00:00.000Z",
    imageUrl: null,
    kakera: null,
    kakeraUpdatedAt: null,
  },
];

const rem: Member = {
  id: "90000000000000009",
  username: "rem",
  displayName: "Rem",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
  characterCount: 1,
};
const remsCharacters: Array<CollectionCharacter> = [
  {
    id: "4444444",
    name: "Rem's Pick",
    uniqueName: "Rem's Pick",
    series: "Re:Zero",
    gender: "female",
    claimedAt: "2026-12-03T12:00:00.000Z",
    imageUrl: null,
    kakera: null,
    kakeraUpdatedAt: null,
  },
];

function collectionPath(guildId: string, userId = user.id) {
  return `/api/guilds/${guildId}/members/${userId}/collection`;
}

function syncsPath(userId = user.id) {
  return `/api/guilds/${harem.id}/members/${userId}/syncs`;
}

const SETTINGS_KEY = "mudae-watcher:settings";
const CHANGELOG_KEY = "mudae-watcher:changelog";
const LAST_SERVER_KEY = "mudae-watcher:last-server";

function rememberViews() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ saveViews: true }));
}

function viewKey(userId = user.id) {
  return `mudae-watcher:collection-view:${harem.id}:${userId}`;
}

type Handler = () => Response;

let routes: Map<string, Handler>;
let requests: Array<string>;
let bodies: Map<string, unknown>;

// Stands in for the sync socket: tests push the worker's updates with `receive`.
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

  receive(syncs: Array<Sync>) {
    this.send({ type: "syncs", syncs });
  }

  send(event: SyncEvent) {
    act(() => {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) }));
    });
  }
}

async function syncSocket() {
  return vi.waitFor(() => {
    const socket = FakeSocket.instances.at(-1);
    if (!socket) {
      throw new Error("no sync socket yet");
    }
    return socket;
  });
}

const sync = {
  id: "sync-1",
  userId: user.id,
  requesterId: user.id,
  startedAt: "2026-12-06T12:00:00.000Z",
} as const;
const expiresAt = "2026-12-06T12:05:00.000Z";
const waiting: Sync = { ...sync, status: "waiting", expiresAt };
const imageUrl = "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png";

beforeEach(() => {
  localStorage.setItem(CHANGELOG_KEY, String(LATEST_VERSION));
  requests = [];
  bodies = new Map();
  FakeSocket.instances.length = 0;
  vi.stubGlobal("WebSocket", FakeSocket);
  routes = new Map([
    ["GET /api/me", () => Response.json({ user })],
    ["GET /api/guilds", () => Response.json({ guilds: [harem, kakera, books] })],
    [`GET /api/guilds/${harem.id}/members`, () => Response.json({ members: [rem] })],
    [`GET /api/guilds/${kakera.id}/members`, () => Response.json({ members: [] })],
    [`GET ${collectionPath(harem.id)}`, () => Response.json({ characters })],
    [
      `GET ${collectionPath(harem.id, rem.id)}`,
      () => Response.json({ characters: remsCharacters }),
    ],
    [`GET ${collectionPath(kakera.id)}`, () => Response.json({ characters: [] })],
    [
      "POST /api/auth/logout",
      () => {
        loggedOut();
        return new Response(null, { status: 204 });
      },
    ],
  ]);
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    requests.push(key);
    if (typeof init?.body === "string") {
      bodies.set(key, JSON.parse(init.body));
    }
    const handler = routes.get(key);
    return Promise.resolve(
      handler ? handler() : Response.json({ error: "Not found" }, { status: 404 }),
    );
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function loggedOut() {
  routes.set("GET /api/me", () => Response.json({ error: "Not logged in" }, { status: 401 }));
}

function withPriceyCharacter() {
  const pricey: CollectionCharacter = {
    id: "7654321",
    name: "Pricey Character",
    uniqueName: "Pricey Character",
    series: "Another Series",
    gender: "female",
    claimedAt: "2026-12-02T12:00:00.000Z",
    imageUrl: null,
    kakera: 900,
    kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
  };
  routes.set(`GET ${collectionPath(harem.id)}`, () =>
    Response.json({ characters: [...characters, pricey] }),
  );
}

async function openFilters(section: "Series" | "Kakera" | "Gender") {
  fireEvent.click(await screen.findByRole("button", { name: /^Filters/ }));
  const panel = screen.getByRole("dialog", { name: "Filters" });
  return within(panel).getByRole("region", { name: section });
}

function cardNames(title = "Your collection") {
  const collection = screen.queryByRole("region", { name: title });
  if (!collection) {
    return [];
  }
  return Array.from(
    collection.querySelectorAll(".character-card__name"),
    (name) => name.textContent,
  );
}

async function findServer(name: string) {
  return screen.findByRole("button", { name: `${name}, switch server` });
}

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  return router;
}

const touchAt = (clientX: number, clientY: number) => ({ touches: [{ clientX, clientY }] });

async function openNames() {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  renderApp(`/servers/${harem.id}/collection`);
  const collection = await screen.findByRole("region", { name: "Your collection" });
  const some = within(collection).getByRole("button", { name: "Some Character" });
  const another = within(collection).getByRole("button", { name: "Another Character" });
  vi.useFakeTimers();
  return { writeText, some, another };
}

function hold(name: HTMLElement, ms: number) {
  fireEvent.touchStart(name, touchAt(50, 50));
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("landing page", () => {
  it("offers a Discord login to visitors", async () => {
    loggedOut();
    renderApp("/");

    const login = await screen.findByRole("link", { name: "Continue with Discord" });

    expect(login.getAttribute("href")).toBe("/api/auth/login");
    expect(screen.getByRole("heading", { name: "Mudae Watcher", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["cancelled", "Login was cancelled"],
    ["failed", "couldn’t log you in"],
  ])("explains a %s login", async (reason, message) => {
    loggedOut();
    renderApp(`/?loginError=${reason}`);

    expect((await screen.findByRole("alert")).textContent).toContain(message);
  });

  it("sends logged-in users to their dashboard", async () => {
    const router = renderApp("/");

    await screen.findByRole("heading", { name: "Your servers" });
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("opens the server seen last, with its saved view", async () => {
    rememberViews();
    renderApp(`/servers/${kakera.id}/collection`);
    await findServer("Kakera Lounge");
    localStorage.setItem(
      `mudae-watcher:collection-view:${kakera.id}:${user.id}`,
      JSON.stringify({ sort: "claimed" }),
    );
    cleanup();

    const router = renderApp("/");

    await findServer("Kakera Lounge");
    expect(router.state.location.pathname).toBe(`/servers/${kakera.id}/collection`);
    expect(router.state.location.search).toEqual({});
  });

  it("forgets a last server that is no longer watched", async () => {
    localStorage.setItem(LAST_SERVER_KEY, books.id);
    const router = renderApp("/");

    await screen.findByRole("heading", { name: "Your servers" });
    expect(router.state.location.pathname).toBe("/dashboard");
    expect(localStorage.getItem(LAST_SERVER_KEY)).toBeNull();
  });

  it("opens the dashboard while the last server is not remembered", async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ rememberServer: false }));
    renderApp(`/servers/${harem.id}/collection`);
    await findServer("Harem Enjoyers");
    expect(localStorage.getItem(LAST_SERVER_KEY)).toBeNull();
    cleanup();

    localStorage.setItem(LAST_SERVER_KEY, harem.id);
    const router = renderApp("/");

    await screen.findByRole("heading", { name: "Your servers" });
    expect(router.state.location.pathname).toBe("/dashboard");
  });
});

async function openSettings() {
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  return within(await screen.findByRole("dialog", { name: "Settings" }));
}

describe("changelog", () => {
  const unreadButton = { name: "Changelog (something new)" };

  it("opens by itself when something was added, once", async () => {
    localStorage.setItem(CHANGELOG_KEY, String(LATEST_VERSION - 1));
    renderApp("/dashboard");

    const dialog = within(await screen.findByRole("dialog", { name: "What’s new" }));
    expect(dialog.getAllByText("New")).toHaveLength(1);
    expect(screen.getByRole("button", unreadButton)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));

    await screen.findByRole("button", { name: "Changelog" });
    expect(localStorage.getItem(CHANGELOG_KEY)).toBe(String(LATEST_VERSION));
    cleanup();

    renderApp("/dashboard");
    await screen.findByRole("button", { name: "Changelog" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("labels every unread entry as new", async () => {
    localStorage.setItem(CHANGELOG_KEY, String(LATEST_VERSION - 3));
    renderApp("/dashboard");

    const dialog = within(await screen.findByRole("dialog", { name: "What’s new" }));
    expect(dialog.getAllByText("New")).toHaveLength(3);
  });

  it("only marks the button while it may not open by itself", async () => {
    localStorage.setItem(CHANGELOG_KEY, String(LATEST_VERSION - 1));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ changelogPopup: false }));
    renderApp("/dashboard");

    const button = await screen.findByRole("button", unreadButton);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(button);

    const dialog = within(await screen.findByRole("dialog", { name: "What’s new" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    await screen.findByRole("button", { name: "Changelog" });
  });

  it("has nothing new for a first visit, even after it saved something", async () => {
    localStorage.clear();
    renderApp(`/servers/${harem.id}/collection`);

    await screen.findByRole("button", { name: "Changelog" });
    await vi.waitFor(() => {
      expect(localStorage.getItem(LAST_SERVER_KEY)).toBe(harem.id);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(CHANGELOG_KEY)).toBe(String(LATEST_VERSION));
  });
});

describe("settings", () => {
  it("opens from the account menu, remembering only the last server by default", async () => {
    renderApp("/dashboard");

    const dialog = await openSettings();

    expect(screen.queryByRole("menu")).toBeNull();
    expect(dialog.getByText("Medium")).toBeTruthy();
    const remember = ["Remember sort and filters", "Open the last server"].map((name) =>
      dialog.getByRole<HTMLInputElement>("switch", { name: new RegExp(name) }),
    );
    expect(remember.map((setting) => setting.checked)).toEqual([false, true]);

    fireEvent.click(dialog.getByRole("button", { name: "Close" }));

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Settings" }));
  });

  it("follows the system's theme until another one is picked", async () => {
    renderApp("/dashboard");
    const dialog = await openSettings();
    const checked = () =>
      dialog
        .getAllByRole<HTMLInputElement>("radio")
        .filter((option) => option.checked)
        .map((option) => option.value);
    expect(checked()).toEqual(["system"]);

    fireEvent.click(dialog.getByRole("radio", { name: "Light" }));

    expect(checked()).toEqual(["light"]);
    expect(readSettings().theme).toBe("light");
  });

  it("closes on a click outside it, but not inside it", async () => {
    renderApp("/dashboard");
    const dialog = await openSettings();
    const element = screen.getByRole("dialog", { name: "Settings" });
    element.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 400, y: 200, width: 440, height: 320 });

    fireEvent.click(element, { clientX: 500, clientY: 300 });
    fireEvent.click(dialog.getByText("Card size"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("dialog", { name: "Settings" })).toBe(element);

    fireEvent.click(element, { clientX: 10, clientY: 10 });

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    });
  });

  it("resizes the collection's cards", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const grid = (await screen.findByRole("region", { name: "Your collection" })).querySelector(
      ".collection-grid",
    );
    expect(grid?.getAttribute("data-card-size")).toBe("1");
    const dialog = await openSettings();

    const slider = dialog.getByRole<HTMLInputElement>("slider", { name: "Card size" });
    expect(slider.getAttribute("aria-valuetext")).toBe("Medium");

    fireEvent.change(slider, { target: { value: "2" } });

    expect(grid?.getAttribute("data-card-size")).toBe("2");
    expect(slider.getAttribute("aria-valuetext")).toBe("Large");

    fireEvent.change(slider, { target: { value: "0" } });

    expect(grid?.getAttribute("data-card-size")).toBe("0");
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null")).toMatchObject({
      cardSize: 0,
    });
  });

  it("forgets the saved sort and filters when they are no longer remembered", async () => {
    rememberViews();
    localStorage.setItem(viewKey(), JSON.stringify({ sort: "claimed" }));
    renderApp("/dashboard");
    const dialog = await openSettings();

    fireEvent.click(dialog.getByRole("switch", { name: /Remember sort and filters/ }));

    expect(localStorage.getItem(viewKey())).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    await vi.waitFor(() => {
      expect(screen.getByRole("link", { name: "Harem Enjoyers" }).getAttribute("href")).toBe(
        `/servers/${harem.id}/collection`,
      );
    });
  });

  it("forgets the last server when it is no longer remembered", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    await findServer("Harem Enjoyers");
    expect(localStorage.getItem(LAST_SERVER_KEY)).toBe(harem.id);
    const dialog = await openSettings();

    fireEvent.click(dialog.getByRole("switch", { name: /Open the last server/ }));

    expect(localStorage.getItem(LAST_SERVER_KEY)).toBeNull();
  });
});

describe("dashboard", () => {
  it("keeps visitors out", async () => {
    loggedOut();
    const router = renderApp("/dashboard");

    await screen.findByRole("link", { name: "Continue with Discord" });
    expect(router.state.location.pathname).toBe("/");
    expect(screen.queryByRole("heading", { name: "Your servers" })).toBeNull();
  });

  it("shows the logged-in user, and no tabs without a server", async () => {
    renderApp("/dashboard");

    const sidebar = within(await screen.findByRole("complementary", { name: "Sidebar" }));
    expect(sidebar.getByText("Nelly")).toBeTruthy();
    expect(sidebar.getByRole("button", { name: "Choose a server" })).toBeTruthy();
    expect(sidebar.queryByRole("navigation", { name: "Server" })).toBeNull();
  });

  it("lists watched servers first, linking to their pages", async () => {
    renderApp("/dashboard");

    const list = within(await screen.findByRole("list"));
    expect(list.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Harem Enjoyers"),
      expect.stringContaining("Kakera Lounge"),
      expect.stringContaining("Book Club"),
    ]);
    const links = list.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/servers/${harem.id}/collection`,
      `/servers/${kakera.id}/collection`,
    ]);
    expect(links[1]?.querySelector("img")?.getAttribute("src")).toBe(kakera.iconUrl);
  });

  it("greys out servers that are not watched", async () => {
    renderApp("/dashboard");

    const card = (await screen.findByText("Book Club")).closest(".server-card");
    expect(card?.classList.contains("server-card--unwatched")).toBe(true);
    expect(card?.getAttribute("aria-disabled")).toBe("true");
    expect(card?.closest("a")).toBeNull();
    const hint = document.getElementById(card?.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Mudae Watcher isn’t in this server yet");
  });

  it("sorts watched servers first whatever the API order", async () => {
    routes.set("GET /api/guilds", () => Response.json({ guilds: [books, harem] }));
    renderApp("/dashboard");

    const items = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Harem Enjoyers"),
      expect.stringContaining("Book Club"),
    ]);
  });

  it("handles users without servers", async () => {
    routes.set("GET /api/guilds", () => Response.json({ guilds: [] }));
    renderApp("/dashboard");

    expect(
      await screen.findByRole("heading", { name: "You’re not in any servers yet" }),
    ).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("opens a watched server", async () => {
    const router = renderApp("/dashboard");

    fireEvent.click(await screen.findByRole("link", { name: /Harem Enjoyers/ }));

    await findServer("Harem Enjoyers");
    expect(router.state.location.pathname).toBe(`/servers/${harem.id}/collection`);
  });

  it("returns to the landing page when the Discord login expired", async () => {
    routes.set("GET /api/guilds", () =>
      Response.json({ error: "Your Discord login has expired" }, { status: 401 }),
    );
    const router = renderApp("/dashboard");

    await screen.findByRole("link", { name: "Continue with Discord" });
    expect(router.state.location.pathname).toBe("/");
  });

  it("shows Discord errors without losing the header", async () => {
    routes.set("GET /api/guilds", () =>
      Response.json({ error: "Could not reach Discord" }, { status: 502 }),
    );
    renderApp("/dashboard");

    expect((await screen.findByRole("alert")).textContent).toContain("Could not reach Discord");
    expect(screen.getByRole("banner")).toBeTruthy();

    routes.set("GET /api/guilds", () => Response.json({ guilds: [harem] }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByRole("link", { name: /Harem Enjoyers/ });
  });

  it("logs out", async () => {
    const router = renderApp("/dashboard");

    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
    const dialog = await screen.findByRole("dialog", { name: "Log out?" });
    expect(requests).not.toContain("POST /api/auth/logout");
    fireEvent.click(within(dialog).getByRole("button", { name: "Log out" }));

    await screen.findByRole("link", { name: "Continue with Discord" });
    expect(requests).toContain("POST /api/auth/logout");
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("server page", () => {
  it("opens the collection when no page is asked for", async () => {
    const router = renderApp(`/servers/${harem.id}`);

    await findServer("Harem Enjoyers");
    expect(router.state.location.pathname).toBe(`/servers/${harem.id}/collection`);
  });

  it("still opens someone's collection from a link without the page", async () => {
    const router = renderApp(`/servers/${harem.id}?member=${rem.id}`);

    await screen.findByRole("button", { name: "Showing Rem’s collection" });
    expect(router.state.location.pathname).toBe(`/servers/${harem.id}/collection`);
    expect(router.state.location.search).toEqual({ member: rem.id });
  });

  it("switches server from the sidebar", async () => {
    const router = renderApp(`/servers/${harem.id}/collection`);

    fireEvent.click(await findServer("Harem Enjoyers"));
    const servers = within(screen.getByRole("navigation", { name: "Servers" }));
    expect(servers.getByText("Book Club").closest("a")).toBeNull();
    fireEvent.click(servers.getByRole("link", { name: /Kakera Lounge/ }));

    await findServer("Kakera Lounge");
    expect(router.state.location.pathname).toBe(`/servers/${kakera.id}/collection`);
    expect(screen.queryByRole("navigation", { name: "Servers" })).toBeNull();
  });

  it("shows the server's tabs", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    const tabs = within(await screen.findByRole("navigation", { name: "Server" }));
    expect(tabs.getAllByRole("link").map((tab) => tab.textContent)).toEqual([
      "Collection",
      "Catalog",
      "Trading",
      "Logs",
    ]);
  });

  it("shows the user's collection in a watched server", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    await findServer("Harem Enjoyers");
    const collection = screen.getByRole("region", { name: "Your collection" });
    expect(tipRows(within(collection).getByRole("button", { name: "2 characters" }))).toEqual([
      ["All", "2", "100%"],
      ["Female", "1", "50%"],
      ["Male", "1", "50%"],
    ]);
    const cards = within(collection).getAllByRole("listitem");
    expect(cards.map((card) => card.querySelector(".character-card__info")?.textContent)).toEqual([
      "Some CharacterSome Series",
      "Another CharacterAnother Series",
    ]);
    expect(
      screen.getAllByRole("link", { name: "Mudae Watcher home" })[0]?.getAttribute("href"),
    ).toBe("/dashboard");
  });

  it("shows a character's stored image, without sending a referrer", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    const collection = await screen.findByRole("region", { name: "Your collection" });
    const [stored, placeholder] = Array.from(collection.querySelectorAll(".character-card__art"));
    expect(stored?.getAttribute("src")).toBe(characters[0]?.imageUrl);
    expect(stored?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(COVERS.map(({ image }) => image)).toContain(placeholder?.getAttribute("src"));
    expect(placeholder?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("copies unique names: a click replaces them, a shift-click adds or removes one", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    renderApp(`/servers/${harem.id}/collection`);
    const collection = await screen.findByRole("region", { name: "Your collection" });
    const some = within(collection).getByRole("button", { name: "Some Character" });
    const another = within(collection).getByRole("button", { name: "Another Character" });
    const notice = screen.getByRole("status");

    fireEvent.click(some);

    await vi.waitFor(() => {
      expect(some.hasAttribute("data-copied")).toBe(true);
    });
    expect(writeText).toHaveBeenLastCalledWith("Some Character (SS)");
    expect(notice.textContent).toBe("CopiedSome Character (SS)");

    fireEvent.click(another, { shiftKey: true });

    await vi.waitFor(() => {
      expect(another.hasAttribute("data-copied")).toBe(true);
    });
    expect(writeText).toHaveBeenLastCalledWith("Some Character (SS)$Another Character");
    expect(some.hasAttribute("data-copied")).toBe(true);
    expect(notice.textContent).toBe("Copied 2 namesSome Character (SS)$Another Character");

    fireEvent.click(some, { shiftKey: true });

    await vi.waitFor(() => {
      expect(some.hasAttribute("data-copied")).toBe(false);
    });
    expect(writeText).toHaveBeenLastCalledWith("Another Character");
    expect(notice.textContent).toBe("Removed, 1 name leftSome Character (SS)");

    fireEvent.click(some, { shiftKey: true });

    await vi.waitFor(() => {
      expect(some.hasAttribute("data-copied")).toBe(true);
    });
    expect(writeText).toHaveBeenLastCalledWith("Another Character$Some Character (SS)");

    fireEvent.click(another);

    await vi.waitFor(() => {
      expect(some.hasAttribute("data-copied")).toBe(false);
    });
    expect(writeText).toHaveBeenLastCalledWith("Another Character");
    expect(another.hasAttribute("data-copied")).toBe(true);
    writeText.mockRestore();
  });

  describe("holding a name on a touch screen", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("adds it to the names copied, or removes it, as the finger lifts", async () => {
      const { writeText, some, another } = await openNames();
      fireEvent.click(some);

      hold(another, 400);
      expect(another.hasAttribute("data-copied")).toBe(true);
      expect(fireEvent.contextMenu(another)).toBe(false);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(fireEvent.touchEnd(another)).toBe(false);
      expect(writeText).toHaveBeenLastCalledWith("Some Character (SS)$Another Character");

      hold(some, 400);
      fireEvent.touchEnd(some);
      expect(writeText).toHaveBeenLastCalledWith("Another Character");
    });

    it("leaves a tap, and a scroll that starts on a name, alone", async () => {
      const { writeText, some } = await openNames();

      hold(some, 399);
      expect(fireEvent.touchEnd(some)).toBe(true);
      hold(some, 200);
      fireEvent.touchMove(some, touchAt(50, 80));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(fireEvent.touchEnd(some)).toBe(true);

      expect(writeText).not.toHaveBeenCalled();
      expect(fireEvent.contextMenu(some)).toBe(true);
    });
  });

  it("says so when a name could not be copied", async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new Error("Not allowed"));
    vi.spyOn(console, "error").mockReturnValue();
    renderApp(`/servers/${harem.id}/collection`);
    const collection = await screen.findByRole("region", { name: "Your collection" });
    const some = within(collection).getByRole("button", { name: "Some Character" });

    fireEvent.click(some);

    await vi.waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/^Couldn’t copy/);
    });
    expect(some.hasAttribute("data-copied")).toBe(false);
    writeText.mockRestore();
    vi.mocked(console.error).mockRestore();
  });

  it("shows a character's kakera value and when it was seen", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    const collection = await screen.findByRole("region", { name: "Your collection" });
    const [valued, unvalued] = within(collection).getAllByRole("listitem");
    expect(unvalued?.querySelector(".character-card__kakera")).toBeNull();
    const badge = valued?.querySelector(".character-card__kakera");
    expect(badge?.textContent).toBe("345 kakera");
    const tip = valued?.querySelector(".character-card__kakera-tip");
    expect(tip?.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-05T12:00:00.000Z");

    fireEvent.pointerEnter(badge ?? document.body);
    expect(tip?.textContent).toMatch(/Updated (yesterday|\d+ \w+ ago|just now)/);
  });

  it("searches characters and series in one box, keeping the search out of the URL", async () => {
    const router = renderApp(`/servers/${harem.id}/collection`);
    const toggle = await screen.findByRole("button", { name: "Search characters or series" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const search = screen.getByRole("searchbox", { name: "Search characters or series" });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "anothr" } });

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(screen.getByText("1 of 2 characters")).toBeTruthy();
    expect(router.state.location.search).toEqual({});

    fireEvent.change(search, { target: { value: "some series" } });

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character"]);
    });
  });

  it("focuses the search box on /, unless something is being typed", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const toggle = await screen.findByRole("button", { name: "Search characters or series" });

    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(false);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const search = screen.getByRole("searchbox", { name: "Search characters or series" });
    expect(document.activeElement).toBe(search);
    expect(fireEvent.keyDown(search, { key: "/" })).toBe(true);
  });

  it("folds an empty search back into its icon on Escape", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const toggle = await screen.findByRole("button", { name: "Search characters or series" });
    fireEvent.click(toggle);
    const search = screen.getByRole("searchbox", { name: "Search characters or series" });
    fireEvent.change(search, { target: { value: "some" } });

    fireEvent.keyDown(search, { key: "Escape" });
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(search, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("sorts by claim date, newest first, until another sort is picked from the menu", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const trigger = await screen.findByRole("button", { name: "Sort: Claim date, newest first" });
    expect(cardNames()).toEqual(["Some Character", "Another Character"]);

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Sort" });
    expect(
      within(within(menu).getByRole("group", { name: "Sort by" }))
        .getAllByRole("menuitemradio")
        .map((option) => option.textContent),
    ).toEqual(["Name", "Series", "Claim date", "Kakera"]);
    expect(
      within(within(menu).getByRole("group", { name: "Order" }))
        .getAllByRole("menuitemradio")
        .map((option) => option.textContent),
    ).toEqual(["Newest first", "Oldest first"]);

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Oldest first" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character", "Some Character"]);
    });
    expect(
      within(menu)
        .getByRole("menuitemradio", { name: "Oldest first" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Sort: Claim date, oldest first" })).toBeTruthy();

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Name" }));
    fireEvent.click(await within(menu).findByRole("menuitemradio", { name: "Z to A" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character", "Another Character"]);
    });
    expect(screen.getByRole("button", { name: "Sort: Name, z to a" })).toBeTruthy();

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Sort" })).toBeNull();
  });

  it("sorts by kakera, characters without a value last either way", async () => {
    withPriceyCharacter();
    renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Claim date, newest first" }));
    const menu = screen.getByRole("menu", { name: "Sort" });

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Kakera" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Pricey Character", "Some Character", "Another Character"]);
    });
    expect(screen.getByRole("button", { name: "Sort: Kakera, most first" })).toBeTruthy();

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Least first" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character", "Pricey Character", "Another Character"]);
    });
  });

  it("totals the collection's kakera, of the characters shown when filtered", async () => {
    rememberViews();
    withPriceyCharacter();
    localStorage.setItem(viewKey(), JSON.stringify({ kmax: 500 }));
    renderApp(`/servers/${harem.id}/collection`);

    await findServer("Harem Enjoyers");
    expect(document.querySelector(".collection__kakera")?.textContent).toBe("345 of 1,245 kakera");
  });

  it("filters by series and kakera in one panel", async () => {
    rememberViews();
    localStorage.setItem(viewKey(), JSON.stringify({ kmin: 100, hide: ["Another Series"] }));
    renderApp(`/servers/${harem.id}/collection`);

    const kakera = await openFilters("Kakera");
    expect(within(kakera).getByRole<HTMLInputElement>("textbox", { name: "Min" }).value).toBe(
      "100",
    );
    const panel = screen.getByRole("dialog", { name: "Filters" });
    expect(within(panel).getByRole("region", { name: "Series" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Filters, 1 series hidden, kakera 100+" }).textContent,
    ).toContain("2");
  });

  it("filters by a saved kakera range", async () => {
    rememberViews();
    localStorage.setItem(viewKey(), JSON.stringify({ kmin: 100, kmax: 500 }));
    renderApp(`/servers/${harem.id}/collection`);

    await findServer("Harem Enjoyers");
    expect(cardNames()).toEqual(["Some Character"]);
    expect(screen.getByRole("button", { name: "Filters, kakera 100–500" })).toBeTruthy();
  });

  it("filters by a kakera range typed in, then clears it", async () => {
    rememberViews();
    const router = renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Kakera");
    expect(within(panel).getByText("2 of 2 shown")).toBeTruthy();
    expect(
      within(panel).getByText("1 character without a value is left out by any range."),
    ).toBeTruthy();

    const min = within(panel).getByRole("textbox", { name: "Min" });
    fireEvent.change(min, { target: { value: "400" } });
    fireEvent.keyDown(min, { key: "Enter" });
    await screen.findByRole("button", { name: "Clear search and filters" });
    expect(router.state.location.search).toEqual({});
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({ kmin: 400 });
    expect(screen.getByRole("button", { name: "Filters, kakera 400+" })).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Reset" }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(localStorage.getItem(viewKey())).toBeNull();
  });

  it("filters by kakera with the slider once the thumb is let go", async () => {
    rememberViews();
    withPriceyCharacter();
    renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Kakera");
    const low = within(panel).getByRole("slider", { name: "Minimum kakera" });

    fireEvent.change(low, { target: { value: "1" } });
    expect(within(panel).getByText("1 of 3 shown")).toBeTruthy();
    expect(cardNames()).toHaveLength(3);

    fireEvent.pointerUp(low);
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Pricey Character"]);
    });
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({ kmin: 900 });
  });

  it("neither saves nor restores the sort and filters by default", async () => {
    localStorage.setItem(viewKey(), JSON.stringify({ sort: "name" }));
    renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Claim date, newest first" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Series" }));

    await screen.findByRole("button", { name: "Sort: Series, a to z" });
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({ sort: "name" });
  });

  it("restores the saved sort", async () => {
    rememberViews();
    localStorage.setItem(viewKey(), JSON.stringify({ sort: "claimed", order: "asc" }));
    renderApp(`/servers/${harem.id}/collection`);

    await findServer("Harem Enjoyers");
    expect(cardNames()).toEqual(["Another Character", "Some Character"]);
    expect(screen.getByRole("button", { name: "Sort: Claim date, oldest first" })).toBeTruthy();
  });

  it("lets several genders be hidden, and remembers them", async () => {
    rememberViews();
    renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Gender");
    const box = (name: string) => within(panel).getByRole<HTMLInputElement>("checkbox", { name });
    expect(["Female", "Male", "Other"].map((name) => box(name).checked)).toEqual([
      true,
      true,
      true,
    ]);

    fireEvent.click(box("Other"));
    fireEvent.click(box("Male"));

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character"]);
    });
    expect(screen.getByRole("button", { name: "Filters, male and other hidden" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({
      hideGenders: ["male", "other"],
    });

    fireEvent.click(box("Female"));
    fireEvent.click(await screen.findByRole("button", { name: "Clear search and filters" }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
  });

  it("enables every series by default and lets each one be turned off", async () => {
    rememberViews();
    const router = renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Series");
    const someSeries = within(panel).getByRole<HTMLInputElement>("checkbox", {
      name: /Some Series/,
    });
    expect(someSeries.checked).toBe(true);

    fireEvent.click(someSeries);
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(someSeries.checked).toBe(false);
    expect(router.state.location.search).toEqual({});
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({
      hide: ["Some Series"],
    });
    expect(screen.getByRole("button", { name: "Filters, 1 series hidden" })).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Enable all" }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
  });

  it("plays the entrance of the cards a filter shows again, not of those already shown", async () => {
    const entered = watchEntrances();
    renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Series");
    await vi.waitFor(() => {
      expect(entered()).toHaveLength(2);
    });

    fireEvent.click(within(panel).getByRole("checkbox", { name: /Some Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(entered()).toEqual([]);

    fireEvent.click(within(panel).getByRole("checkbox", { name: /Some Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(entered()).toEqual(["Some Character"]);
  });

  it("disables every series, then shows only the ones turned back on", async () => {
    rememberViews();
    renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Series");

    fireEvent.click(within(panel).getByRole("button", { name: "Disable all" }));
    await screen.findByRole("button", { name: "Clear search and filters" });
    expect(within(panel).getByText("0 of 2 shown")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("checkbox", { name: /Another Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({
      hide: ["Some Series"],
    });
  });

  it("enables and disables every series whatever the find box shows", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const panel = await openFilters("Series");
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Find a series" }), {
      target: { value: "another" },
    });

    fireEvent.click(within(panel).getByRole("button", { name: "Disable all" }));
    await vi.waitFor(() => {
      expect(within(panel).getByText("0 of 2 shown")).toBeTruthy();
    });

    fireEvent.click(within(panel).getByRole("button", { name: "Enable all" }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(within(panel).getByText("2 of 2 shown")).toBeTruthy();
  });

  it("offers to clear a search that matches nothing", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Search characters or series" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search characters or series" }), {
      target: { value: "zzzzzz" },
    });

    fireEvent.click(await screen.findByRole("button", { name: "Clear search and filters" }));

    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(
      screen.getByRole<HTMLInputElement>("searchbox", { name: "Search characters or series" })
        .value,
    ).toBe("");
  });

  it("restores the last sort and series filters when the server is opened again", async () => {
    rememberViews();
    renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Claim date, newest first" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Name" }));
    await screen.findByRole("button", { name: "Sort: Name, a to z" });
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Some Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    cleanup();

    const router = renderApp(`/servers/${harem.id}/collection`);

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(router.state.location.search).toEqual({});
    expect(screen.getByRole("button", { name: "Sort: Name, a to z" })).toBeTruthy();
  });

  it("opens a server from the dashboard with its saved view", async () => {
    rememberViews();
    localStorage.setItem(viewKey(), JSON.stringify({ sort: "name" }));
    const router = renderApp("/dashboard");

    fireEvent.click(await screen.findByRole("link", { name: "Harem Enjoyers" }));

    await findServer("Harem Enjoyers");
    expect(router.state.location.search).toEqual({});
    expect(cardNames()).toEqual(["Another Character", "Some Character"]);
  });

  it("forgets the series filters once every series is enabled again", async () => {
    rememberViews();
    const saved = viewKey();
    localStorage.setItem(saved, JSON.stringify({ hide: ["Some Series"] }));
    renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Filters, 1 series hidden" }));

    fireEvent.click(screen.getByRole("button", { name: "Enable all" }));

    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(localStorage.getItem(saved)).toBeNull();
  });

  it("explains an empty collection", async () => {
    renderApp(`/servers/${kakera.id}/collection`);

    expect(
      await screen.findByRole("heading", { name: "You haven’t claimed anyone here yet" }),
    ).toBeTruthy();
  });

  it("does not load a collection for an unwatched server", async () => {
    renderApp(`/servers/${books.id}/collection`);

    await screen.findByRole("heading", { name: "Mudae Watcher isn’t in this server yet" });
    expect(requests.some((request) => request.includes("/collection"))).toBe(false);
  });

  it("explains that an unwatched server has no data", async () => {
    renderApp(`/servers/${books.id}/collection`);

    expect(
      await screen.findByRole("heading", { name: "Mudae Watcher isn’t in this server yet" }),
    ).toBeTruthy();
  });

  it("handles servers the user is not in", async () => {
    renderApp("/servers/999999999999999999");

    expect(await screen.findByRole("heading", { name: "Server not found" })).toBeTruthy();
  });
});

describe("syncing with Mudae", () => {
  it("opens the server's sync socket", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    const socket = await syncSocket();

    expect(new URL(socket.url).pathname).toBe(`${syncsPath()}/socket`);
    expect(new URL(socket.url).protocol).toBe("ws:");
  });

  it("starts a sync in a dialog that asks for a $mmkm", async () => {
    routes.set(`POST ${syncsPath()}`, () => Response.json({ sync: waiting }, { status: 201 }));
    renderApp(`/servers/${harem.id}/collection`);

    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));

    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });
    expect(within(dialog).getByRole("heading", { name: "Send $mmkm in Discord" })).toBeTruthy();
    await vi.waitFor(() => {
      expect(requests).toContain(`POST ${syncsPath()}`);
    });
  });

  it("explains why a sync could not start", async () => {
    routes.set(`POST ${syncsPath()}`, () =>
      Response.json({ error: "A sync of this collection is already running" }, { status: 409 }),
    );
    renderApp(`/servers/${harem.id}/collection`);

    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "A sync of this collection is already running",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("turns the dialog's pages as the sync moves on", async () => {
    routes.set(`POST ${syncsPath()}`, () => Response.json({ sync: waiting }, { status: 201 }));
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();
    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));
    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });
    await within(dialog).findByRole("button", { name: "Cancel sync" });

    socket.receive([
      { ...sync, status: "reading", expiresAt, pagesRead: 2, pageCount: 5, imageUrl },
    ]);
    expect(
      await within(dialog).findByRole("heading", { name: "Turn every page" }, { timeout: 3000 }),
    ).toBeTruthy();
    const cover = dialog.querySelector<HTMLImageElement>(".page-sheet--top .page-sheet__cover");
    expect(cover?.src).toBe(imageUrl);
    expect(cover?.referrerPolicy).toBe("no-referrer");
    expect(within(dialog).queryByRole("heading", { name: "Send $mmkm in Discord" })).toBeNull();

    socket.receive([
      { ...sync, status: "saving", processed: 25, total: 80, added: 20, missingCount: 1, imageUrl },
    ]);
    expect(
      await within(dialog).findByRole(
        "heading",
        { name: "Adding your characters" },
        { timeout: 3000 },
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole("status").textContent).toBe("25 of 80 characters matched");
  });

  it("reopens the running sync instead of starting another", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();

    socket.receive([waiting]);
    fireEvent.click(await screen.findByRole("button", { name: "Syncing…" }));

    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });
    expect(within(dialog).getByRole("heading", { name: "Send $mmkm in Discord" })).toBeTruthy();
    expect(requests).not.toContain(`POST ${syncsPath()}`);
  });

  it("cancels a sync that waits for a $mmkm", async () => {
    routes.set(`DELETE ${syncsPath()}/current`, () => new Response(null, { status: 204 }));
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();
    socket.receive([waiting]);
    fireEvent.click(await screen.findByRole("button", { name: "Syncing…" }));

    fireEvent.click(await screen.findByRole("button", { name: "Cancel sync" }));

    await vi.waitFor(() => {
      expect(requests).toContain(`DELETE ${syncsPath()}/current`);
    });
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("puts each character in the collection as soon as the sync saves it", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();
    await screen.findByRole("region", { name: "Your collection" });

    socket.receive([
      {
        ...sync,
        status: "saving",
        processed: 25,
        total: 30,
        added: 1,
        missingCount: 0,
        imageUrl: null,
      },
    ]);
    socket.send({
      type: "characters",
      syncId: sync.id,
      characters: [
        {
          id: "5550001",
          name: "Brand New",
          uniqueName: "Brand New",
          series: "Some Series",
          gender: "female",
          claimedAt: "2026-12-06T12:01:00.000Z",
          imageUrl: null,
          kakera: 87,
          kakeraUpdatedAt: "2026-12-06T12:01:00.000Z",
        },
      ],
    });

    await vi.waitFor(() => {
      expect(cardNames()).toContain("Brand New");
    });
    expect(
      requests.filter((request) => request === `GET ${collectionPath(harem.id)}`),
    ).toHaveLength(1);
  });

  it("shows how a sync ended, with every name that wasn’t found", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();
    await screen.findByRole("region", { name: "Your collection" });
    socket.receive([
      {
        ...sync,
        status: "saving",
        processed: 0,
        total: 3,
        added: 0,
        missingCount: 0,
        imageUrl: null,
      },
    ]);

    socket.receive([
      { ...sync, status: "done", added: 2, removed: 1, total: 2, missing: ["Nobody", "No One"] },
    ]);
    await vi.waitFor(() => {
      expect(
        requests.filter((request) => request === `GET ${collectionPath(harem.id)}`),
      ).toHaveLength(2);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Sync finished" }));

    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });
    expect(within(dialog).getByRole("heading", { name: "Collection partly synced" })).toBeTruthy();
    const missing = within(dialog).getByRole("region", { name: "2 names not found" });
    expect(
      within(missing)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Nobody", "No One"]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Sync with Mudae" })).toBeTruthy();
  });

  it("offers to try a failed sync again", async () => {
    routes.set(`POST ${syncsPath()}`, () => Response.json({ sync: waiting }, { status: 201 }));
    renderApp(`/servers/${harem.id}/collection`);
    const socket = await syncSocket();
    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));
    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });

    socket.receive([{ ...sync, status: "failed", reason: "not-sent", missing: [] }]);
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "Try again" }, { timeout: 3000 }),
    );

    await vi.waitFor(() => {
      expect(requests.filter((request) => request === `POST ${syncsPath()}`)).toHaveLength(2);
    });
  });
});

// The names of the cards that played their entrance since the last call.
function watchEntrances() {
  const animate = vi.spyOn(Element.prototype, "animate");
  return () => {
    const entered = animate.mock.calls.flatMap(([keyframes], index) => {
      const card = animate.mock.contexts[index];
      const first = Array.isArray(keyframes) ? keyframes[0] : undefined;
      return isElement(card) &&
        card.classList.contains("character-card") &&
        first?.["opacity"] === 0
        ? [card.querySelector(".character-card__name")?.textContent ?? ""]
        : [];
    });
    animate.mockClear();
    return entered;
  };
}

function isElement(value: unknown): value is Element {
  return typeof value === "object" && value !== null && "classList" in value;
}

async function openPicker() {
  fireEvent.click(await screen.findByRole("button", { name: "Showing your collection" }));
  return within(screen.getByRole("dialog", { name: "Collections" }));
}

describe("other members' collections", () => {
  it("plays the cards' entrance every time a collection is opened", async () => {
    const entered = watchEntrances();
    renderApp(`/servers/${harem.id}/collection`);
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(entered()).toEqual(cardNames());

    fireEvent.click((await openPicker()).getByRole("link", { name: /Rem/ }));
    await vi.waitFor(() => {
      expect(entered()).toEqual(["Rem's Pick"]);
    });

    fireEvent.click(screen.getByRole("button", { name: "Showing Rem’s collection" }));
    const picker = within(screen.getByRole("dialog", { name: "Collections" }));
    fireEvent.click(picker.getByRole("link", { name: /Nelly/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(entered()).toEqual(cardNames());
  });
  it("lists the viewer first, then the server's members", async () => {
    renderApp(`/servers/${harem.id}/collection`);

    const picker = await openPicker();

    const links = picker.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["NellyYou0 claimed", "Rem1 claimed"]);
    expect(links[0]?.getAttribute("aria-current")).toBe("page");
    expect(links[1]?.getAttribute("href")).toBe(`/servers/${harem.id}/collection?member=${rem.id}`);
  });

  it("opens another member's collection", async () => {
    const router = renderApp(`/servers/${harem.id}/collection`);
    const picker = await openPicker();

    fireEvent.click(picker.getByRole("link", { name: /Rem/ }));

    await vi.waitFor(() => {
      expect(cardNames("Rem’s collection")).toEqual(["Rem's Pick"]);
    });
    expect(router.state.location.search).toEqual({ member: rem.id });
    expect(screen.getByRole("button", { name: "Showing Rem’s collection" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Collections" })).toBeNull();
  });

  it("marks only the member whose collection is shown", async () => {
    renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Showing Rem’s collection" }));
    const picker = within(screen.getByRole("dialog", { name: "Collections" }));

    const current = picker
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Rem1 claimed"]);
  });

  it("keeps each member's sort and filters on their own", async () => {
    rememberViews();
    localStorage.setItem(viewKey(rem.id), JSON.stringify({ sort: "name", order: "desc" }));
    const router = renderApp(`/servers/${harem.id}/collection`);
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Claim date, newest first" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Series" }));
    await screen.findByRole("button", { name: "Sort: Series, a to z" });

    fireEvent.click((await openPicker()).getByRole("link", { name: /Rem/ }));

    await screen.findByRole("button", { name: "Sort: Name, z to a" });
    expect(router.state.location.search).toEqual({ member: rem.id });

    fireEvent.click(await screen.findByRole("button", { name: "Showing Rem’s collection" }));
    const picker = within(screen.getByRole("dialog", { name: "Collections" }));
    fireEvent.click(picker.getByRole("link", { name: /Nelly/ }));

    await screen.findByRole("button", { name: "Sort: Series, a to z" });
    expect(router.state.location.search).toEqual({});
    expect(JSON.parse(localStorage.getItem(viewKey()) ?? "null")).toEqual({ sort: "series" });
  });

  it("restores a member's saved view when their collection is opened directly", async () => {
    rememberViews();
    localStorage.setItem(viewKey(rem.id), JSON.stringify({ hide: ["Re:Zero"] }));
    const router = renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);

    await screen.findByRole("button", { name: "Filters, 1 series hidden" });
    expect(router.state.location.search).toEqual({ member: rem.id });
  });

  it("explains another member's empty collection", async () => {
    routes.set(`GET ${collectionPath(harem.id, rem.id)}`, () => Response.json({ characters: [] }));
    renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);

    expect(
      await screen.findByRole("heading", { name: "Rem hasn’t claimed anyone here yet" }),
    ).toBeTruthy();
  });

  it("keeps a member ID that a number could hold exactly as a string", async () => {
    const nan: Member = { ...rem, id: "930479212752691300", displayName: "Nan" };
    routes.set(`GET /api/guilds/${harem.id}/members`, () => Response.json({ members: [nan] }));
    routes.set(`GET ${collectionPath(harem.id, nan.id)}`, () => Response.json({ characters: [] }));
    const router = renderApp(`/servers/${harem.id}/collection?member=${nan.id}`);

    expect(
      await screen.findByRole("heading", { name: "Nan hasn’t claimed anyone here yet" }),
    ).toBeTruthy();
    expect(router.state.location.search).toEqual({ member: nan.id });
  });

  it("shows the viewer's own collection for someone who isn't a member", async () => {
    routes.set(`GET ${collectionPath(harem.id, "12345")}`, () => Response.json({ characters: [] }));
    const router = renderApp(`/servers/${harem.id}/collection?member=12345`);

    await screen.findByRole("region", { name: "Your collection" });
    expect(router.state.location.search).toEqual({});
  });

  it("follows the syncs of the collection shown", async () => {
    renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);

    const socket = await syncSocket();

    expect(new URL(socket.url).pathname).toBe(`${syncsPath(rem.id)}/socket`);
  });

  it("syncs another member's collection from the $mmkm that mentions them", async () => {
    routes.set(`POST ${syncsPath(rem.id)}`, () =>
      Response.json({ sync: { ...waiting, userId: rem.id } }, { status: 201 }),
    );
    renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));

    const dialog = await screen.findByRole("dialog", { name: "Sync with Mudae" });
    expect(within(dialog).getByRole("heading", { name: "Send $mmkm in Discord" })).toBeTruthy();
    expect(within(dialog).getByText("$mmkm @rem")).toBeTruthy();
    await vi.waitFor(() => {
      expect(requests).toContain(`POST ${syncsPath(rem.id)}`);
    });
  });

  it("puts the characters a sync saves into the collection shown", async () => {
    renderApp(`/servers/${harem.id}/collection?member=${rem.id}`);
    const socket = await syncSocket();
    await screen.findByRole("region", { name: "Rem’s collection" });

    socket.send({
      type: "characters",
      syncId: sync.id,
      characters: [
        {
          id: "5550002",
          name: "Rem's New One",
          uniqueName: "Rem's New One",
          series: "Re:Zero",
          gender: "female",
          claimedAt: "2026-12-06T12:01:00.000Z",
          imageUrl: null,
          kakera: 87,
          kakeraUpdatedAt: "2026-12-06T12:01:00.000Z",
        },
      ],
    });

    await vi.waitFor(() => {
      expect(cardNames("Rem’s collection")).toContain("Rem's New One");
    });
  });
});

const emilia: ServerMember = {
  id: "70000000000000007",
  username: "emilia",
  displayName: "Emilia",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/2.png",
};
const ram: ServerMember = {
  id: "60000000000000006",
  username: "ram",
  displayName: "Ram",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/3.png",
};

function asAdmin() {
  routes.set("GET /api/guilds", () =>
    Response.json({ guilds: [{ ...harem, canManage: true }, kakera, books] }),
  );
  routes.set(`GET /api/guilds/${harem.id}/addable-members`, () =>
    Response.json({ members: [emilia, ram] }),
  );
}

async function openAddDialog() {
  const picker = await openPicker();
  fireEvent.click(picker.getByRole("button", { name: "Add someone" }));
  return within(await screen.findByRole("dialog", { name: "Add someone" }));
}

describe("adding someone the bot hasn’t seen play", () => {
  it("shows non-admins a faded button that explains itself", async () => {
    renderApp(`/servers/${harem.id}/collection`);
    const picker = await openPicker();

    const add = picker.getByRole("button", { name: "Add someone" });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Only admins can add people",
    );

    fireEvent.click(add);

    expect(screen.queryByRole("dialog", { name: "Add someone" })).toBeNull();
    expect(requests).not.toContain(`GET /api/guilds/${harem.id}/addable-members`);
  });

  it("keeps the button under a search that finds no one", async () => {
    asAdmin();
    const crowd = Array.from({ length: 9 }, (_, index) => ({
      ...rem,
      id: `9000000000000000${index}`,
      displayName: `Rem ${index}`,
    }));
    routes.set(`GET /api/guilds/${harem.id}/members`, () => Response.json({ members: crowd }));
    renderApp(`/servers/${harem.id}/collection`);
    const picker = await openPicker();

    fireEvent.change(picker.getByRole("searchbox", { name: "Find a member" }), {
      target: { value: "emi" },
    });

    expect(picker.queryAllByRole("link")).toEqual([]);
    fireEvent.click(picker.getByRole("button", { name: "Add someone" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add someone" }));
    expect(dialog.getByRole<HTMLInputElement>("searchbox", { name: "Find someone" }).value).toBe(
      "emi",
    );
    await vi.waitFor(() => {
      expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Ram" }).disabled).toBe(true);
    });
    expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Emilia" }).disabled).toBe(false);
  });

  it("adds the one picked and opens their collection", async () => {
    asAdmin();
    routes.set(`POST /api/guilds/${harem.id}/members`, () =>
      Response.json({ member: { ...emilia, characterCount: 0 } }, { status: 201 }),
    );
    routes.set(`GET ${collectionPath(harem.id, emilia.id)}`, () =>
      Response.json({ characters: [] }),
    );
    const router = renderApp(`/servers/${harem.id}/collection`);
    const dialog = await openAddDialog();

    fireEvent.click(await dialog.findByRole("button", { name: "Emilia" }));
    expect(dialog.getByRole("button", { name: "Emilia" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Add Emilia" }));

    await vi.waitFor(() => {
      expect(router.state.location.search).toEqual({ member: emilia.id });
    });
    expect(bodies.get(`POST /api/guilds/${harem.id}/members`)).toEqual({ userId: emilia.id });
    expect(await screen.findByRole("button", { name: "Showing Emilia’s collection" })).toBeTruthy();
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Add someone" })).toBeNull();
    });
  });

  it("says when everyone is already watched", async () => {
    asAdmin();
    routes.set(`GET /api/guilds/${harem.id}/addable-members`, () => Response.json({ members: [] }));
    renderApp(`/servers/${harem.id}/collection`);

    const dialog = await openAddDialog();

    expect(await dialog.findByText("Everyone here is already watched.")).toBeTruthy();
  });
});

function tipRows(trigger: HTMLElement) {
  const tip = document.getElementById(trigger.getAttribute("aria-describedby") ?? "");
  return [...(tip?.querySelectorAll("tr") ?? [])]
    .slice(1)
    .map((row) => [...row.cells].map((cell) => cell.textContent));
}

function onCatalog(query: string, page: Array<CatalogCharacter>, total = page.length) {
  const males = Math.floor(total / 5);
  routes.set(`GET /api/guilds/${harem.id}/catalog?${query}`, () =>
    Response.json({
      characters: page,
      total,
      claimed: page.filter(({ owner }) => owner !== null).length,
      genders: [
        { gender: "female", total: total - males, claimed: 1 },
        { gender: "male", total: males, claimed: 0 },
        { gender: "other", total: 0, claimed: 0 },
      ],
    }),
  );
}

describe("catalog", () => {
  const ram: CatalogCharacter = {
    id: "1",
    name: "Ram",
    uniqueName: "Ram",
    series: "Re:Zero",
    imageUrl: "https://mudae.net/uploads/1/a.png",
    owner: { id: rem.id, displayName: rem.displayName, avatarUrl: rem.avatarUrl },
    kakera: 900,
    kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
  };
  const emilia: CatalogCharacter = {
    ...ram,
    id: "2",
    name: "Emilia",
    uniqueName: "Emilia",
    owner: null,
    kakera: null,
    kakeraUpdatedAt: null,
  };

  beforeEach(() => {
    vi.stubGlobal("scrollTo", vi.fn());
    onCatalog("order=asc&page=1&pageSize=60", [ram, emilia], 125);
  });

  it("opens from the sidebar, which marks its tab", async () => {
    const router = renderApp(`/servers/${harem.id}/collection`);

    fireEvent.click(await screen.findByRole("link", { name: "Catalog" }));

    await screen.findByRole("heading", { name: "Catalog", level: 1 });
    expect(router.state.location.pathname).toBe(`/servers/${harem.id}/catalog`);
    expect(screen.getByRole("link", { name: "Catalog" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Collection" }).hasAttribute("aria-current")).toBe(
      false,
    );
  });

  it("grays out only the characters no one in the server claimed", async () => {
    renderApp(`/servers/${harem.id}/catalog`);

    const unclaimed = (await screen.findByText("Emilia")).closest(".character-card");
    const claimed = screen.getByText("Ram").closest(".character-card");

    expect(unclaimed?.classList.contains("character-card--unclaimed")).toBe(true);
    expect(claimed?.classList.contains("character-card--unclaimed")).toBe(false);
    expect(screen.getByText("125 characters")).toBeTruthy();
  });

  it("tells how many of the total are claimed, for each gender too", async () => {
    renderApp(`/servers/${harem.id}/catalog`);

    const total = await screen.findByRole("button", { name: "125 characters" });

    expect(tipRows(total)).toEqual([
      ["All", "125", "1", "0.8%"],
      ["Female", "100", "1", "1%"],
      ["Male", "25", "0", "0%"],
    ]);
  });

  it("shows whose each claimed character is, by their initial if the avatar is gone", async () => {
    renderApp(`/servers/${harem.id}/catalog`);

    const badge = (await screen.findByText("Owned by Rem")).parentElement;
    const avatar = badge?.querySelector("img");
    expect(avatar?.getAttribute("src")).toBe(rem.avatarUrl);
    expect(screen.getAllByText(/^Owned by/)).toHaveLength(1);

    if (avatar) {
      fireEvent.error(avatar);
    }
    expect(badge?.querySelector("img")).toBeNull();
    expect(badge?.textContent).toContain("R");
  });

  it("turns the page", async () => {
    onCatalog("order=asc&page=2&pageSize=60", [{ ...emilia, id: "3", name: "Beatrice" }], 125);
    renderApp(`/servers/${harem.id}/catalog`);

    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));

    await screen.findByText("Beatrice");
    expect(cardNames("Catalog")).toEqual(["Beatrice"]);
    expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("searches from the first page, and clears a search that matches nothing", async () => {
    onCatalog("order=asc&page=2&pageSize=60", [ram], 125);
    onCatalog("search=zzz&order=asc&page=1&pageSize=60", []);
    renderApp(`/servers/${harem.id}/catalog`);
    fireEvent.click(await screen.findByRole("button", { name: "Page 2" }));

    fireEvent.change(screen.getByRole("searchbox", { name: /^Search/ }), {
      target: { value: "zzz " },
    });
    await screen.findByText("No characters match.");
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));

    await screen.findByText("Emilia");
  });

  it("only shows the series picked, until they are taken off", async () => {
    routes.set("GET /api/catalog/series?search=zero", () =>
      Response.json({ series: [{ series: "Re:Zero", count: 2 }], total: 60 }),
    );
    onCatalog("order=asc&page=1&pageSize=60&series=Re%3AZero", [emilia]);
    renderApp(`/servers/${harem.id}/catalog`);

    const section = await openFilters("Series");
    expect(within(section).getByText("The series you use most will show up here.")).toBeTruthy();
    expect(within(section).queryByRole("checkbox")).toBeNull();
    const find = within(section).getByRole("searchbox", { name: "Find a series" });
    fireEvent.change(find, { target: { value: "zero" } });
    fireEvent.click(await within(section).findByRole("checkbox", { name: /Re:Zero/ }));

    await screen.findByText("1 character");
    expect(within(section).getByText("59 more, search to find them")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop filtering by Re:Zero" }));
    await screen.findByText("125 characters");

    fireEvent.change(find, { target: { value: "" } });
    const used = within(section).getByRole("list", { name: "Series you use most" });
    expect(within(used).getByRole("checkbox", { name: "Re:Zero" })).toBeTruthy();
  });

  it("only shows the characters claimed, or not, until the filters are cleared", async () => {
    onCatalog("order=asc&page=1&pageSize=60&claimed=yes", [ram]);
    onCatalog("order=asc&page=1&pageSize=60&claimed=no", []);
    renderApp(`/servers/${harem.id}/catalog`);

    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("radio", { name: "Claimed" }));
    await screen.findByText("1 character");
    expect(screen.getByRole("button", { name: "Filters, only claimed" })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Unclaimed" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clear search and filters" }));
    await screen.findByText("125 characters");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "All" }).checked).toBe(true);
  });

  it("hides the genders unticked", async () => {
    onCatalog("order=asc&page=1&pageSize=60&hideGender=male", [ram, emilia]);
    onCatalog("order=asc&page=1&pageSize=60&hideGender=male&hideGender=other", [ram]);
    renderApp(`/servers/${harem.id}/catalog`);

    const section = await openFilters("Gender");
    fireEvent.click(within(section).getByRole("checkbox", { name: "Male" }));
    await screen.findByText("2 characters");
    fireEvent.click(within(section).getByRole("checkbox", { name: "Other" }));

    await screen.findByText("1 character");
    expect(screen.getByRole("button", { name: "Filters, male and other hidden" })).toBeTruthy();
  });

  it("sorts by owner, from A to Z", async () => {
    onCatalog("sort=owner&order=asc&page=1&pageSize=60", [ram]);
    renderApp(`/servers/${harem.id}/catalog`);

    fireEvent.click(await screen.findByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Owner" }));

    await screen.findByText("1 character");
    expect(screen.getByRole("button", { name: "Sort: Owner, a to z" })).toBeTruthy();
  });

  it("shows the viewer's own characters until told not to", async () => {
    onCatalog("order=asc&page=1&pageSize=60&mine=hide", [emilia]);
    onCatalog("order=asc&page=1&pageSize=60&claimed=no", [emilia], 2);
    renderApp(`/servers/${harem.id}/catalog`);

    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
    const mine = screen.getByRole<HTMLInputElement>("checkbox", { name: "Claimed by me" });
    expect(mine.checked).toBe(true);

    fireEvent.click(mine);
    await screen.findByText("1 character");
    expect(screen.getByRole("button", { name: "Filters, without yours" })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Unclaimed" }));
    await screen.findByText("2 characters");
    expect(mine.disabled).toBe(true);
  });

  it("loads more of the small cards at a time", async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ cardSize: 0 }));
    onCatalog("order=asc&page=1&pageSize=84", [ram], 125);
    renderApp(`/servers/${harem.id}/catalog`);

    await screen.findByText("Ram");
    expect(screen.getByRole("button", { name: "Page 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Page 3" })).toBeNull();
  });

  it("sorts by kakera, the highest first until turned around", async () => {
    onCatalog("sort=kakera&order=desc&page=1&pageSize=60", [ram, emilia]);
    onCatalog("sort=kakera&order=asc&page=1&pageSize=60", [emilia]);
    renderApp(`/servers/${harem.id}/catalog`);

    fireEvent.click(await screen.findByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Kakera" }));
    await screen.findByText("2 characters");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Least first" }));

    await screen.findByText("1 character");
  });

  it("offers to try again when a page could not be loaded", async () => {
    renderApp(`/servers/${harem.id}/catalog`);
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    await screen.findByText("The characters couldn’t be loaded.");
    onCatalog("order=asc&page=2&pageSize=60", [{ ...emilia, name: "Beatrice" }], 125);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByText("Beatrice");
  });
});

describe("unknown pages", () => {
  it("shows a 404 page", async () => {
    loggedOut();
    renderApp("/nope");

    expect(await screen.findByRole("heading", { name: "This page wandered off" })).toBeTruthy();
  });
});
