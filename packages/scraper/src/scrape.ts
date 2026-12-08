/**
 * Mudae character scraper.
 *
 * Collects characters from mudae.net and scrapes each character page for: id,
 * name, uniqueName, gender, rank, main series id, descriptions, aliases, images
 * and lastUpdated dates.
 *
 * mudae.net allows ~32 requests per 10s per IP, so throughput is bound by the
 * request count, not by parsing: every request goes through one shared
 * RateLimiter. `--all` takes characters from the sitemap (~9 requests) so
 * scraping starts right away, then walks the search listing for the ones the
 * sitemap omits (adult series) and for current ranks. Character HTML is fetched
 * inside one browser tab (mudae.net rejects Node's TLS) and parsed in Node.
 *
 * Usage:
 *   vp run @mudae-watcher/scraper#scrape -- --type character [--limit 100 | --all]
 *     [--out data/characters.json] [--resume] [--concurrency 4] [--delay 320]
 *     [--download] [--images-dir data/images] [--headed]
 */
import fs from "node:fs/promises";
import path from "node:path";

import { Command, InvalidArgumentError, Option } from "commander";
import type { Page } from "puppeteer";
import type { z } from "zod";

import { BASE, Fetcher, goto, HttpError, launch, pool } from "./browser.ts";
import type { PoolOptions, Session } from "./browser.ts";
import { imageDownloader } from "./download.ts";
import { extractCharacterFromHtml } from "./extract-html.ts";
import { extractSeriesFromHtml } from "./extract-series.ts";
import { logIn, readSessionFile } from "./login.ts";
import { SeriesStore } from "./series-store.ts";
import { forEachSitemapBatch } from "./sitemap.ts";
import { CharacterStore } from "./store.ts";
import { listingEntry, searchResponse, seriesListingEntry } from "./types.ts";
import type {
  Character,
  FailedPage,
  ListingEntry,
  Series,
  SeriesListingEntry,
  SeriesPage,
} from "./types.ts";
import {
  AsyncQueue,
  baseDirectory,
  cliArgs,
  errorMessage,
  formatDuration,
  log,
  RateLimiter,
  sleep,
  warn,
} from "./util.ts";

const PROGRESS_EVERY_MS = 30_000;
const TYPES = ["character", "series"] as const;
type Kind = (typeof TYPES)[number];

interface CliOptions {
  type: Kind;
  limit: number;
  all?: boolean;
  out?: string;
  bundlesOut?: string;
  failedOut?: string;
  retries: number;
  concurrency: number;
  delay: number;
  download?: boolean;
  imagesDir: string;
  headed?: boolean;
  resume?: boolean;
  session?: string;
}

const integer =
  (min: number) =>
  (raw: string): number => {
    if (!/^-?\d+$/.test(raw) || Number(raw) < min) {
      throw new InvalidArgumentError(`Must be an integer >= ${min}.`);
    }
    return Number(raw);
  };

const nonEmpty = (raw: string): string => {
  if (!raw) {
    throw new InvalidArgumentError("Must not be empty.");
  }
  return raw;
};

const args = new Command("scrape")
  .description(
    "Scrape the top-ranked characters or series from https://mudae.net/search?type=<type>",
  )
  .addOption(new Option("--type <type>", "what to scrape").choices(TYPES).makeOptionMandatory())
  .option("--limit <n>", "number of top characters/series to scrape (by rank)", integer(1), 100)
  .option(
    "--all",
    "scrape every entry (search API total; characters also use the sitemap); overrides --limit",
  )
  .option(
    "--out <file>",
    "output JSON file (default: data/characters.json or data/series.json)",
    nonEmpty,
  )
  .option(
    "--bundles-out <file>",
    "output JSON file for bundles with --type series (default: bundles.json next to --out)",
    nonEmpty,
  )
  .option(
    "--failed-out <file>",
    "output JSON file for pages that still failed after all retries (default: <out>-failed.json)",
    nonEmpty,
  )
  .option("--retries <n>", "extra rounds to retry failed pages", integer(0), 3)
  .option("--concurrency <n>", "requests in flight (only hides latency)", integer(1), 4)
  .option(
    "--delay <ms>",
    "min gap between requests to mudae.net; it allows ~32 per 10s, and 429s widen the gap automatically",
    integer(0),
    320,
  )
  .option("--download", "download every image to --images-dir (characters only)")
  .option("--images-dir <dir>", "where downloaded images go", nonEmpty, "data/images")
  .option("--headed", "show the browser window")
  .option(
    "--session <file>",
    "a mudae.net session saved by the login script, of an account with adult content enabled, to scrape adult characters and series; without it, they are skipped",
    nonEmpty,
  )
  .option(
    "--resume",
    "keep what --out (and --bundles-out with --type series) already has, and for characters the journal of an interrupted run; only fetch entries that are missing, incomplete or changed since (sitemap lastmod)",
  )
  .helpOption("-h, --help", "show this help and exit")
  .showHelpAfterError("(run with --help to see the available options)")
  .addHelpText(
    "after",
    "\nRelative paths (--out, --bundles-out, --failed-out, --images-dir, --session) resolve against the directory the command is run in.",
  )
  .parse(cliArgs, { from: "user" })
  .opts<CliOptions>();

const kind = args.type;
const out = path.resolve(
  baseDirectory,
  args.out ?? `data/${kind === "series" ? "series" : "characters"}.json`,
);
const bundlesOut = path.resolve(
  baseDirectory,
  args.bundlesOut ?? path.join(path.dirname(out), "bundles.json"),
);
const failedOut = path.resolve(
  baseDirectory,
  args.failedOut ?? path.join(path.dirname(out), `${path.basename(out, ".json")}-failed.json`),
);

async function forEachListingBatch<T>(
  fetcher: Fetcher,
  type: Kind,
  count: number | "all",
  entry: z.ZodType<T>,
  onBatch: (batch: Array<T>) => Promise<void> | void,
): Promise<number> {
  const response = searchResponse(entry);
  let listed = 0;
  let target = typeof count === "number" ? count : Number.POSITIVE_INFINITY;
  for (let page = 0; listed < target; page++) {
    const json = await fetcher.json(
      `${BASE}/api/search?currentPage=${page}&type=${type}`,
      response,
    );
    if (count === "all" && page === 0) {
      target = json.total;
    }
    const batch = json.results.slice(0, target - listed);
    if (!batch.length) {
      break;
    }
    listed += batch.length;
    if (page % 50 === 0 || listed >= target) {
      log(`  list: ${listed}/${target} ${type} entries`);
    }
    await onBatch(batch);
    if (!json.more) {
      break;
    }
  }
  return listed;
}

interface CharacterJob {
  id: string;
  url: string;
  label: string;
  rank: number | null;
  seriesId: string | null;
  lastmod: string | null;
}

const fromListing = (entry: ListingEntry): CharacterJob => ({
  id: entry.idChar,
  url: `${BASE}/character/${entry.idChar}/${encodeURIComponent(entry.name)}`,
  label: `#${entry.rank ?? "?"} ${entry.name}`,
  rank: entry.rank ?? null,
  seriesId: entry.idSeries ?? null,
  lastmod: null,
});

const HIDDEN_ADULT_CONTENT = "mudae.net hid this adult page; the login session may have expired";

async function scrapeCharacter(
  fetcher: Fetcher,
  job: CharacterJob,
  adult: boolean,
): Promise<Character | null> {
  const { url, text } = await fetcher.text(job.url);
  const data = extractCharacterFromHtml(text, url);
  if (data === null) {
    if (adult) {
      throw new Error(HIDDEN_ADULT_CONTENT);
    }
    return null;
  }
  if (!data.id) {
    throw new Error(`No character data at ${url}`);
  }
  return {
    ...data,
    rank: job.rank ?? data.rank,
    seriesId: data.seriesId ?? job.seriesId,
    scrapedAt: new Date().toISOString(),
  };
}

async function scrapeCharacters(
  session: Session,
  adult: boolean,
): Promise<{ store: CharacterStore; failed: Array<FailedPage> }> {
  const fetcher = await Fetcher.open(session);
  const journalFile = CharacterStore.journalPath(out);
  const { store, fromJournal, discardedJournal } = await CharacterStore.open(out, {
    resume: Boolean(args.resume),
  });
  if (args.resume) {
    log(`Resume: ${store.size} characters known (${fromJournal} from an interrupted run)`);
  } else if (discardedJournal) {
    log(`Discarded ${journalFile} from an interrupted run (pass --resume to continue it)`);
  }
  const stopOnSignal = async () => {
    log(`Interrupted; progress is saved in ${journalFile}. Re-run with --resume to continue.`);
    await store.close();
    await session.browser.close().catch(() => {});
    process.exit(130);
  };
  const onSignal = () => {
    void stopOnSignal();
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  let scraped = 0;
  const failures = new Map<string, { job: CharacterJob; error: string; gone: boolean }>();
  const seen = new Set<string>();
  let queued = 0;
  let upToDate = 0;
  let adultSkipped = 0;
  let done = 0;
  const startedAt = Date.now();
  const skipAdult = (id: string) => {
    adultSkipped++;
    store.forgetIncomplete(id);
  };

  const runQueue = (queue: AsyncQueue<CharacterJob>) =>
    Promise.all(
      Array.from({ length: args.concurrency }, async () => {
        for (let job = await queue.take(); job; job = await queue.take()) {
          try {
            const character = await scrapeCharacter(fetcher, job, adult);
            if (character === null) {
              skipAdult(job.id);
            } else {
              await store.put(character);
              scraped++;
            }
            failures.delete(job.id);
          } catch (error) {
            log(`  ERROR ${job.label}: ${errorMessage(error)}`);
            failures.set(job.id, {
              job,
              error: errorMessage(error),
              gone: error instanceof HttpError && [404, 410].includes(error.status),
            });
          }
          done++;
        }
      }),
    );

  const progress = setInterval(() => {
    const elapsed = Date.now() - startedAt;
    const rate = done / (elapsed / 1000);
    const eta = rate ? formatDuration(((queued - done) / rate) * 1000) : "?";
    log(
      `  progress: ${done}/${queued} pages (${rate.toFixed(2)}/s, ETA ${eta}), ` +
        `${failures.size} failed, ${upToDate} up to date, ` +
        `${session.limiter.pauses} rate-limit pauses, gap ${session.limiter.currentGap}ms`,
    );
  }, PROGRESS_EVERY_MS);

  const queue = new AsyncQueue<CharacterJob>();
  const enqueue = (job: CharacterJob) => {
    if (seen.has(job.id)) {
      return;
    }
    seen.add(job.id);
    if (args.resume && store.isUpToDate(job.id, job.lastmod)) {
      upToDate++;
      return;
    }
    queued++;
    queue.push(job);
  };
  const enqueueListed = (entry: ListingEntry) => {
    if (entry.adult && !adult) {
      if (!seen.has(entry.idChar)) {
        seen.add(entry.idChar);
        skipAdult(entry.idChar);
      }
      return;
    }
    enqueue(fromListing(entry));
  };
  const workers = runQueue(queue);
  try {
    if (args.all) {
      log("Listing every character from the sitemap");
      const total = await forEachSitemapBatch(fetcher, "character", (batch, file) => {
        batch.forEach((c) =>
          enqueue({
            id: c.id,
            url: c.url,
            label: c.name,
            rank: null,
            seriesId: null,
            lastmod: c.lastmod,
          }),
        );
        log(`  sitemap: ${seen.size} characters (${file})`);
      });
      log(
        `Sitemap lists ${total} characters: ${queued} to scrape, ${upToDate} up to date; ` +
          "walking the search listing for the rest and for current ranks",
      );
      await forEachListingBatch(fetcher, "character", "all", listingEntry, (batch) =>
        batch.forEach((entry) => {
          if (entry.rank) {
            store.setRank(entry.idChar, entry.rank);
          }
          enqueueListed(entry);
        }),
      );
    } else {
      log(`Listing the top ${args.limit} characters`);
      await forEachListingBatch(fetcher, "character", args.limit, listingEntry, (batch) =>
        batch.forEach(enqueueListed),
      );
    }
    log(`Listing done: ${queued} to scrape, ${upToDate} up to date, ${adultSkipped} adult skipped`);
    queue.close();
    await workers;

    for (let round = 1; round <= args.retries; round++) {
      const retryable = [...failures.values()].filter(({ gone }) => !gone);
      if (!retryable.length) {
        break;
      }
      const wait = 15_000 * round;
      log(`Retrying ${retryable.length} failed pages (${round}/${args.retries}) in ${wait}ms`);
      await sleep(wait);
      const retryQueue = new AsyncQueue<CharacterJob>();
      retryable.forEach(({ job }) => retryQueue.push(job));
      retryQueue.close();
      await runQueue(retryQueue);
    }
  } finally {
    clearInterval(progress);
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await store.close();
    await fetcher.close();
  }

  const elapsed = Date.now() - startedAt;
  log(
    `Scraped ${scraped} character pages in ${formatDuration(elapsed)} ` +
      `(${(scraped / (elapsed / 1000)).toFixed(2)}/s), ${failures.size} failed, ` +
      `${upToDate} up to date, ${session.limiter.pauses} rate-limit pauses`,
  );
  logAdultSkipped(adultSkipped);

  const failed = [...failures.values()].map(({ job, error }) => ({
    id: job.id,
    name: job.label,
    url: job.url,
    attempts: args.retries + 1,
    error,
  }));
  return { store, failed };
}

interface Job<T> {
  entry: T;
  index: number;
  id: string;
  name: string;
  url: string;
}

async function scrapeAllBrowser<T, R>(
  session: Session,
  jobs: Array<Job<T>>,
  options: PoolOptions,
  fn: (page: Page, job: Job<T>) => Promise<R>,
): Promise<{ results: Array<R | undefined>; failed: Array<FailedPage> }> {
  const results: Array<R | undefined> = Array.from({ length: jobs.length });
  const errors = new Map<number, string>();
  let pending = jobs;
  for (let round = 0; pending.length; round++) {
    if (round) {
      const wait = 15_000 * round;
      log(`Retrying ${pending.length} failed pages (${round}/${args.retries}) in ${wait}ms`);
      await sleep(wait);
    }
    const outcomes = await pool(session, pending, options, (page, job) => fn(page, job));
    const next: Array<Job<T>> = [];
    for (const [k, job] of pending.entries()) {
      const outcome = outcomes[k];
      if (outcome?.ok) {
        results[job.index] = outcome.value;
        errors.delete(job.index);
      } else {
        errors.set(job.index, outcome?.error ?? "No result");
        next.push(job);
      }
    }
    if (round >= args.retries) {
      break;
    }
    pending = next;
  }
  return {
    results,
    failed: jobs.flatMap(({ id, name, url, index }) => {
      const error = errors.get(index);
      return error === undefined ? [] : [{ id, name, url, attempts: args.retries + 1, error }];
    }),
  };
}

async function scrapeSeries(
  session: Session,
  adult: boolean,
): Promise<{ store: SeriesStore; failed: Array<FailedPage> }> {
  if (args.download) {
    log("Note: --download only applies to --type character; ignoring");
  }

  const resume = Boolean(args.resume);
  const store = await SeriesStore.open({ series: out, bundles: bundlesOut }, { resume });
  const fetcher = await Fetcher.open(session);
  const lastmods = new Map<string, string | null>();
  const top: Array<SeriesListingEntry> = [];
  let upToDate = 0;
  let adultSkipped = 0;
  const skipAdult = (id: string) => {
    adultSkipped++;
    store.forgetIncomplete(id);
  };
  try {
    if (resume) {
      log(`Resume: ${store.size} series and bundles known; reading the sitemap for changes`);
      await forEachSitemapBatch(fetcher, "series", (batch) => {
        batch.forEach(({ id, lastmod }) => lastmods.set(id, lastmod));
      });
    }
    log(args.all ? "Listing all series" : `Listing the top ${args.limit} series`);
    await forEachListingBatch(
      fetcher,
      "series",
      args.all ? "all" : args.limit,
      seriesListingEntry,
      (batch) => {
        for (const entry of batch) {
          if (entry.rank) {
            store.setRank(entry.idSeries, entry.rank);
          }
          if (entry.adult && !adult) {
            skipAdult(entry.idSeries);
          } else if (
            resume &&
            store.isUpToDate(entry.idSeries, lastmods.get(entry.idSeries) ?? null, entry.adult)
          ) {
            upToDate++;
          } else {
            top.push(entry);
          }
        }
      },
    );
  } finally {
    await fetcher.close();
  }

  log(`Scraping ${top.length} series pages, ${upToDate} up to date, ${adultSkipped} adult skipped`);
  const jobs = top.map((entry, index) => ({
    entry,
    index,
    id: entry.idSeries,
    name: entry.name,
    url: `${BASE}/series/${entry.idSeries}/${encodeURIComponent(entry.name)}`,
  }));
  const { results: pages, failed } = await scrapeAllBrowser(
    session,
    jobs,
    { concurrency: args.concurrency, javascript: false },
    async (page, { entry, index, url }): Promise<SeriesPage | null> => {
      log(`  [${index + 1}/${top.length}] #${entry.rank} ${entry.name}`);
      await goto(page, url, session.limiter);
      const data = extractSeriesFromHtml(await page.content(), page.url());
      if (data === null) {
        if (adult) {
          throw new Error(HIDDEN_ADULT_CONTENT);
        }
        return null;
      }
      return {
        ...data,
        series: {
          ...data.series,
          rank: entry.rank ?? data.series.rank,
          scrapedAt: new Date().toISOString(),
        },
      };
    },
  );
  for (const job of jobs) {
    const page = pages[job.index];
    if (page === null) {
      skipAdult(job.id);
    } else if (page !== undefined) {
      store.put(page);
    }
  }
  logAdultSkipped(adultSkipped);
  return { store, failed };
}

const outputMeta = () => ({
  source: `${BASE}/search?type=${kind}`,
  scrapedAt: new Date().toISOString(),
});

async function writeOutput(
  file: string,
  label: "series" | "bundles" | "failed",
  items: Array<Series> | Array<FailedPage>,
): Promise<void> {
  const output = { ...outputMeta(), count: items.length, [label]: items };
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(output, null, 2));
  log(`Wrote ${items.length} ${label} -> ${file}`);
}

const logAdultSkipped = (count: number) => {
  if (count && !args.session) {
    warn(`Skipped ${count} adult entries; pass --session to log in and scrape them`);
  }
};

async function main(): Promise<void> {
  const cookies =
    args.session === undefined
      ? null
      : await readSessionFile(path.resolve(baseDirectory, args.session));
  const session = await launch(args.headed ?? false, new RateLimiter(args.delay));
  try {
    if (cookies === null) {
      warn(
        "No --session given: adult characters and series will be skipped. Save one with `vp run @mudae-watcher/scraper#login`.",
      );
    } else {
      await logIn(session, cookies);
    }
    const adult = cookies !== null;
    if (kind === "series") {
      const { store, failed } = await scrapeSeries(session, adult);
      const { series, bundles } = store.split();
      await writeOutput(out, "series", series);
      await writeOutput(bundlesOut, "bundles", bundles);
      if (failed.length) {
        await writeOutput(failedOut, "failed", failed);
      }
    } else {
      const { store, failed } = await scrapeCharacters(session, adult);
      const download = args.download
        ? imageDownloader(
            path.resolve(baseDirectory, args.imagesDir),
            session.userAgent,
            `${BASE}/`,
          )
        : undefined;
      const count = await store.write(out, outputMeta(), download);
      log(`Wrote ${count} characters -> ${out}`);
      await fs.rm(CharacterStore.journalPath(out), { force: true });
      if (failed.length) {
        await writeOutput(failedOut, "failed", failed);
      }
    }
  } finally {
    await session.browser.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
