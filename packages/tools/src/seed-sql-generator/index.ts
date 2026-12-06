import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";

import { messageOf } from "./errors.ts";
import type { Warn } from "./input.ts";
import { parseCharacters, parseSeries } from "./input.ts";
import { buildCatalog } from "./rows.ts";
import { catalogSql } from "./sql.ts";

const USAGE = `Turns mudae.net's scraped characters and series into SQL that upserts them into the
characters table of the MUDAE_DB D1 database.

Usage: vp run @mudae-watcher/tools#seed-sql-generator --characters <file> --series <file> --out <file>

  --characters <file>  characters JSON scraped from https://mudae.net/search?type=character
  --series <file>      series JSON scraped from https://mudae.net/search?type=series
  --out <file>         where to write the SQL
  --strict             fail, writing nothing, when there are warnings
  -h, --help           show this help

Relative paths are resolved from the directory the command is run in.`;

// `vp run` starts the script in this package's directory but keeps the caller's PWD.
const baseDirectory = process.env["PWD"] ?? process.cwd();

function requiredPath(value: string | undefined, flag: string): string {
  if (value === undefined || value === "") {
    throw new Error(`Missing ${flag} <file>. Run with --help for usage.`);
  }
  return resolve(baseDirectory, value);
}

function load<T>(path: string, parse: (json: unknown) => T): T {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${messageOf(error)}`, { cause: error });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${messageOf(error)}`, { cause: error });
  }
  try {
    return parse(json);
  } catch (error) {
    throw new Error(`${path}: ${messageOf(error)}`, { cause: error });
  }
}

function parseFlags(args: ReadonlyArray<string>) {
  try {
    return parseArgs({
      // `vp run <task> -- <args>` passes the `--` through.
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

function run(args: ReadonlyArray<string>): number {
  const flags = parseFlags(args);
  if (flags.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const charactersPath = requiredPath(flags.characters, "--characters");
  const seriesPath = requiredPath(flags.series, "--series");
  const outPath = requiredPath(flags.out, "--out");

  let warnings = 0;
  const warnAbout =
    (source: string): Warn =>
    (message) => {
      warnings += 1;
      process.stderr.write(`warning: ${source}: ${message}\n`);
    };

  const characters = load(charactersPath, (json) =>
    parseCharacters(json, warnAbout(basename(charactersPath))),
  );
  const series = load(seriesPath, (json) => parseSeries(json, warnAbout(basename(seriesPath))));
  const rows = buildCatalog(characters, series, warnAbout("catalog"));

  if (rows.length === 0) {
    throw new Error("No characters left to write");
  }
  if (flags.strict && warnings > 0) {
    process.stderr.write(`error: ${warnings} warnings with --strict, wrote nothing\n`);
    return 1;
  }
  writeFileSync(outPath, catalogSql(rows));
  const summary = warnings === 0 ? "" : ` (${warnings} warnings)`;
  process.stderr.write(`Wrote ${rows.length} characters to ${outPath}${summary}\n`);
  return 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`error: ${messageOf(error)}\n`);
  process.exitCode = 1;
}
