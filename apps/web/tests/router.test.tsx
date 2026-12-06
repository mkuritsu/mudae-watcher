import type { CollectionCharacter, Guild, Sync, User } from "@mudae-watcher/api-contract";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAppRouter } from "../src/router.tsx";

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
    series: "Some Series",
    claimedAt: "2026-12-05T12:00:00.000Z",
    imageUrl: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png",
  },
  {
    id: "1234567",
    name: "Another Character",
    series: "Another Series",
    claimedAt: "2026-12-04T12:00:00.000Z",
    imageUrl: null,
  },
];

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
    act(() => {
      this.dispatchEvent(
        new MessageEvent("message", { data: JSON.stringify({ type: "syncs", syncs }) }),
      );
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
  kind: "harem",
  userId: user.id,
  requestedBy: user.id,
  startedAt: "2026-12-06T12:00:00.000Z",
} as const;

beforeEach(() => {
  requests = [];
  bodies = new Map();
  FakeSocket.instances.length = 0;
  vi.stubGlobal("WebSocket", FakeSocket);
  routes = new Map([
    ["GET /api/me", () => Response.json({ user })],
    ["GET /api/guilds", () => Response.json({ guilds: [harem, kakera, books] })],
    [`GET /api/guilds/${harem.id}/collection`, () => Response.json({ characters })],
    [`GET /api/guilds/${kakera.id}/collection`, () => Response.json({ characters: [] })],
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

function cardNames() {
  const collection = screen.queryByRole("region", { name: "Your collection" });
  if (!collection) {
    return [];
  }
  return Array.from(
    collection.querySelectorAll(".character-card__name"),
    (name) => name.textContent,
  );
}

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  return router;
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
});

describe("dashboard", () => {
  it("keeps visitors out", async () => {
    loggedOut();
    const router = renderApp("/dashboard");

    await screen.findByRole("link", { name: "Continue with Discord" });
    expect(router.state.location.pathname).toBe("/");
    expect(screen.queryByRole("heading", { name: "Your servers" })).toBeNull();
  });

  it("shows the logged-in user", async () => {
    renderApp("/dashboard");

    const banner = within(await screen.findByRole("banner"));
    const account = banner.getByRole("button", { name: "Nelly" });
    expect(account.getAttribute("aria-haspopup")).toBe("menu");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens an account menu with settings and log out", async () => {
    renderApp("/dashboard");

    const account = await screen.findByRole("button", { name: "Nelly" });
    fireEvent.click(account);

    const menu = within(screen.getByRole("menu", { name: "Account" }));
    expect(menu.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Settings",
      "Log out",
    ]);
    expect(account.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(menu.getByRole("menuitem", { name: "Settings" }));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "ArrowDown" });
    expect(document.activeElement).toBe(menu.getByRole("menuitem", { name: "Log out" }));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(account);
  });

  it("closes the account menu on an outside click or on Settings", async () => {
    renderApp("/dashboard");

    const account = await screen.findByRole("button", { name: "Nelly" });
    fireEvent.click(account);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(account);
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(requests).not.toContain("POST /api/auth/logout");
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
      `/servers/${harem.id}`,
      `/servers/${kakera.id}`,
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

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    expect(router.state.location.pathname).toBe(`/servers/${harem.id}`);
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

    fireEvent.click(await screen.findByRole("button", { name: "Nelly" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));

    await screen.findByRole("link", { name: "Continue with Discord" });
    expect(requests).toContain("POST /api/auth/logout");
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("server page", () => {
  it("shows the user's collection in a watched server", async () => {
    renderApp(`/servers/${harem.id}`);

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    const collection = screen.getByRole("region", { name: "Your collection" });
    expect(within(collection).getByText("2 characters")).toBeTruthy();
    const cards = within(collection).getAllByRole("listitem");
    expect(cards.map((card) => card.textContent)).toEqual([
      "Some CharacterSome Series",
      "Another CharacterAnother Series",
    ]);
    expect(screen.getByRole("link", { name: /All servers/ }).getAttribute("href")).toBe(
      "/dashboard",
    );
  });

  it("shows a character's stored image, without sending a referrer", async () => {
    renderApp(`/servers/${harem.id}`);

    const collection = await screen.findByRole("region", { name: "Your collection" });
    const [stored, placeholder] = Array.from(collection.querySelectorAll("img"));
    expect(stored?.getAttribute("src")).toBe(characters[0]?.imageUrl);
    expect(stored?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(placeholder?.getAttribute("src")).not.toContain("mudae.net");
  });

  it("searches characters and series in one box, keeping the search in the URL", async () => {
    const router = renderApp(`/servers/${harem.id}`);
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
    expect(router.state.location.search).toMatchObject({ q: "anothr" });

    fireEvent.change(search, { target: { value: "some series" } });

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character"]);
    });
  });

  it("opens the search box when the URL has a search", async () => {
    renderApp(`/servers/${harem.id}?q=anothr`);

    const toggle = await screen.findByRole("button", { name: "Search characters or series" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(cardNames()).toEqual(["Another Character"]);
  });

  it("folds an empty search back into its icon on Escape", async () => {
    renderApp(`/servers/${harem.id}`);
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

  it("sorts by name, series or claim date, either way round, from one menu", async () => {
    renderApp(`/servers/${harem.id}`);
    const trigger = await screen.findByRole("button", { name: "Sort: Claim date, newest first" });
    expect(cardNames()).toEqual(["Some Character", "Another Character"]);

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Sort" });
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Name" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character", "Some Character"]);
    });

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Z to A" }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Some Character", "Another Character"]);
    });
    expect(
      within(menu).getByRole("menuitemradio", { name: "Z to A" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Sort: Name, z to a" })).toBeTruthy();

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Sort" })).toBeNull();
  });

  it("restores the sort from the URL", async () => {
    renderApp(`/servers/${harem.id}?sort=claimed&order=asc`);

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    expect(cardNames()).toEqual(["Another Character", "Some Character"]);
    expect(screen.getByRole("button", { name: "Sort: Claim date, oldest first" })).toBeTruthy();
  });

  it("enables every series by default and lets each one be turned off", async () => {
    const router = renderApp(`/servers/${harem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Series" }));
    const panel = screen.getByRole("dialog", { name: "Filter by series" });
    const someSeries = within(panel).getByRole<HTMLInputElement>("checkbox", {
      name: /Some Series/,
    });
    expect(someSeries.checked).toBe(true);

    fireEvent.click(someSeries);
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(someSeries.checked).toBe(false);
    expect(router.state.location.search).toMatchObject({ hide: ["Some Series"] });
    expect(screen.getByRole("button", { name: "Series, 1 hidden" })).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Enable all" }));
    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
  });

  it("disables every series, then shows only the ones turned back on", async () => {
    const router = renderApp(`/servers/${harem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Series" }));
    const panel = screen.getByRole("dialog", { name: "Filter by series" });

    fireEvent.click(within(panel).getByRole("button", { name: "Disable all" }));
    await screen.findByRole("button", { name: "Clear search and filters" });
    expect(within(panel).getByText("0 of 2 shown")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("checkbox", { name: /Another Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(router.state.location.search).toMatchObject({ hide: ["Some Series"] });
  });

  it("offers to clear a search that matches nothing", async () => {
    renderApp(`/servers/${harem.id}?q=zzzzzz`);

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
    renderApp(`/servers/${harem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Claim date, newest first" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Name" }));
    await screen.findByRole("button", { name: "Sort: Name, a to z" });
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Some Series/ }));
    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    cleanup();

    const router = renderApp(`/servers/${harem.id}`);

    await vi.waitFor(() => {
      expect(cardNames()).toEqual(["Another Character"]);
    });
    expect(router.state.location.search).toEqual({ sort: "name", hide: ["Some Series"] });
    expect(screen.getByRole("button", { name: "Sort: Name, a to z" })).toBeTruthy();
  });

  it("opens a server from the dashboard with its saved view", async () => {
    localStorage.setItem("mudae-watcher:collection-sort", JSON.stringify({ sort: "name" }));
    const router = renderApp("/dashboard");

    fireEvent.click(await screen.findByRole("link", { name: "Harem Enjoyers" }));

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    expect(router.state.location.search).toEqual({ sort: "name" });
    expect(cardNames()).toEqual(["Another Character", "Some Character"]);
  });

  it("forgets the series filters once every series is enabled again", async () => {
    const saved = `mudae-watcher:collection-series:${harem.id}`;
    localStorage.setItem(saved, JSON.stringify({ hide: ["Some Series"] }));
    renderApp(`/servers/${harem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Series, 1 hidden" }));

    fireEvent.click(screen.getByRole("button", { name: "Enable all" }));

    await vi.waitFor(() => {
      expect(cardNames()).toHaveLength(2);
    });
    expect(localStorage.getItem(saved)).toBeNull();
  });

  it("lets a link with its own view override the saved one", async () => {
    localStorage.setItem("mudae-watcher:collection-sort", JSON.stringify({ sort: "name" }));
    const router = renderApp(`/servers/${harem.id}?sort=claimed&order=asc`);

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    expect(router.state.location.search).toEqual({ sort: "claimed", order: "asc" });
  });

  it("explains an empty collection", async () => {
    renderApp(`/servers/${kakera.id}`);

    expect(
      await screen.findByRole("heading", { name: "You haven’t claimed anyone here yet" }),
    ).toBeTruthy();
  });

  it("does not load a collection for an unwatched server", async () => {
    renderApp(`/servers/${books.id}`);

    await screen.findByRole("heading", { name: "Mudae Watcher isn’t in this server yet" });
    expect(requests.some((request) => request.includes("/collection"))).toBe(false);
  });

  it("explains that an unwatched server has no data", async () => {
    renderApp(`/servers/${books.id}`);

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
    renderApp(`/servers/${harem.id}`);

    const socket = await syncSocket();

    expect(new URL(socket.url).pathname).toBe(`/api/guilds/${harem.id}/syncs/socket`);
    expect(new URL(socket.url).protocol).toBe("ws:");
  });

  it("starts a sync", async () => {
    routes.set(`POST /api/guilds/${harem.id}/syncs`, () =>
      Response.json(
        { sync: { ...sync, status: "waiting", expiresAt: "2026-12-06T12:05:00.000Z" } },
        { status: 201 },
      ),
    );
    renderApp(`/servers/${harem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));

    await vi.waitFor(() => {
      expect(requests).toContain(`POST /api/guilds/${harem.id}/syncs`);
    });
  });

  it("explains why a sync could not start", async () => {
    routes.set(`POST /api/guilds/${harem.id}/syncs`, () =>
      Response.json({ error: "A sync of this collection is already running" }, { status: 409 }),
    );
    renderApp(`/servers/${harem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Sync with Mudae" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "A sync of this collection is already running",
    );
  });

  it("follows a sync step by step, and allows one at a time", async () => {
    renderApp(`/servers/${harem.id}`);
    const socket = await syncSocket();
    const button = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Sync with Mudae",
    });

    socket.receive([{ ...sync, status: "waiting", expiresAt: "2026-12-06T12:05:00.000Z" }]);
    expect(await screen.findByRole("heading", { name: "Send $mm in Discord" })).toBeTruthy();
    expect(button.disabled).toBe(true);

    socket.receive([
      {
        ...sync,
        status: "reading",
        expiresAt: "2026-12-06T12:05:00.000Z",
        pagesRead: 2,
        pageCount: 5,
      },
    ]);
    expect(await screen.findByText("Page 2 of 5 read. Keep going to the last one.")).toBeTruthy();

    socket.receive([{ ...sync, status: "resolving", resolved: 3, total: 40, pausedUntil: null }]);
    expect(await screen.findByText("3 of 40 characters found on mudae.net.")).toBeTruthy();
  });

  it("cancels a sync that waits for a $mm", async () => {
    routes.set(
      `DELETE /api/guilds/${harem.id}/syncs/current`,
      () => new Response(null, { status: 204 }),
    );
    renderApp(`/servers/${harem.id}`);
    const socket = await syncSocket();
    socket.receive([{ ...sync, status: "waiting", expiresAt: "2026-12-06T12:05:00.000Z" }]);

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await vi.waitFor(() => {
      expect(requests).toContain(`DELETE /api/guilds/${harem.id}/syncs/current`);
    });
  });

  it("refreshes the collection once a sync is done, and lets the result be dismissed", async () => {
    renderApp(`/servers/${harem.id}`);
    const socket = await syncSocket();
    await screen.findByRole("region", { name: "Your collection" });

    socket.receive([{ ...sync, status: "done", added: 2, removed: 1, total: 2 }]);

    expect(await screen.findByRole("heading", { name: "Collection synced" })).toBeTruthy();
    await vi.waitFor(() => {
      expect(
        requests.filter((request) => request === `GET /api/guilds/${harem.id}/collection`),
      ).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("heading", { name: "Collection synced" })).toBeNull();
  });

  it("lists the names mudae.net doesn’t know", async () => {
    renderApp(`/servers/${harem.id}`);
    const socket = await syncSocket();

    socket.receive([
      { ...sync, status: "failed", reason: "not-found", names: ["Nobody"], nameCount: 1 },
    ]);

    expect(
      await screen.findByText(
        "mudae.net has no character named Nobody. Your collection didn’t change.",
      ),
    ).toBeTruthy();
  });

  it("only offers to add characters to those who manage the server", async () => {
    renderApp(`/servers/${harem.id}`);

    await screen.findByRole("button", { name: "Sync with Mudae" });
    expect(screen.queryByRole("button", { name: "Add characters" })).toBeNull();
  });

  it("adds characters to a member's collection", async () => {
    const managed = { ...harem, canManage: true };
    const member = {
      id: "900000000000000009",
      username: "someone",
      displayName: "Someone",
      avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
    };
    routes.set("GET /api/guilds", () => Response.json({ guilds: [managed, kakera, books] }));
    routes.set(`GET /api/guilds/${harem.id}/members`, () => Response.json({ members: [member] }));
    routes.set(`POST /api/guilds/${harem.id}/imports`, () =>
      Response.json(
        {
          sync: {
            ...sync,
            kind: "list",
            userId: member.id,
            status: "resolving",
            resolved: 0,
            total: 2,
            pausedUntil: null,
          },
        },
        { status: 201 },
      ),
    );
    renderApp(`/servers/${harem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Add characters" }));
    const dialog = await screen.findByRole("dialog", { name: "Add characters" });
    const collection = within(dialog).getByRole("combobox", { name: "Collection" });
    await within(collection).findByRole("option", { name: "Someone" });
    fireEvent.change(collection, { target: { value: member.id } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: /Characters/ }), {
      target: { value: "Rem\n\n rem \nEmilia\n" },
    });
    expect(within(dialog).getByText("2 characters")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 2" }));

    await vi.waitFor(() => {
      expect(bodies.get(`POST /api/guilds/${harem.id}/imports`)).toEqual({
        userId: member.id,
        names: ["Rem", "Emilia"],
      });
    });
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

describe("unknown pages", () => {
  it("shows a 404 page", async () => {
    loggedOut();
    renderApp("/nope");

    expect(await screen.findByRole("heading", { name: "This page wandered off" })).toBeTruthy();
  });
});
