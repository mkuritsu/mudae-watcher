import type { Guild, User } from "@mudae-watcher/api-contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createRoutes } from "../src/router.tsx";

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
};
const kakera: Guild = {
  id: "200000000000000002",
  name: "Kakera Lounge",
  iconUrl: "https://cdn.discordapp.com/icons/200000000000000002/abc.webp?size=256",
  registered: true,
};
const books: Guild = {
  id: "300000000000000003",
  name: "Book Club",
  iconUrl: null,
  registered: false,
};

type Handler = () => Response;

let routes: Map<string, Handler>;
let requests: Array<string>;

beforeEach(() => {
  requests = [];
  routes = new Map([
    ["GET /api/me", () => Response.json({ user })],
    ["GET /api/guilds", () => Response.json({ guilds: [harem, kakera, books] })],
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
    const handler = routes.get(key);
    return Promise.resolve(
      handler ? handler() : Response.json({ error: "Not found" }, { status: 404 }),
    );
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function loggedOut() {
  routes.set("GET /api/me", () => Response.json({ error: "Not logged in" }, { status: 401 }));
}

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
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
  it("shows a watched server", async () => {
    renderApp(`/servers/${harem.id}`);

    await screen.findByRole("heading", { name: "Harem Enjoyers", level: 1 });
    expect(screen.getByText("Watching")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Collections are on their way" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /All servers/ }).getAttribute("href")).toBe(
      "/dashboard",
    );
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

describe("unknown pages", () => {
  it("shows a 404 page", async () => {
    loggedOut();
    renderApp("/nope");

    expect(await screen.findByRole("heading", { name: "This page wandered off" })).toBeTruthy();
  });
});
