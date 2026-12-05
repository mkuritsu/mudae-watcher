import type { BrowserWorker } from "@cloudflare/puppeteer";
import puppeteer from "@cloudflare/puppeteer";

const MUDAE_WEBSITE = "https://mudae.net";

// Browser Run's minimum: a session left open by a failed close ends after 10 idle seconds.
export const BROWSER_KEEP_ALIVE_MS = 10_000;

export function characterPageUrl(characterId: string): string {
  return new URL(`/character/${encodeURIComponent(characterId)}`, MUDAE_WEBSITE).href;
}

// mudae.net redirects an unknown ID to another character's page, so the cover must be one of this ID's uploads.
export function parseCharacterImage(characterId: string, ogImage: unknown): string | null {
  const url = typeof ogImage === "string" ? URL.parse(ogImage) : null;
  if (
    url?.protocol !== "https:" ||
    url.host !== "mudae.net" ||
    !url.pathname.startsWith(`/uploads/${characterId}/`)
  ) {
    return null;
  }
  return url.href;
}

// Wrangler's local browser only speaks the HTTP API, but puppeteer would take any property of a
// local binding for a Browser Run RPC method.
export function browserBinding(
  environment: Env["ENVIRONMENT"],
  browser: BrowserWorker,
): BrowserWorker {
  return environment === "local" ? { fetch: (input, init) => browser.fetch(input, init) } : browser;
}

export async function fetchCharacterImage(
  binding: BrowserWorker,
  characterId: string,
): Promise<string> {
  const browser = await puppeteer.launch(binding, { keep_alive: BROWSER_KEEP_ALIVE_MS });
  try {
    const page = await browser.newPage();
    await page.setUserAgent({
      userAgent: (await browser.userAgent()).replace("HeadlessChrome", "Chrome"),
    });
    const url = characterPageUrl(characterId);
    const response = await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!response?.ok()) {
      throw new Error(`GET ${url} failed with ${response?.status() ?? "no response"}`);
    }
    // A string, since the worker has no DOM types for a function evaluated in the page.
    const ogImage: unknown = await page.evaluate(
      `document.querySelector('meta[property="og:image"]')?.getAttribute("content")`,
    );
    const imageUrl = parseCharacterImage(characterId, ogImage);
    if (imageUrl === null) {
      throw new Error(`${url} has no cover image for character ${characterId}`);
    }
    return imageUrl;
  } finally {
    await browser.close();
  }
}
