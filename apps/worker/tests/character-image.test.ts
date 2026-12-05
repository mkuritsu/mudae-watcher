import puppeteer from "@cloudflare/puppeteer";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  BROWSER_KEEP_ALIVE_MS,
  browserBinding,
  characterPageUrl,
  fetchCharacterImage,
  parseCharacterImage,
} from "../src/character-image.ts";

const page = {
  setUserAgent: vi.fn(() => Promise.resolve()),
  goto: vi.fn(() => Promise.resolve({ ok: () => true, status: () => 200 })),
  evaluate: vi.fn(() =>
    Promise.resolve<unknown>("https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png"),
  ),
};
const browser = {
  newPage: () => Promise.resolve(page),
  userAgent: () => Promise.resolve("Mozilla/5.0 HeadlessChrome/140.0.0.0"),
  close: vi.fn(() => Promise.resolve()),
};

vi.mock("@cloudflare/puppeteer", () => ({ default: { launch: vi.fn(() => browser) } }));

const binding = { fetch };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchCharacterImage", () => {
  it("reads the cover from a browser session that ends soon after it is left idle", async () => {
    await expect(fetchCharacterImage(binding, "4190198")).resolves.toBe(
      "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
    );
    expect(puppeteer.launch).toHaveBeenCalledWith(binding, { keep_alive: BROWSER_KEEP_ALIVE_MS });
    expect(page.goto).toHaveBeenCalledWith("https://mudae.net/character/4190198", {
      waitUntil: "domcontentloaded",
    });
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it("closes the browser when the page has no cover", async () => {
    page.evaluate.mockResolvedValueOnce(undefined);

    await expect(fetchCharacterImage(binding, "4190198")).rejects.toThrow("no cover image");
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it("closes the browser when the page fails to load", async () => {
    page.goto.mockRejectedValueOnce(new Error("net::ERR_TIMED_OUT"));

    await expect(fetchCharacterImage(binding, "4190198")).rejects.toThrow("ERR_TIMED_OUT");
    expect(browser.close).toHaveBeenCalledOnce();
  });
});

describe("browserBinding", () => {
  const browser = {
    fetch: () => Promise.resolve(new Response("from the browser")),
    acquire: () => Promise.reject(new Error("not a Browser Run RPC binding")),
  };

  it("keeps only the HTTP API of the local browser", async () => {
    const binding = browserBinding("local", browser);

    expect(binding.acquire).toBeUndefined();
    await expect((await binding.fetch("https://browser.test/v1/acquire")).text()).resolves.toBe(
      "from the browser",
    );
  });

  it.each(["dev", "production"] as const)("passes the %s binding through", (environment) => {
    expect(browserBinding(environment, browser)).toBe(browser);
  });
});

describe("characterPageUrl", () => {
  it("points at the character's mudae.net page", () => {
    expect(characterPageUrl("4190198")).toBe("https://mudae.net/character/4190198");
  });
});

describe("parseCharacterImage", () => {
  it("returns the page's og:image cover", () => {
    expect(
      parseCharacterImage("4190198", "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png"),
    ).toBe("https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png");
  });

  it("rejects another character's cover, from a page mudae.net redirected to", () => {
    expect(parseCharacterImage("1", "https://mudae.net/uploads/5791281/laBKHnN~yft8BWr.png")).toBe(
      null,
    );
  });

  it.each([
    ["no og:image", undefined],
    ["an empty og:image", ""],
    ["a value that is not a URL", "cover.png"],
    ["an http URL", "http://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png"],
    ["another host", "https://example.com/uploads/4190198/bZZfHPc~bFtvJih.png"],
    ["a path outside the uploads", "https://mudae.net/logo.webp"],
  ])("rejects %s", (_, ogImage) => {
    expect(parseCharacterImage("4190198", ogImage)).toBe(null);
  });
});
