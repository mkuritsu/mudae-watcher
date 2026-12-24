import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs, styleText } from "node:util";

import type { Gender } from "@mudae-watcher/api-contract";
import { GENDERS } from "@mudae-watcher/api-contract";
import { z } from "zod";

const USAGE = `Turns mudae.net's scraped characters and series into the catalog's characters as NDJSON:
one JSON object per line, with id, name, uniqueName, series, gender and imageUrl.

Usage: vp run @mudae-watcher/tools#seed-ndjson-generator --characters <file> --series <file> --out <file>

  --characters <file>  characters JSON scraped from https://mudae.net/search?type=character
  --series <file>      series JSON scraped from https://mudae.net/search?type=series
  --out <file>         where to write the NDJSON (e.g. characters.ndjson)
  --strict             treat warnings as errors
  -h, --help           show this help

The first error stops the tool without writing anything. Every character must have its Mudae
unique name ("uniqueName"); one without it is an error.
Relative paths are resolved from the directory the command is run in.`;

const baseDirectory = process.env["PWD"] ?? process.cwd();

const levelColors = { error: "red", warning: "yellow" } as const;

const uniqueNameValue = z.string().trim().min(1);

const characterRecord = z.object({
  id: z.string(),
  name: z.string().min(1).nullable(),
  uniqueName: z.unknown().optional(),
  gender: z.string().toLowerCase().pipe(z.enum(GENDERS)),
  seriesId: z.string(),
  images: z.array(z.object({ url: z.url() })),
});

const seriesRecord = z.object({
  id: z.string(),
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

const withMessage = z.object({ message: z.string() });

const identified = z.object({ id: z.string() });

const failedScrape = z.object({ error: z.string() });

type Report = {
  warn: (message: string) => void;
  error: (message: string) => never;
};

type ScrapedCharacter = {
  id: string;
  name: string;
  uniqueName: string;
  gender: Gender;
  seriesId: string;
  imageUrl: string;
};

type ScrapedSeries = z.infer<typeof seriesRecord>;

type CharactersFile = z.infer<typeof charactersFile>;

type SeriesFile = z.infer<typeof seriesFile>;

type CatalogRow = {
  id: string;
  name: string;
  uniqueName: string;
  series: string;
  gender: Gender;
  imageUrl: string;
};

type Level = keyof typeof levelColors;

function messageOf(error: unknown): string {
  const parsed = withMessage.safeParse(error);
  return parsed.success ? parsed.data.message : "Unknown error";
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length === 0 ? issue.message : `${z.core.toDotPath(issue.path)}: ${issue.message}`,
    )
    .join("; ");
}

function locate(list: string, index: number, record: unknown): string {
  const parsed = identified.safeParse(record);
  return parsed.success ? `${list}[${index}] (id ${parsed.data.id})` : `${list}[${index}]`;
}

function problemWith(record: unknown, error: z.ZodError): string {
  const failed = failedScrape.safeParse(record);
  return failed.success ? `the scrape failed: ${failed.data.error}` : formatIssues(error);
}

function checkCount(list: string, count: number | undefined, length: number, report: Report) {
  if (count !== undefined && count !== length) {
    report.warn(`"count" is ${count} but "${list}" has ${length} entries`);
  }
}

function parseCharacters(file: CharactersFile, report: Report): Array<ScrapedCharacter> {
  checkCount("characters", file.count, file.characters.length, report);

  const characters: Array<ScrapedCharacter> = [];
  for (const [index, record] of file.characters.entries()) {
    const where = locate("characters", index, record);
    const parsed = characterRecord.safeParse(record);
    if (!parsed.success) {
      report.warn(`${where}: skipped, ${problemWith(record, parsed.error)}`);
      continue;
    }
    const { id, name, uniqueName, gender, seriesId, images } = parsed.data;
    const [image] = images;
    const unique = uniqueNameValue.safeParse(uniqueName);
    if (name === null) {
      report.warn(`${where}: skipped, it has no name`);
    } else if (image === undefined) {
      report.warn(`${where}: skipped, it has no image`);
    } else if (!unique.success) {
      report.error(`${where} ("${name}"): it has no unique name`);
    } else {
      characters.push({ id, name, uniqueName: unique.data, gender, seriesId, imageUrl: image.url });
    }
  }
  return characters;
}

function parseSeries(file: SeriesFile, report: Report): Array<ScrapedSeries> {
  checkCount("series", file.count, file.series.length, report);

  const series: Array<ScrapedSeries> = [];
  for (const [index, record] of file.series.entries()) {
    const parsed = seriesRecord.safeParse(record);
    if (parsed.success) {
      series.push(parsed.data);
    } else {
      report.warn(
        `${locate("series", index, record)}: skipped, ${problemWith(record, parsed.error)}`,
      );
    }
  }
  return series;
}

function buildCatalog(
  characters: ReadonlyArray<ScrapedCharacter>,
  series: ReadonlyArray<ScrapedSeries>,
  report: Report,
): Array<CatalogRow> {
  const seriesNames = new Map<string, string>();
  for (const { id, name } of series) {
    const existing = seriesNames.get(id);
    if (existing === undefined) {
      seriesNames.set(id, name);
    } else if (existing !== name) {
      report.warn(`Series ${id} is listed as both "${existing}" and "${name}": kept "${existing}"`);
    }
  }

  const seen = new Set<string>();
  const uniqueNameOwners = new Map<string, string>();
  const rows: Array<CatalogRow> = [];
  for (const { id, name, uniqueName, gender, seriesId, imageUrl } of characters) {
    const label = `Character ${id} ("${uniqueName}")`;
    const seriesName = seriesNames.get(seriesId);
    const uniqueNameKey = uniqueName.replaceAll(/[A-Z]/g, (letter) => letter.toLowerCase());
    const owner = uniqueNameOwners.get(uniqueNameKey);
    if (seen.has(id)) {
      report.warn(`${label} is listed more than once: kept the first`);
    } else if (seriesName === undefined) {
      report.warn(`${label} skipped: series ${seriesId} is not in the series file`);
    } else if (owner !== undefined) {
      report.warn(`${label} skipped: its unique name is already character ${owner}'s`);
    } else {
      seen.add(id);
      uniqueNameOwners.set(uniqueNameKey, id);
      rows.push({ id, name, uniqueName, series: seriesName, gender, imageUrl });
    }
  }
  return rows;
}

function catalogNdjson(rows: ReadonlyArray<CatalogRow>): string {
  return rows
    .map(
      ({ id, name, uniqueName, series, gender, imageUrl }) =>
        `${JSON.stringify({ id, name, uniqueName, series, gender, imageUrl })}\n`,
    )
    .join("");
}

function print(level: Level, message: string) {
  const text = styleText(levelColors[level], `${level}: ${message}`, { stream: process.stderr });
  process.stderr.write(`${text}\n`);
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function requiredPath(value: string | undefined, flag: string): string {
  if (value === undefined || value === "") {
    throw new Error(`Missing ${flag} <file>. Run with --help for usage.`);
  }
  return resolve(baseDirectory, value);
}

function readFile<T>(path: string, schema: z.ZodType<T>, report: Report): T {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    report.error(messageOf(error));
  }
  const file = schema.safeParse(json);
  if (!file.success) {
    report.error(formatIssues(file.error));
  }
  return file.data;
}

function parseFlags(args: ReadonlyArray<string>) {
  try {
    return parseArgs({
      args: args[0] === "--" ? args.slice(1) : [...args],
      options: {
        characters: { type: "string" },
        series: { type: "string" },
        out: { type: "string" },
        strict: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    }).values;
  } catch (error) {
    throw new Error(`${messageOf(error)}\nRun with --help for usage.`, { cause: error });
  }
}

function run(args: ReadonlyArray<string>) {
  const flags = parseFlags(args);
  if (flags.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const charactersPath = requiredPath(flags.characters, "--characters");
  const seriesPath = requiredPath(flags.series, "--series");
  const outPath = requiredPath(flags.out, "--out");

  let warnings = 0;
  const reportAbout = (source: string): Report => {
    const error = (message: string): never => {
      throw new Error(`${source}: ${message}`);
    };
    const warn = (message: string) => {
      warnings += 1;
      print("warning", `${source}: ${message}`);
    };
    return { error, warn: flags.strict ? error : warn };
  };

  const charactersReport = reportAbout(basename(charactersPath));
  const seriesReport = reportAbout(basename(seriesPath));
  const characters = parseCharacters(
    readFile(charactersPath, charactersFile, charactersReport),
    charactersReport,
  );
  const series = parseSeries(readFile(seriesPath, seriesFile, seriesReport), seriesReport);
  const rows = buildCatalog(characters, series, reportAbout("catalog"));
  if (rows.length === 0) {
    throw new Error("No characters left to write");
  }
  writeFileSync(outPath, catalogNdjson(rows));
  const summary = warnings === 0 ? "" : ` (${plural(warnings, "warning")})`;
  process.stderr.write(`Wrote ${plural(rows.length, "character")} to ${outPath}${summary}\n`);
}

try {
  run(process.argv.slice(2));
} catch (error) {
  print("error", messageOf(error));
  process.exitCode = 1;
}
