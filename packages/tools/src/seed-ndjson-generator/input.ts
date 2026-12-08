import { z } from "zod";

import { formatIssues } from "./errors.ts";

export type Warn = (message: string) => void;

export type ScrapedCharacter = {
  id: string;
  name: string;
  seriesId: string;
  imageUrl: string;
};

export type ScrapedSeries = {
  id: string;
  name: string;
};

const mudaeSeriesId = z.string().regex(/^\d+$/, "Expected a numeric Mudae ID");

// Event characters (art contests) have IDs like "event1401035".
const mudaeCharacterId = z
  .string()
  .regex(/^(?:event)?\d+$/, "Expected a numeric or event Mudae ID");

const characterRecord = z.object({
  id: mudaeCharacterId,
  name: z.string().min(1).nullable(),
  seriesId: mudaeSeriesId,
  images: z.array(z.object({ url: z.url() })),
});

const seriesRecord = z.object({
  id: mudaeSeriesId,
  name: z.string().min(1),
});

const charactersFile = z.object({
  count: z.number().optional(),
  characters: z.array(z.unknown()),
});

const seriesFile = z.object({
  count: z.number().optional(),
  series: z.array(z.unknown()),
});

const identified = z.object({ id: z.string() });

const failedScrape = z.object({ error: z.string() });

function locate(list: string, index: number, record: unknown): string {
  const parsed = identified.safeParse(record);
  return parsed.success ? `${list}[${index}] (id ${parsed.data.id})` : `${list}[${index}]`;
}

function problemWith(record: unknown, error: z.ZodError): string {
  const failed = failedScrape.safeParse(record);
  return failed.success ? `the scrape failed: ${failed.data.error}` : formatIssues(error);
}

function checkCount(list: string, count: number | undefined, length: number, warn: Warn) {
  if (count !== undefined && count !== length) {
    warn(`"count" is ${count} but "${list}" has ${length} entries`);
  }
}

export function parseCharacters(json: unknown, warn: Warn): Array<ScrapedCharacter> {
  const file = charactersFile.safeParse(json);
  if (!file.success) {
    throw new Error(`Expected an object with a "characters" array: ${formatIssues(file.error)}`);
  }
  checkCount("characters", file.data.count, file.data.characters.length, warn);

  const characters: Array<ScrapedCharacter> = [];
  for (const [index, record] of file.data.characters.entries()) {
    const where = locate("characters", index, record);
    const parsed = characterRecord.safeParse(record);
    if (!parsed.success) {
      warn(`${where}: skipped, ${problemWith(record, parsed.error)}`);
      continue;
    }
    const { id, name, seriesId, images } = parsed.data;
    if (name === null) {
      warn(`${where}: skipped, it has no name`);
      continue;
    }
    const [image] = images;
    if (image === undefined) {
      warn(`${where}: skipped, it has no image`);
      continue;
    }
    characters.push({ id, name, seriesId, imageUrl: image.url });
  }
  return characters;
}

export function parseSeries(json: unknown, warn: Warn): Array<ScrapedSeries> {
  const file = seriesFile.safeParse(json);
  if (!file.success) {
    throw new Error(`Expected an object with a "series" array: ${formatIssues(file.error)}`);
  }
  checkCount("series", file.data.count, file.data.series.length, warn);

  const series: Array<ScrapedSeries> = [];
  for (const [index, record] of file.data.series.entries()) {
    const parsed = seriesRecord.safeParse(record);
    if (parsed.success) {
      series.push(parsed.data);
    } else {
      warn(`${locate("series", index, record)}: skipped, ${problemWith(record, parsed.error)}`);
    }
  }
  return series;
}
