import { openAsBlob } from "node:fs";
import { resolve } from "node:path";
import { parseArgs, styleText } from "node:util";

import { ApiError, ImportCatalogResponse } from "@mudae-watcher/api-contract";
import { z } from "zod";

const SESSION_ENV = "MUDAE_WATCHER_SESSION";

const USAGE = `Uploads catalog characters (NDJSON, from seed-ndjson-generator) to the worker's
POST /api/admin/catalog/characters, which upserts them into the catalog.

Usage: vp run @mudae-watcher/tools#upload-catalog --file <file> --url <url> [--session <id>]

  --file <file>    the characters NDJSON (e.g. characters.ndjson)
  --session <id>   the admin's website session: the value of the session cookie
                   (__Host-session when deployed, session on localhost); defaults to $${SESSION_ENV}
  --url <url>      the worker to upload to (e.g. http://localhost:8787)
  -h, --help       show this help

The import stops at the first invalid line or failed batch, keeping the batches before it.
Relative paths are resolved from the directory the command is run in.`;

const baseDirectory = process.env["PWD"] ?? process.cwd();

const withMessage = z.object({ message: z.string() });

const withCause = z.object({ cause: z.unknown() });

function messageOf(error: unknown): string {
  const parsed = withMessage.safeParse(error);
  return parsed.success ? parsed.data.message : "Unknown error";
}

function printError(message: string) {
  const text = styleText("red", `error: ${message}`, { stream: process.stderr });
  process.stderr.write(`${text}\n`);
}

function parseFlags(args: ReadonlyArray<string>) {
  try {
    return parseArgs({
      args: args[0] === "--" ? args.slice(1) : [...args],
      options: {
        file: { type: "string" },
        session: { type: "string" },
        url: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    }).values;
  } catch (error) {
    throw new Error(`${messageOf(error)}\nRun with --help for usage.`, { cause: error });
  }
}

function sessionFrom(flag: string | undefined): string {
  const session = flag ?? process.env[SESSION_ENV];
  if (session === undefined || session === "") {
    throw new Error(`Missing the session: pass --session <id> or set ${SESSION_ENV}.`);
  }
  return session;
}

function endpointOf(url: string | undefined): URL {
  if (url === undefined || url === "") {
    throw new Error("Missing --url <url>. Run with --help for usage.");
  }
  try {
    return new URL("/api/admin/catalog/characters", url);
  } catch (error) {
    throw new Error(`--url: "${url}" is not a URL`, { cause: error });
  }
}

// __Host- cookies need https, so the worker names it plain "session" on http://localhost.
function sessionCookie(endpoint: URL, session: string): string {
  const name = endpoint.protocol === "https:" ? "__Host-session" : "session";
  return `${name}=${session}`;
}

async function readFailure(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = ApiError.safeParse(body);
  const detail = parsed.success ? parsed.data.error : response.statusText;
  const hint =
    response.status === 401 || response.status === 404
      ? " (is the session still valid, and the admin's?)"
      : "";
  return `${response.status} ${detail}${hint}`;
}

async function run(args: ReadonlyArray<string>) {
  const flags = parseFlags(args);
  if (flags.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (flags.file === undefined || flags.file === "") {
    throw new Error("Missing --file <file>. Run with --help for usage.");
  }
  const path = resolve(baseDirectory, flags.file);
  const session = sessionFrom(flags.session);
  const endpoint = endpointOf(flags.url);

  const body = await openAsBlob(path);
  process.stderr.write(`Uploading ${path} to ${endpoint.origin}…\n`);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-ndjson",
      cookie: sessionCookie(endpoint, session),
    },
    body,
  }).catch((error: unknown) => {
    const cause = withCause.safeParse(error);
    const reason = cause.success ? `: ${messageOf(cause.data.cause)}` : "";
    throw new Error(`Could not reach ${endpoint.origin}${reason}`, { cause: error });
  });
  if (!response.ok) {
    throw new Error(await readFailure(response));
  }
  const { imported, total } = ImportCatalogResponse.parse(await response.json());
  process.stderr.write(`Imported ${imported} characters; the catalog now has ${total}\n`);
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  printError(messageOf(error));
  process.exitCode = 1;
}
