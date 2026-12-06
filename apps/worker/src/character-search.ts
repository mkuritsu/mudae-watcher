import type { BrowserWorker, Page } from "@cloudflare/puppeteer";
import puppeteer from "@cloudflare/puppeteer";
import { z } from "zod";

import { BROWSER_KEEP_ALIVE_MS, parseCharacterImage } from "./character-image.ts";

const MUDAE_WEBSITE = "https://mudae.net";

export type FoundCharacter = {
  characterId: string;
  name: string;
  series: string;
  imageUrl: string | null;
};

export type SearchResult =
  | { status: "found"; character: FoundCharacter }
  | { status: "missing" }
  | { status: "failed" };

// mudae.net answered 429: the names after it were not searched.
export type RateLimit = { retryAfterMs: number | null };

export type SearchOutcome = { results: Map<string, SearchResult>; rateLimit: RateLimit | null };

// One row of mudae.net's character search table. `fullName` is Mudae's unique name, which tells
// apart characters that share a name with a series suffix ("Rem {DN}"); `name` is the shown one.
// A character page behind the adult content gate only names the character in `title`.
const SearchRow = z.compile(
  z.object({
    href: z.string(),
    name: z.string(),
    fullName: z.string(),
    series: z.string(),
    image: z.string().nullable(),
    title: z.string().optional(),
  }),
);
type SearchRow = z.infer<typeof SearchRow>;

const SearchRows = z.compile(z.array(z.unknown()));

const characterHrefPattern = /^\/character\/(\d+)\//;
const pageTitlePattern = /^(.+?) \| (.+) - Mudae$/;
const parenthesizedTagPattern = /^(.*\S)\s*\(([^()]+)\)$/;

// Evaluated in the page: a string, since the worker has no DOM types for a function. A search page
// embeds its results as JSON in `#table-wrapper`, adult characters included (its table hides them
// from logged-out visitors), so the table itself is only a fallback. A search with a single result
// redirects to that character's page, which is read as the only row.
const READ_ROWS = `(() => {
  const main = document.querySelector("main[data-id][data-name]");
  if (main) {
    const series = document.querySelector("#series-name");
    return [{
      href: location.pathname,
      name: document.querySelector("#character-name")?.textContent?.trim() ?? "",
      fullName: main.dataset.name ?? "",
      series: series?.getAttribute("title") ?? series?.textContent?.trim() ?? "",
      image: document.querySelector('meta[property="og:image"]')?.content ?? null,
      title: document.querySelector('meta[property="og:title"]')?.content ?? "",
    }];
  }
  const data = document.querySelector("#table-wrapper[data-data]")?.dataset.data;
  if (data) {
    return JSON.parse(data).map((character) => ({
      href: "/character/" + character.idChar + "/",
      name: String(character.name ?? "").replace(/\\s*\\{[^{}]*\\}$/, ""),
      fullName: character.name ?? "",
      series: character.series ?? "",
      image: character.image ?? null,
    }));
  }
  return [...document.querySelectorAll("tbody tr")].map((row) => {
    const nameCell = row.querySelector('td:has(> a[href^="/character/"])');
    const seriesCell = row.querySelector('td:has(> a[href^="/series/"])');
    const link = nameCell?.querySelector("a");
    return {
      href: link?.getAttribute("href") ?? "",
      name: link?.textContent?.trim() ?? "",
      fullName: nameCell?.dataset.data ?? "",
      series: seriesCell?.dataset.data ?? "",
      image: row.querySelector("img[data-src]")?.dataset.src ?? null,
    };
  });
})()`;

export function nameKey(name: string): string {
  return name.normalize("NFKC").trim().replaceAll(/\s+/g, " ").toLowerCase();
}

// `$mm` writes a series tag in parentheses ("Kokoro (OP)") where mudae.net writes braces
// ("Kokoro {OP}"). The braced name is searched first, then the name as written.
export function searchQueries(name: string): Array<string> {
  const tagged = parenthesizedTagPattern.exec(name.trim());
  return tagged ? [`${tagged[1]} {${tagged[2]}}`, name] : [name];
}

// Exact matches come first, the most claimed first.
export function characterSearchUrl(name: string): string {
  const url = new URL("/search", MUDAE_WEBSITE);
  url.search = new URLSearchParams({ type: "character", name, exactMatch: "true" }).toString();
  return url.href;
}

// "Quiet Aqua | Twin Quiet - Mudae": the shown name and the series.
function readTitle(title: string | undefined) {
  const match = pageTitlePattern.exec(title?.trim() ?? "");
  return { name: match?.[1] ?? "", series: match?.[2] ?? "" };
}

function toCharacter(row: SearchRow): (FoundCharacter & { fullName: string }) | null {
  const characterId = characterHrefPattern.exec(row.href)?.[1];
  const title = readTitle(row.title);
  const name = row.name || title.name;
  const series = row.series || title.series;
  if (!characterId || !name || !series) {
    return null;
  }
  return {
    characterId,
    name,
    series,
    imageUrl: parseCharacterImage(characterId, row.image),
    fullName: row.fullName,
  };
}

// Mudae's unique name wins; a shown name several characters share picks the most claimed one.
export function pickCharacter(name: string, rows: ReadonlyArray<unknown>): FoundCharacter | null {
  const keys = new Set(searchQueries(name).map(nameKey));
  const candidates = rows.flatMap((row) => {
    const parsed = SearchRow.safeParse(row);
    const character = parsed.success ? toCharacter(parsed.data) : null;
    return character ? [character] : [];
  });
  const match =
    candidates.find((candidate) => keys.has(nameKey(candidate.fullName))) ??
    candidates.find((candidate) => keys.has(nameKey(candidate.name)));
  if (!match) {
    return null;
  }
  const { fullName: _, ...character } = match;
  return character;
}

// `Retry-After` is either a number of seconds or an HTTP date.
export function retryAfterMs(header: string | null | undefined, now: number): number | null {
  const value = header?.trim();
  if (!value) {
    return null;
  }
  if (/^\d+$/.test(value)) {
    return Number(value) * 1000;
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

type Visit = { rateLimit: RateLimit } | { rows: Array<unknown> };

async function visit(page: Page, url: string): Promise<Visit> {
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  if (response?.status() === 429) {
    return {
      rateLimit: { retryAfterMs: retryAfterMs(response.headers()["retry-after"], Date.now()) },
    };
  }
  if (!response?.ok()) {
    throw new Error(`GET ${url} failed with ${response?.status() ?? "no response"}`);
  }
  return { rows: SearchRows.parse(await page.evaluate(READ_ROWS)) };
}

// Pages load `intervalMs` apart, and the first 429 stops the search: the names left are
// missing from the results, for the caller to search again later. A name whose page fails to
// load otherwise is reported as failed.
export async function searchCharacters(
  binding: BrowserWorker,
  names: ReadonlyArray<string>,
  intervalMs: number,
): Promise<SearchOutcome> {
  const results = new Map<string, SearchResult>();
  const browser = await puppeteer.launch(binding, { keep_alive: BROWSER_KEEP_ALIVE_MS });
  try {
    const page = await browser.newPage();
    await page.setUserAgent({
      userAgent: (await browser.userAgent()).replace("HeadlessChrome", "Chrome"),
    });
    let visits = 0;
    for (const name of names) {
      try {
        let result: SearchResult = { status: "missing" };
        for (const query of searchQueries(name)) {
          if (visits > 0) {
            await scheduler.wait(intervalMs);
          }
          visits += 1;
          const visited = await visit(page, characterSearchUrl(query));
          if ("rateLimit" in visited) {
            return { results, rateLimit: visited.rateLimit };
          }
          const character = pickCharacter(name, visited.rows);
          if (character) {
            result = { status: "found", character };
            break;
          }
        }
        results.set(name, result);
      } catch (error: unknown) {
        console.error(`Could not search mudae.net for ${JSON.stringify(name)}:`, error);
        results.set(name, { status: "failed" });
      }
    }
  } finally {
    await browser.close();
  }
  return { results, rateLimit: null };
}
