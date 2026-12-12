# scraper

Puppeteer scraper for the top-ranked characters on
[mudae.net/search?type=character](https://mudae.net/search?type=character)
or series on [mudae.net/search?type=series](https://mudae.net/search?type=series).

A manually-run tool, not an app. Written in TypeScript and run directly with
Node's built-in type stripping, so there is no build step. Its output feeds
`@mudae-watcher/tools#seed-ndjson-generator`.

```sh
vp run @mudae-watcher/scraper#scrape -- --type character                 # from the repo root
vp run @mudae-watcher/scraper#scrape -- --type character --limit 10 --download
vp run @mudae-watcher/scraper#scrape -- --type character --all --resume  # full catalog (~23.5h); re-runs only fetch changes
vp run @mudae-watcher/scraper#scrape -- --type series --limit 50         # series and bundles
vp run @mudae-watcher/scraper#scrape -- --type series --all --resume     # only new or changed series (~15min)
vp run @mudae-watcher/scraper#scrape -- --help                           # list the flags
```

Relative paths (`--out`, `--bundles-out`, `--failed-out`, `--images-dir`) resolve against the
directory the command is run in, so from the repository root the defaults land in its
(git-ignored) `data/`.

Adult characters and series (the listing's `adult` flag, or a page showing mudae.net's "Adult
Content" warning) are skipped unless `--session` logs the scraper in: mudae.net shows them only to
logged-in users who enable adult content. So log in once on a machine with a screen, and pass the
saved session to the scraper wherever it runs:

```sh
vp run @mudae-watcher/scraper#login   # opens a browser window; saves data/mudae-cookies.json
vp run @mudae-watcher/scraper#scrape -- --type character --all --resume --session data/mudae-cookies.json
```

The login script opens Puppeteer's own Chrome (or `--chrome <path>`) at mudae.net's login page,
with a fresh profile. Log in any way (password or Discord) and tick "Remember me", or the login cookie ends
with the browser. A small extension it loads notices the login and the script closes Chrome (with a
`--chrome` that ignores extensions, quit it yourself). It then opens the profile headless, turns on
adult content in the account's settings if it is off, and saves mudae.net's cookies (readable only by
you) and when they expire. The scraper checks the session before scraping and stops if it is not logged in
or does not show adult content; an adult page that still shows the warning (an expired session)
fails like any other page. Without `--session`, a `--resume` run also drops the empty records
earlier runs kept for adult characters. Keep the session file out of git (`data/` is ignored): it
logs in as that account. A scrape without `--session` warns, in yellow, that it skips adult content.

| File                    | Purpose                                                        |
| ----------------------- | -------------------------------------------------------------- |
| `src/scrape.ts`         | CLI entry: flags, listing, orchestration, JSON output          |
| `src/login.ts`          | Session file: save, read and log the scraper in with it        |
| `src/login-window.ts`   | Login script: a browser window that saves the session          |
| `src/browser.ts`        | Puppeteer, in-tab `Fetcher`, `goto` and the series tab pool    |
| `src/interrupt.ts`      | Cleanup on Ctrl+C, termination or a closed terminal            |
| `src/sitemap.ts`        | Character list from `sitemap.xml` (ids, unique names, lastmod) |
| `src/html.ts`           | HTML parsing helpers (linkedom) shared by the extractors       |
| `src/extract-html.ts`   | Character extractor from page HTML (runs in Node)              |
| `src/extract-series.ts` | Series/bundle extractor from page HTML (runs in Node)          |
| `src/store.ts`          | On-disk character store: journal, index and output writer      |
| `src/series-store.ts`   | Series and bundles kept between `--resume` runs                |
| `src/download.ts`       | Optional image download                                        |
| `src/types.ts`          | Types for the listing API and the output                       |

| Flag            | Default                   | Description                                                |
| --------------- | ------------------------- | ---------------------------------------------------------- |
| `--type`        | required                  | `character` or `series`                                    |
| `--limit`       | `100`                     | Number of top characters/series (by rank)                  |
| `--all`         | off                       | Every entry, nothing filtered; overrides `--limit`         |
| `--out`         | `data/<type>.json`        | `data/characters.json` or `data/series.json`               |
| `--bundles-out` | `bundles.json` by `--out` | Where bundles go with `--type series`                      |
| `--failed-out`  | `<out>-failed.json`       | Pages that still failed after all retries                  |
| `--retries`     | `3`                       | Extra rounds to retry failed pages                         |
| `--concurrency` | `4`                       | Requests in flight (only hides latency)                    |
| `--delay`       | `320`                     | Min gap (ms) between any two requests to mudae.net         |
| `--download`    | off                       | Download every image to `--images-dir` (characters)        |
| `--images-dir`  | `data/images`             | Where downloaded images go                                 |
| `--headed`      | off                       | Show the browser window                                    |
| `--session`     | none                      | Session saved by the login script (adult content)          |
| `--resume`      | off                       | Keep the previous output; skip entries that are up to date |
| `-h`, `--help`  |                           | Show the flags and exit                                    |

## How it works

mudae.net allows about **32 requests per 10s per IP** across all
paths, `/api/search` included; going over blocks every request for 30s or
more. Speed is therefore set by how many requests a run makes, not by
parsing. Every request goes through one `RateLimiter`, which spaces requests
`--delay` ms apart (320ms ≈ 3.1/s, the measured optimum: 312ms already gets
blocked). On a 429 it pauses all requests for Retry-After and widens the gap,
then narrows it back after sustained success.

1. Listing. `--all` first reads `sitemap.xml` (9 requests for ~234k
   characters), which also gives each character's canonical URL (its slug is
   the `uniqueName`) and `lastmod`, so scraping starts within seconds. The
   sitemap leaves out adult series (~16k characters), so `--all` then walks
   the whole search listing (`/api/search`, 20 per request, ~12.5k requests)
   to find those and to pick up current ranks. `--limit N` uses the search
   listing for the top N by rank.
2. Character pages are fetched from one browser tab with in-page `fetch`
   (mudae.net rejects Node's TLS fingerprint) and parsed in Node. Scraping
   starts while the listing is still running.
3. Each scraped character is appended to `<out>.partial.jsonl` right away,
   so Ctrl+C or a crash loses nothing. Characters are never kept in memory:
   the store only remembers where each one sits in the journal or the old
   `--out` (plus its rank and scrape date), so a full `--all` run stays
   around 100MB of heap. `--out` is written at the end by reading each
   character back in rank order (images are downloaded then with
   `--download`), and the journal is deleted.
4. `--resume` indexes `--out` plus that journal and skips characters that are
   complete and were scraped after their sitemap `lastmod`. So a re-run of
   `--all --resume` only fetches new, changed, incomplete or missing
   characters. Skipped characters still get their current rank from the
   listing. With `--type series`, `--resume` keeps what `--out` and
   `--bundles-out` already have and skips series the same way, by the
   series' sitemap `lastmod` (each entry's `scrapedAt`, or its file's for
   entries scraped before entries had one). The listing is still walked in
   full, since only it has adult series and current ranks, but only new,
   changed or incomplete series pages are fetched. A series run has no
   journal: an interrupted one starts over.
5. Pages that fail after per-request retries are retried in up to
   `--retries` extra rounds. Pages that still fail are written to
   `--failed-out` as `{id, name, url, attempts, error}` and left out of the
   main output.

## Output shape

Character output has one character per line, so files bigger than V8's
string limit still write and load.

```jsonc
{
  "scrapedAt": "...",
  "count": 100,
  "characters": [{
    "id", "name",
    "uniqueName",                                 // main[data-name]
    "gender", "rank",
    "seriesId",                                   // main series only
    "descriptions": [{index, label, text}],
    "aliases": ["..."],                           // spoiler aliases included
    "images": [{number, id, url, animated, localPath?}], // single-image characters: their cover
    "lastUpdated": {aliases, tags, description, images, series, relatedCharacters},
    "scrapedAt": "..."                            // when this page was fetched
  }]
}
```

With `--type series`, the top N of the ranked list are split by page type:
plain series go to `--out` (`data/series.json`) under `series`, and bundles
(which group other series) go to `--bundles-out` (`data/bundles.json`) under
`bundles`. Both use the same entry shape:

```jsonc
{
  "scrapedAt": "...",
  "count": 21,
  "series": [{
    "id", "name", "rank",
    "images": {cover},
    "types", "genres",                            // e.g. ["Anime", "Manga"]
    "descriptions": ["..."],
    "lastUpdated": {aliases, description, relatedSeries},
    "parentBundleIds": ["..."],                   // series/universe bundles it belongs to
    "scrapedAt": "..."                            // when this page was fetched
  }]
}
```
