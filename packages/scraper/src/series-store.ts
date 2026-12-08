import fs from "node:fs/promises";

import { z } from "zod";

import { seriesRecord } from "./types.ts";
import type { Series, SeriesPage } from "./types.ts";
import { exists } from "./util.ts";

const seriesFile = z.object({ scrapedAt: z.string(), series: z.array(seriesRecord) });

const bundlesFile = z.object({ scrapedAt: z.string(), bundles: z.array(seriesRecord) });

interface Known {
  series: Series;
  bundle: boolean;
  scrapedOn: string | null;
}

const isComplete = (series: Series): boolean => Boolean(series.id && series.name);

const byRank = (a: Series, b: Series): number =>
  (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.id.localeCompare(b.id);

async function readFile<T>(file: string, schema: z.ZodType<T>): Promise<T | null> {
  return (await exists(file)) ? schema.parse(JSON.parse(await fs.readFile(file, "utf8"))) : null;
}

export class SeriesStore {
  private readonly known = new Map<string, Known>();

  static async open(
    files: { series: string; bundles: string },
    { resume }: { resume: boolean },
  ): Promise<SeriesStore> {
    const store = new SeriesStore();
    if (resume) {
      const series = await readFile(files.series, seriesFile);
      if (series !== null) {
        store.load(series.series, false, series.scrapedAt);
      }
      const bundles = await readFile(files.bundles, bundlesFile);
      if (bundles !== null) {
        store.load(bundles.bundles, true, bundles.scrapedAt);
      }
    }
    return store;
  }

  get size(): number {
    return this.known.size;
  }

  isUpToDate(id: string, lastmod: string | null, adult: boolean): boolean {
    const known = this.known.get(id);
    return (
      known !== undefined &&
      isComplete(known.series) &&
      (!adult || known.series.scrapedAt !== undefined) &&
      (lastmod === null || (known.scrapedOn !== null && known.scrapedOn > lastmod))
    );
  }

  forgetIncomplete(id: string): void {
    const known = this.known.get(id);
    if (known && !isComplete(known.series)) {
      this.known.delete(id);
    }
  }

  setRank(id: string, rank: number): void {
    const known = this.known.get(id);
    if (known) {
      known.series.rank = rank;
    }
  }

  put({ type, series }: SeriesPage): void {
    this.known.set(series.id, {
      series,
      bundle: type === "bundle",
      scrapedOn: series.scrapedAt?.slice(0, 10) ?? null,
    });
  }

  split() {
    const series: Array<Series> = [];
    const bundles: Array<Series> = [];
    for (const known of this.known.values()) {
      (known.bundle ? bundles : series).push(known.series);
    }
    return { series: series.sort(byRank), bundles: bundles.sort(byRank) };
  }

  private load(entries: Array<Series>, bundle: boolean, fileScrapedAt: string): void {
    for (const series of entries) {
      const scrapedAt = series.scrapedAt ?? fileScrapedAt;
      this.known.set(series.id, { series, bundle, scrapedOn: scrapedAt.slice(0, 10) });
    }
  }
}
