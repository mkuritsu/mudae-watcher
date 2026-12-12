import puppeteer from "puppeteer";
import type { Browser, LaunchOptions, Page } from "puppeteer";
import type { z } from "zod";

import { onInterrupt } from "./interrupt.ts";
import { errorMessage, log, sleep } from "./util.ts";
import type { RateLimiter } from "./util.ts";

export const BASE = "https://mudae.net";
const DEFAULT_RETRY_AFTER_MS = 30_000;
const MAX_RATE_LIMITS_PER_REQUEST = 20;

export interface Session {
  browser: Browser;
  userAgent: string;
  limiter: RateLimiter;
}

export async function launchBrowser(options: LaunchOptions): Promise<Browser> {
  const browser = await puppeteer.launch({
    ...options,
    // Chrome quits when its pipe closes, so it cannot outlive this process even on SIGKILL.
    pipe: true,
    handleSIGHUP: false,
    handleSIGINT: false,
    handleSIGTERM: false,
  });
  browser.once(
    "disconnected",
    onInterrupt(() => browser.close()),
  );
  return browser;
}

export async function launch(headed: boolean, limiter: RateLimiter): Promise<Session> {
  const browser = await launchBrowser({ headless: !headed });
  const userAgent = (await browser.userAgent()).replace("HeadlessChrome", "Chrome");
  return { browser, userAgent, limiter };
}

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.status = status;
  }
}

const retryAfterMs = (header: string | null | undefined): number =>
  Number(header) * 1000 || DEFAULT_RETRY_AFTER_MS;

const isMissing = (status: number): boolean => status === 404 || status === 410;

// mudae.net rejects Node's TLS fingerprint, so requests run as fetch() in a browser tab.
export class Fetcher {
  private readonly page: Page;
  private readonly limiter: RateLimiter;

  private constructor(page: Page, limiter: RateLimiter) {
    this.page = page;
    this.limiter = limiter;
  }

  static async open(session: Session): Promise<Fetcher> {
    const page = await session.browser.newPage();
    await page.setUserAgent({ userAgent: session.userAgent });
    await goto(page, `${BASE}/robots.txt`, session.limiter);
    return new Fetcher(page, session.limiter);
  }

  async text(url: string, attempts = 6): Promise<{ url: string; text: string }> {
    let failures = 0;
    let rateLimits = 0;
    for (;;) {
      await this.limiter.acquire();
      const res = await this.page
        .evaluate(async (u) => {
          const r = await fetch(u, { credentials: "include" });
          return {
            status: r.status,
            url: r.url,
            retryAfter: r.headers.get("retry-after"),
            text: r.ok ? await r.text() : "",
          };
        }, url)
        .catch((error: unknown) => ({
          status: 0,
          url,
          retryAfter: null,
          text: errorMessage(error),
        }));

      if (res.status >= 200 && res.status < 300) {
        this.limiter.success();
        return { url: res.url, text: res.text };
      }
      if (res.status === 429) {
        this.limiter.rateLimited(retryAfterMs(res.retryAfter));
        if (++rateLimits > MAX_RATE_LIMITS_PER_REQUEST) {
          throw new HttpError(429, url);
        }
        continue;
      }
      if (isMissing(res.status)) {
        throw new HttpError(res.status, url);
      }
      const reason = res.status ? `HTTP ${res.status}` : res.text;
      if (++failures >= attempts) {
        throw new Error(`Failed to fetch ${url}: ${reason}`);
      }
      const wait = 2000 * 2 ** failures;
      log(`  retry ${failures}/${attempts - 1} for ${url} in ${wait}ms (${reason})`);
      await sleep(wait);
    }
  }

  async json<T>(url: string, schema: z.ZodType<T>): Promise<T> {
    return schema.parse(JSON.parse((await this.text(url)).text));
  }

  async close(): Promise<void> {
    await this.page.close();
  }
}

export interface PageOptions {
  javascript?: boolean;
}

export async function newPage(
  { browser, userAgent }: Session,
  { javascript = true }: PageOptions = {},
): Promise<Page> {
  const page = await browser.newPage();
  await page.setUserAgent({ userAgent });
  if (!javascript) {
    await page.setJavaScriptEnabled(false);
  }
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const host = new URL(req.url()).hostname;
    const firstParty = host.endsWith("mudae.net") || host.endsWith("cloudflare.com");
    const type = req.resourceType();
    // Pages are server-rendered: skip images, styles, ads and trackers.
    // When JS is off, also skip scripts.
    const skip =
      !firstParty ||
      ["image", "media", "font", "stylesheet"].includes(type) ||
      (!javascript && type === "script");
    if (skip) {
      req.abort().catch(() => {});
    } else {
      req.continue().catch(() => {});
    }
  });
  return page;
}

/** Navigate, retrying with backoff on errors and pausing everyone on HTTP 429. */
export async function goto(
  page: Page,
  url: string,
  limiter: RateLimiter,
  attempts = 6,
): Promise<void> {
  let failures = 0;
  let rateLimits = 0;
  for (;;) {
    await limiter.acquire();
    let reason: string;
    try {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
      const status = res?.status() ?? 0;
      if (status >= 200 && status < 400) {
        limiter.success();
        return;
      }
      if (status === 429) {
        limiter.rateLimited(retryAfterMs(res?.headers()["retry-after"]));
        if (++rateLimits > MAX_RATE_LIMITS_PER_REQUEST) {
          throw new HttpError(429, url);
        }
        continue;
      }
      if (isMissing(status)) {
        throw new HttpError(status, url);
      }
      reason = `HTTP ${status}`;
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }
      reason = errorMessage(error);
    }
    if (++failures >= attempts) {
      throw new Error(`Failed to load ${url}: ${reason}`);
    }
    const wait = 2000 * 2 ** failures;
    log(`  retry ${failures}/${attempts - 1} for ${url} in ${wait}ms (${reason})`);
    await sleep(wait);
  }
}

export type Outcome<R> = { ok: true; value: R } | { ok: false; error: string };

export interface PoolOptions extends PageOptions {
  concurrency: number;
}

/** Run `fn` over `items` with a fixed pool of browser tabs. */
export async function pool<T, R>(
  session: Session,
  items: Array<T>,
  { concurrency, ...pageOptions }: PoolOptions,
  fn: (page: Page, item: T, index: number) => Promise<R>,
): Promise<Array<Outcome<R>>> {
  const results: Array<Outcome<R>> = [];
  const queue = items.entries();
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    const page = await newPage(session, pageOptions);
    try {
      for (const [i, item] of queue) {
        try {
          results[i] = { ok: true, value: await fn(page, item, i) };
        } catch (error) {
          log(`  ERROR: ${errorMessage(error)}`);
          results[i] = { ok: false, error: errorMessage(error) };
        }
      }
    } finally {
      await page.close();
    }
  });
  await Promise.all(workers);
  return results;
}
