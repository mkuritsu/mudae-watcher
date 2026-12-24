import type {
  CollectionCharacter,
  Guild,
  Member,
  RoomEvent,
  Trade,
  TradeCharacter,
  TradingRoom,
  User,
} from "@mudae-watcher/api-contract";
import { RoomCommand } from "@mudae-watcher/api-contract";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LATEST_VERSION } from "../src/changelog/read-version.ts";
import { createAppRouter } from "../src/router.tsx";

const avatarUrl = "https://cdn.discordapp.com/embed/avatars/0.png";
const nellyAvatar = "https://cdn.discordapp.com/embed/avatars/1.png";
const nelly: User = {
  id: "801",
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: nellyAvatar,
};
const rem: Member = {
  id: "902",
  username: "rem",
  displayName: "Rem",
  avatarUrl,
  characterCount: 1,
};
const guild: Guild = {
  id: "1001",
  name: "Harem Enjoyers",
  iconUrl: null,
  registered: true,
  canManage: false,
};

function traded(id: string, name: string, kakera: number | null): TradeCharacter {
  const imageUrl = `https://mudae.net/uploads/${id}/cover.png`;
  return { id, name, uniqueName: name, series: "Re:Zero", imageUrl, kakera };
}

function collected(character: TradeCharacter): CollectionCharacter {
  return {
    ...character,
    gender: "female",
    claimedAt: "2026-12-05T12:00:00.000Z",
    kakeraUpdatedAt: null,
  };
}

const emilia = traded("1", "Emilia", 345);
const beatrice = traded("2", "Beatrice", 55);
const ram = traded("3", "Ram", 120);

const trade: Trade = {
  id: "trade-1",
  kind: "offline",
  proposer: { person: nelly, characters: [emilia, beatrice] },
  partner: {
    person: { id: rem.id, username: rem.username, displayName: rem.displayName, avatarUrl },
    characters: [ram],
  },
  createdAt: "2026-12-24T12:00:00.000Z",
  expiresAt: "2027-01-23T12:00:00.000Z",
  completedAt: null,
  cancelled: null,
  announcement: "sent",
};

const room: TradingRoom = {
  id: "room-1",
  proposer: { person: nelly, characters: [], accepted: false, online: true },
  partner: { ...trade.partner, characters: [], accepted: false, online: false },
  revision: 0,
  tradeInMs: null,
  createdAt: trade.createdAt,
  expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  announcement: "sent",
};

const base = `/api/guilds/${guild.id}`;
const page = `/servers/${guild.id}/trading`;

let routes: Map<string, () => Response>;
let bodies: Map<string, unknown>;

class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static readonly instances: Array<FakeSocket> = [];
  readonly readyState = FakeSocket.OPEN;
  readonly url: string;
  readonly sent: Array<RoomCommand> = [];

  constructor(url: string) {
    super();
    this.url = url;
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(RoomCommand.parse(JSON.parse(data)));
  }

  close() {
    this.dispatchEvent(new Event("close"));
  }

  receive(event: RoomEvent) {
    act(() => {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) }));
    });
  }
}

function onScreen(...matching: Array<string>) {
  vi.stubGlobal("matchMedia", (query: string) =>
    Object.assign(new EventTarget(), { matches: matching.includes(query) }),
  );
}

function manage() {
  routes.set("GET /api/guilds", () => Response.json({ guilds: [{ ...guild, canManage: true }] }));
}

function listed(trades: Array<Trade>, rooms: Array<TradingRoom> = []) {
  routes.set(`GET ${base}/trades`, () => Response.json({ trades, rooms, channel: null }));
}

beforeEach(() => {
  localStorage.setItem("mudae-watcher:changelog", String(LATEST_VERSION));
  bodies = new Map();
  FakeSocket.instances.length = 0;
  vi.stubGlobal("WebSocket", FakeSocket);
  onScreen();
  routes = new Map([
    ["GET /api/me", () => Response.json({ user: nelly })],
    ["GET /api/guilds", () => Response.json({ guilds: [guild] })],
    [`GET ${base}/members`, () => Response.json({ members: [rem] })],
    [
      `GET ${base}/members/${nelly.id}/collection`,
      () => Response.json({ characters: [emilia, beatrice].map(collected) }),
    ],
    [
      `GET ${base}/members/${rem.id}/collection`,
      () => Response.json({ characters: [collected(ram)] }),
    ],
    [`GET ${base}/trades/${trade.id}`, () => Response.json({ trade })],
    [`GET ${base}/trading-rooms/${room.id}`, () => Response.json({ room })],
  ]);
  listed([]);
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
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
  sessionStorage.clear();
});

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  return router;
}

function button(name: string) {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

describe("trading tab", () => {
  it("is in the sidebar and invites to a first trade", async () => {
    renderApp(`/servers/${guild.id}/collection`);

    fireEvent.click(await screen.findByRole("link", { name: "Trading" }));

    await screen.findByText("No trades yet");
    expect(screen.getByRole("link", { name: "Trading" }).getAttribute("aria-current")).toBe("page");
  });

  it("lists the rooms open now, then the trades by how they stand", async () => {
    const at = "2026-12-24T13:00:00.000Z";
    const completed = { ...trade, id: "trade-2", completedAt: at };
    const cancelled = { ...trade, id: "trade-3", cancelled: { at, userId: rem.id } };
    listed([trade, completed, cancelled], [room]);
    renderApp(page);

    const live = await screen.findByRole("region", { name: "Happening now" });
    expect(within(live).getByRole("link").getAttribute("href")).toBe(`${page}/rooms/${room.id}`);
    const open = screen.getByRole("region", { name: "Open trades" });
    expect(within(open).getByRole("link").getAttribute("href")).toBe(`${page}/${trade.id}`);
    expect(open.textContent).toContain("400");
    const done = screen.getByRole("region", { name: "Completed" });
    expect(within(done).getByRole("link").getAttribute("href")).toBe(`${page}/trade-2`);
    const off = screen.getByRole("region", { name: "Cancelled" });
    expect(within(off).getByRole("link").getAttribute("href")).toBe(`${page}/trade-3`);
  });

  it("only sends admins to choose a trade channel, while there is none", async () => {
    renderApp(page);
    await screen.findByText(/An admin can choose one/);
    cleanup();

    manage();
    renderApp(page);
    const link = await screen.findByRole("link", { name: "Choose one in Server Config" });
    expect(link.getAttribute("href")).toBe(`/servers/${guild.id}/config`);
    expect(screen.queryByRole("button", { name: /^Trade channel/ })).toBeNull();
  });
});

describe("server config", () => {
  it("lets admins choose the channel trades are announced in", async () => {
    manage();
    const channel = { id: "55", name: "trades" };
    routes.set(`GET ${base}/trade-channel`, () => Response.json({ channel: null }));
    routes.set(`GET ${base}/trade-channels`, () => Response.json({ channels: [channel] }));
    routes.set(`PUT ${base}/trade-channel`, () => Response.json({ channel }));
    renderApp(page);
    fireEvent.click(await screen.findByRole("link", { name: "Server Config" }));

    fireEvent.click(await screen.findByRole("button", { name: "Trade channel: None" }));
    fireEvent.click(await screen.findByRole("button", { name: "#trades" }));

    await screen.findByRole("button", { name: "Trade channel: #trades" });
    expect(bodies.get(`PUT ${base}/trade-channel`)).toStrictEqual({ channelId: "55" });
  });

  it("lets admins choose a thread, told apart by its channel", async () => {
    manage();
    const thread = { id: "56", name: "Big trades", parentName: "trades" };
    routes.set(`GET ${base}/trade-channel`, () => Response.json({ channel: null }));
    routes.set(`GET ${base}/trade-channels`, () =>
      Response.json({ channels: [{ id: "55", name: "trades" }, thread] }),
    );
    routes.set(`PUT ${base}/trade-channel`, () => Response.json({ channel: thread }));
    renderApp(`/servers/${guild.id}/config`);

    fireEvent.click(await screen.findByRole("button", { name: "Trade channel: None" }));
    fireEvent.click(await screen.findByRole("button", { name: "Big trades in #trades" }));

    await screen.findByRole("button", { name: "Trade channel: Big trades in #trades" });
    expect(bodies.get(`PUT ${base}/trade-channel`)).toStrictEqual({ channelId: "56" });
  });

  it("is out of reach for everyone else", async () => {
    const router = renderApp(`/servers/${guild.id}/config`);

    await screen.findByRole("heading", { name: "Your collection" });
    expect(router.state.location.pathname).toBe(`/servers/${guild.id}/collection`);
    expect(screen.queryByRole("link", { name: "Server Config" })).toBeNull();
  });
});

describe("new trade dialog", () => {
  const subaru: Member = { ...rem, id: "903", displayName: "Subaru", characterCount: 90 };

  async function open() {
    routes.set(`GET ${base}/members`, () => Response.json({ members: [rem, subaru] }));
    renderApp(page);
    fireEvent.click(await screen.findByRole("button", { name: "New trade" }));
  }

  it("asks for the kind of trade first, then who with", async () => {
    await open();
    expect(screen.queryByRole("radiogroup", { name: "Trade with" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Trade offer/ }));
    expect(button("Trade with Subaru")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Rem/ }));
    expect(button("Trade with Rem")).toBeTruthy();

    fireEvent.click(button("Back"));
    fireEvent.click(screen.getByRole("button", { name: /^Live trading/ }));
    expect(button("Open a room with Subaru")).toBeTruthy();
  });

  it("goes round and round", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Trade offer/ }));

    fireEvent.click(button("Next"));
    expect(button("Trade with Rem")).toBeTruthy();
    fireEvent.click(button("Next"));
    expect(button("Trade with Subaru")).toBeTruthy();
    fireEvent.click(button("Previous"));
    expect(button("Trade with Rem")).toBeTruthy();
  });

  it("picks whoever a scroll brings to the middle", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Trade offer/ }));

    fireEvent.wheel(screen.getByRole("radiogroup", { name: "Trade with" }), { deltaY: 90 });

    await screen.findByRole("button", { name: "Trade with Rem" });
  });

  it("starts over when opened again", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Trade offer/ }));
    fireEvent.click(button("Close"));
    fireEvent.click(button("New trade"));

    expect(screen.getByRole("button", { name: /^Live trading/ })).toBeTruthy();
  });
});

function compareCollections() {
  const megumin = { ...traded("4", "Megumin", 300), series: "KonoSuba" };
  const aqua = { ...traded("5", "Aqua", 200), series: "KonoSuba" };
  const makoto = { ...traded("6", "Makoto", 150), series: "Persona 5" };
  routes.set(`GET ${base}/members/${nelly.id}/collection`, () =>
    Response.json({ characters: [beatrice, emilia, megumin].map(collected) }),
  );
  routes.set(`GET ${base}/members/${rem.id}/collection`, () =>
    Response.json({ characters: [ram, makoto, aqua].map(collected) }),
  );
}

function pickable() {
  return screen
    .getAllByRole("button", { name: /^Add / })
    .map((card) => card.getAttribute("aria-label"));
}

function showCollection(name: string) {
  fireEvent.click(screen.getByRole("radio", { name }));
}

describe("trade offers", () => {
  it("are put together from both collections and created", async () => {
    routes.set(`POST ${base}/trades`, () => Response.json({ trade }, { status: 201 }));
    const router = renderApp(page);
    fireEvent.click(await screen.findByRole("button", { name: "New trade" }));
    fireEvent.click(screen.getByRole("button", { name: /^Trade offer/ }));
    fireEvent.click(button("Trade with Rem"));

    fireEvent.click(await screen.findByRole("button", { name: "Add Emilia" }));
    fireEvent.click(button("Add Beatrice"));
    expect(screen.getByRole("region", { name: "You give" }).textContent).toContain("400");
    expect(button("Create trade").disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Rem’s collection" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add Ram" }));
    fireEvent.click(button("Create trade"));

    await screen.findByRole("heading", { name: "Trade with Rem" });
    expect(router.state.location.pathname).toBe(`${page}/${trade.id}`);
    expect(bodies.get(`POST ${base}/trades`)).toStrictEqual({
      partnerId: rem.id,
      gives: [emilia.id, beatrice.id],
      wants: [ram.id],
    });
  });

  it("list the most kakera first, and keep the sort when switching collections", async () => {
    compareCollections();
    renderApp(`${page}/new?partner=${rem.id}`);

    await screen.findByRole("button", { name: "Sort: Kakera, most first" });
    expect(pickable()).toStrictEqual(["Add Emilia", "Add Megumin", "Add Beatrice"]);
    fireEvent.click(button("Sort: Kakera, most first"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Name" }));
    showCollection("Rem’s collection");

    expect(button("Sort: Name, a to z")).toBeTruthy();
    expect(pickable()).toStrictEqual(["Add Aqua", "Add Makoto", "Add Ram"]);
    showCollection("Your collection");
    expect(pickable()).toStrictEqual(["Add Beatrice", "Add Emilia", "Add Megumin"]);
  });

  it("keep the filters of both collections when switching", async () => {
    compareCollections();
    renderApp(`${page}/new?partner=${rem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Find a series" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Re:Zero/ }));
    showCollection("Rem’s collection");
    expect(pickable()).toStrictEqual(["Add Aqua", "Add Makoto"]);

    fireEvent.click(button("Filters, 1 series hidden"));
    fireEvent.click(screen.getByRole("checkbox", { name: /Persona 5/ }));
    expect(pickable()).toStrictEqual(["Add Aqua"]);
    showCollection("Your collection");
    expect(pickable()).toStrictEqual(["Add Megumin"]);

    fireEvent.click(button("Filters, 1 series hidden"));
    fireEvent.click(button("Enable all"));
    showCollection("Rem’s collection");
    expect(pickable()).toStrictEqual(["Add Aqua", "Add Ram"]);
  });

  it("keep a kakera range that reaches past the other collection's values", async () => {
    compareCollections();
    renderApp(`${page}/new?partner=${rem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
    const max = screen.getByRole("textbox", { name: "Max" });
    fireEvent.change(max, { target: { value: "320" } });
    fireEvent.blur(max);
    expect(pickable()).toStrictEqual(["Add Megumin", "Add Beatrice"]);
    showCollection("Rem’s collection");
    fireEvent.click(button("Filters, kakera ≤ 320"));
    fireEvent.click(button("Filters, kakera ≤ 320"));
    showCollection("Your collection");

    expect(pickable()).toStrictEqual(["Add Megumin", "Add Beatrice"]);
  });

  it("go back to the list without someone to trade with", async () => {
    const router = renderApp(`${page}/new?partner=12345`);

    await screen.findByText("No trades yet");
    expect(router.state.location.pathname).toBe(page);
  });

  it("drop the characters that changed hands when creating one fails", async () => {
    routes.set(`POST ${base}/trades`, () =>
      Response.json({ error: "Someone changed hands" }, { status: 409 }),
    );
    renderApp(`${page}/new?partner=${rem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Add Emilia" }));
    fireEvent.click(button("Add Beatrice"));
    fireEvent.click(screen.getByRole("radio", { name: "Rem’s collection" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add Ram" }));
    routes.set(`GET ${base}/members/${nelly.id}/collection`, () =>
      Response.json({ characters: [collected(beatrice)] }),
    );
    fireEvent.click(button("Create trade"));

    expect((await screen.findByRole("alert")).textContent).toBe("Someone changed hands");
    const gives = screen.getByRole("region", { name: "You give" });
    await waitFor(() => {
      expect(within(gives).queryByRole("button", { name: "Remove Emilia" })).toBeNull();
    });
    expect(within(gives).getByRole("button", { name: "Remove Beatrice" })).toBeTruthy();
  });
});

describe("trade offers on a small screen", () => {
  beforeEach(() => {
    onScreen("(max-width: 1080px)", "(pointer: coarse)");
  });

  it("pick several characters from a sheet that stays open", async () => {
    renderApp(`${page}/new?partner=${rem.id}`);
    const add = await screen.findByRole("button", { name: "Add from your collection" });
    expect(screen.queryByRole("button", { name: "Add Emilia" })).toBeNull();

    fireEvent.click(add);
    const sheet = within(screen.getByRole("dialog", { name: "Your collection" }));
    expect(sheet.queryByRole("button", { name: "Add Ram" })).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: "Add Emilia" }));
    fireEvent.click(sheet.getByRole("button", { name: "Add Beatrice" }));
    expect(sheet.getByRole("status").textContent).toBe("2 characters in the trade");
    fireEvent.click(sheet.getByRole("button", { name: "Done" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    const gives = within(screen.getByRole("region", { name: "You give" }));
    expect(gives.getByRole("button", { name: "Remove Emilia" })).toBeTruthy();
    expect(gives.getByRole("button", { name: "Remove Beatrice" })).toBeTruthy();
  });

  it("open the other person's collection from their offer", async () => {
    renderApp(`${page}/new?partner=${rem.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Add from Rem’s collection" }));

    const sheet = within(screen.getByRole("dialog", { name: "Rem’s collection" }));
    expect(sheet.getByRole("button", { name: "Add Ram" })).toBeTruthy();
    expect(sheet.queryByRole("button", { name: "Add Emilia" })).toBeNull();
  });

  it("leave the keyboard closed until a search field is tapped", async () => {
    renderApp(`${page}/new?partner=${rem.id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Add from your collection" }));

    fireEvent.click(button("Filters"));

    const find = screen.getByRole("searchbox", { name: "Find a series" });
    expect(document.activeElement).not.toBe(find);
  });
});

describe("a trade's page", () => {
  it("shows both offers, and leaves the commands to the bot", async () => {
    renderApp(`${page}/${trade.id}`);

    await screen.findByText(/^Deleted in/);
    expect(screen.queryByText(/ping/)).toBeNull();
    expect(screen.getByRole("region", { name: "You give" }).textContent).toContain("Emilia");
    expect(screen.queryByText(/\$trade/)).toBeNull();
  });

  it("offers its link when the partner could not be pinged", async () => {
    routes.set(`GET ${base}/trades/${trade.id}`, () =>
      Response.json({ trade: { ...trade, announcement: "no-channel" } }),
    );
    renderApp(`${page}/${trade.id}`);

    await screen.findByText(/Rem wasn’t pinged/);
    expect(button("Copy link")).toBeTruthy();
  });

  it("says when it was completed", async () => {
    routes.set(`GET ${base}/trades/${trade.id}`, () =>
      Response.json({ trade: { ...trade, completedAt: "2026-12-24T13:00:00.000Z" } }),
    );
    renderApp(`${page}/${trade.id}`);

    await screen.findByText(/^Completed/, { selector: ".trade-head__done" });
  });

  it("is cancelled after asking", async () => {
    const cancelled = { at: new Date().toISOString(), userId: nelly.id };
    routes.set(`POST ${base}/trades/${trade.id}/cancel`, () =>
      Response.json({ trade: { ...trade, cancelled } }),
    );
    renderApp(`${page}/${trade.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Cancel trade" }));
    const dialog = screen.getByRole("dialog", { name: "Cancel this trade?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel trade" }));

    await screen.findByText(/^You cancelled it/);
    expect(screen.queryByRole("button", { name: "Cancel trade" })).toBeNull();
  });

  it("says why it could not be cancelled", async () => {
    routes.set(`POST ${base}/trades/${trade.id}/cancel`, () =>
      Response.json({ error: "Try again" }, { status: 500 }),
    );
    renderApp(`${page}/${trade.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Cancel trade" }));
    const dialog = screen.getByRole("dialog", { name: "Cancel this trade?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel trade" }));

    expect((await within(dialog).findByRole("alert")).textContent).toBe("Try again");
  });

  it("cannot be cancelled by someone who is not in it", async () => {
    const subaru = { id: "903", username: "subaru", displayName: "Subaru", avatarUrl };
    routes.set(`GET ${base}/trades/${trade.id}`, () =>
      Response.json({ trade: { ...trade, proposer: { ...trade.proposer, person: subaru } } }),
    );
    renderApp(`${page}/${trade.id}`);

    await screen.findByText(/^Deleted in/);
    expect(screen.queryByRole("button", { name: "Cancel trade" })).toBeNull();
  });

  it("says when it is gone", async () => {
    renderApp(`${page}/gone`);

    await screen.findByRole("heading", { name: "Trade not found" });
    expect(screen.queryByRole("link", { name: "All trades" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Back to trades" }));
    await screen.findByText("No trades yet");
  });

  it("opens after logging in, for a visitor who followed its link", async () => {
    const loggedIn = routes.get("GET /api/me");
    routes.set("GET /api/me", () => Response.json({ error: "Not logged in" }, { status: 401 }));
    renderApp(`${page}/${trade.id}`);
    await screen.findByRole("link", { name: "Continue with Discord" });
    cleanup();

    if (loggedIn) {
      routes.set("GET /api/me", loggedIn);
    }
    const router = renderApp("/dashboard");

    await screen.findByRole("heading", { name: "Trade with Rem" });
    expect(router.state.location.pathname).toBe(`${page}/${trade.id}`);
  });
});

describe("live trading", () => {
  const ready: TradingRoom = {
    ...room,
    proposer: { ...room.proposer, characters: [emilia] },
    partner: { ...room.partner, characters: [ram], online: true },
    revision: 2,
  };

  async function enter() {
    renderApp(`${page}/rooms/${room.id}`);
    await screen.findByRole("heading", { name: "Trading with Rem" });
    const socket = FakeSocket.instances.at(-1);
    if (!socket) {
      throw new Error("no room socket");
    }
    socket.receive({ type: "room", room });
    return socket;
  }

  it("open from the new trade dialog", async () => {
    routes.set(`POST ${base}/trading-rooms`, () => Response.json({ room }, { status: 201 }));
    const router = renderApp(page);
    fireEvent.click(await screen.findByRole("button", { name: "New trade" }));
    fireEvent.click(screen.getByRole("button", { name: /^Live trading/ }));
    fireEvent.click(button("Open a room with Rem"));

    await screen.findByRole("heading", { name: "Trading with Rem" });
    expect(router.state.location.pathname).toBe(`${page}/rooms/${room.id}`);
    expect(bodies.get(`POST ${base}/trading-rooms`)).toStrictEqual({ partnerId: rem.id });
  });

  it("only let the viewer change their own offer", async () => {
    const socket = await enter();

    fireEvent.click(button("Add Emilia"));
    expect(socket.sent).toStrictEqual([{ type: "add", characterId: emilia.id }]);
    fireEvent.click(screen.getByRole("radio", { name: "Rem’s collection" }));
    await screen.findByText(/Only Rem can add these/);
    expect(screen.queryByRole("button", { name: "Add Ram" })).toBeNull();
  });

  it("only show the other person's collection on a small screen", async () => {
    onScreen("(max-width: 1080px)");
    await enter();

    fireEvent.click(button("See Rem’s collection"));

    const sheet = within(screen.getByRole("dialog", { name: "Rem’s collection" }));
    expect(sheet.getByText(/Only Rem can add these/)).toBeTruthy();
    expect(sheet.queryByRole("button", { name: "Add Ram" })).toBeNull();
  });

  it("put the sheet away for the countdown", async () => {
    onScreen("(max-width: 1080px)");
    const socket = await enter();
    socket.receive({ type: "room", room: ready });
    fireEvent.click(button("See Rem’s collection"));

    socket.receive({ type: "room", room: { ...ready, tradeInMs: 3000 } });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("You both accepted")).toBeTruthy();
  });

  it("show who is there and accept the offers as they were shown", async () => {
    const socket = await enter();
    const theirs = screen.getByRole("region", { name: "You get" });
    expect(theirs.textContent).toContain("Offline");
    expect(button("Accept trade").disabled).toBe(true);

    socket.receive({ type: "room", room: ready });
    expect(theirs.textContent).toContain("Online");
    fireEvent.click(button("Accept trade"));

    expect(socket.sent).toStrictEqual([{ type: "accept", revision: 2 }]);
  });

  it("chat live", async () => {
    const socket = await enter();
    fireEvent.change(screen.getByRole("textbox", { name: "Message Rem" }), {
      target: { value: "  Ram for Emilia?  " },
    });
    fireEvent.click(button("Send"));
    expect(socket.sent).toStrictEqual([{ type: "say", text: "Ram for Emilia?" }]);

    socket.receive({
      type: "messages",
      messages: [{ id: 1, userId: rem.id, text: "Deal!", sentAt: trade.createdAt }],
    });
    expect(within(screen.getByRole("log")).getByText(/Deal!/)).toBeTruthy();
  });

  it("show each author's avatar once per run of messages", async () => {
    const socket = await enter();
    const said = [nelly.id, nelly.id, rem.id, rem.id, rem.id, nelly.id];
    socket.receive({
      type: "messages",
      messages: said.map((userId, index) => ({
        id: index + 1,
        userId,
        text: `Message ${index + 1}`,
        sentAt: trade.createdAt,
      })),
    });

    const messages = within(screen.getByRole("log")).getAllByRole("listitem");
    expect(messages.map((message) => message.querySelector("img")?.getAttribute("src"))).toEqual([
      undefined,
      nellyAvatar,
      undefined,
      undefined,
      avatarUrl,
      nellyAvatar,
    ]);
  });

  it("count down to the trade, which either can still stop", async () => {
    const socket = await enter();
    const accepted = {
      ...ready,
      proposer: { ...ready.proposer, accepted: true },
      partner: { ...ready.partner, accepted: true },
    };
    socket.receive({ type: "room", room: { ...accepted, tradeInMs: 3000 } });

    const countdown = screen.getByRole("alert");
    expect(countdown.textContent).toContain("You both accepted");
    expect(screen.getByText("3")).toBeTruthy();
    const [last] = screen.getAllByRole("button", { name: "Take back" }).toReversed();
    if (last) {
      fireEvent.click(last);
    }
    expect(socket.sent).toStrictEqual([{ type: "withdraw" }]);

    socket.receive({ type: "room", room: ready });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Accept trade")).toBeTruthy();
  });

  it("give way to the trade once it is made", async () => {
    const agreed = { ...trade, id: room.id, kind: "online" };
    const socket = await enter();
    routes.set(`GET ${base}/trades/${room.id}`, () => Response.json({ trade: agreed }));
    socket.receive({ type: "agreed", tradeId: room.id });

    await screen.findByRole("heading", { name: "Trade with Rem" });
    expect(screen.queryByRole("heading", { name: "Chat" })).toBeNull();
  });

  it("lead to the trade they became, from an old link", async () => {
    routes.delete(`GET ${base}/trading-rooms/${room.id}`);
    routes.set(`GET ${base}/trades/${room.id}`, () =>
      Response.json({ trade: { ...trade, id: room.id, kind: "online" } }),
    );
    const router = renderApp(`${page}/rooms/${room.id}`);

    await screen.findByRole("heading", { name: "Trade with Rem" });
    expect(router.state.location.pathname).toBe(`${page}/${room.id}`);
  });

  it("find the trade made while disconnected", async () => {
    const socket = await enter();
    routes.delete(`GET ${base}/trading-rooms/${room.id}`);
    routes.set(`GET ${base}/trades/${room.id}`, () =>
      Response.json({ trade: { ...trade, id: room.id, kind: "online" } }),
    );
    vi.useFakeTimers();
    try {
      act(() => {
        socket.close();
      });
      await act(() => vi.advanceTimersByTimeAsync(2000));
    } finally {
      vi.useRealTimers();
    }

    await screen.findByRole("heading", { name: "Trade with Rem" });
  });

  it("are cancelled by whoever opened them, after asking", async () => {
    const router = renderApp(`${page}/rooms/${room.id}`);
    await screen.findByRole("heading", { name: "Trading with Rem" });
    const socket = FakeSocket.instances.at(-1);
    socket?.receive({ type: "room", room });

    fireEvent.click(button("Cancel trade"));
    const dialog = screen.getByRole("dialog", { name: "Cancel this trade?" });
    expect(socket?.sent).toStrictEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel trade" }));
    expect(socket?.sent).toStrictEqual([{ type: "cancel" }]);
    socket?.receive({ type: "cancelled" });

    await screen.findByText("No trades yet");
    expect(router.state.location.pathname).toBe(page);
  });

  it("tell the other person who cancelled them", async () => {
    const theirs = { ...room, proposer: room.partner, partner: room.proposer };
    routes.set(`GET ${base}/trading-rooms/${room.id}`, () => Response.json({ room: theirs }));
    renderApp(`${page}/rooms/${room.id}`);
    await screen.findByRole("heading", { name: "Trading with Rem" });
    const socket = FakeSocket.instances.at(-1);
    socket?.receive({ type: "room", room: theirs });
    expect(screen.queryByRole("button", { name: "Cancel trade" })).toBeNull();

    socket?.receive({ type: "cancelled" });

    await screen.findByText("Rem cancelled this trade");
  });

  it("tell when they closed without a trade", async () => {
    const socket = await enter();
    socket.receive({ type: "closed" });

    await screen.findByText("This room has closed");
  });

  it("do not reconnect to a room that expired meanwhile", async () => {
    const socket = await enter();
    routes.delete(`GET ${base}/trading-rooms/${room.id}`);
    vi.useFakeTimers();
    try {
      act(() => {
        socket.close();
      });
      await act(() => vi.advanceTimersByTimeAsync(2000));
    } finally {
      vi.useRealTimers();
    }

    await screen.findByText("This room has closed");
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
