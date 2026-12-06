import type { BrowserWorker } from "@cloudflare/puppeteer";
import { z } from "zod";

import { browserBinding } from "./character-image.ts";
import type { SearchOutcome, SearchResult } from "./character-search.ts";
import { searchCharacters } from "./character-search.ts";
import type { LookupReport, Pace, Pause } from "./lookup-state.ts";
import { syncs } from "./stubs.ts";

export const LookupMessage = z.compile(z.object({ syncId: z.string(), name: z.string().min(1) }));
export type LookupMessage = z.infer<typeof LookupMessage>;

const ErrorMessage = z.compile(z.object({ message: z.string() }));

const NOT_SEARCHED: SearchOutcome = { results: new Map(), rateLimit: null };

export type LookupDependencies = {
  browser: BrowserWorker;
  search?: typeof searchCharacters | undefined;
  pace: () => Promise<Pace>;
  report: (reports: Array<LookupReport>, pause: Pause | null) => Promise<void>;
};

// Browser Run refuses new browsers past its limits with a 429 of its own.
function isBrowserBusy(error: unknown) {
  const message = ErrorMessage.safeParse(error);
  return message.success && /\b429\b/.test(message.data.message);
}

async function searchBatch(
  { browser, search = searchCharacters }: LookupDependencies,
  names: ReadonlyArray<string>,
  intervalMs: number,
): Promise<SearchOutcome & { busy: boolean }> {
  try {
    return { ...(await search(browser, names, intervalMs)), busy: false };
  } catch (error: unknown) {
    if (isBrowserBusy(error)) {
      return { ...NOT_SEARCHED, busy: true };
    }
    console.error("Could not open a browser to search mudae.net:", error);
    const failed: SearchResult = { status: "failed" };
    return { results: new Map(names.map((name) => [name, failed])), rateLimit: null, busy: false };
  }
}

function pauseOf({ rateLimit, busy }: SearchOutcome & { busy: boolean }): Pause | null {
  if (rateLimit) {
    return { source: "mudae", ...rateLimit };
  }
  return busy ? { source: "browser", retryAfterMs: null } : null;
}

// One browser session looks up the whole batch, a page per name, at the pace the `Syncs` object
// sets. It owns the retries: every answer goes back to it, and names left unsearched (while
// mudae.net asks to wait) are reported as deferred.
export async function lookUpBatch(batch: MessageBatch, dependencies: LookupDependencies) {
  const messages = batch.messages.flatMap((message) => {
    const body = LookupMessage.safeParse(message.body);
    if (!body.success) {
      console.error("Dropped a malformed lookup message:", message.body);
      message.ack();
      return [];
    }
    return [{ message, ...body.data }];
  });
  if (messages.length === 0) {
    return;
  }
  const names = [...new Set(messages.map(({ name }) => name))];
  const { waitMs, intervalMs } = await dependencies.pace();
  const outcome =
    waitMs > 0
      ? { ...NOT_SEARCHED, busy: false }
      : await searchBatch(dependencies, names, intervalMs);
  await dependencies.report(
    messages.map(({ syncId, name }) => ({
      syncId,
      name,
      ...(outcome.results.get(name) ?? { status: "deferred" }),
    })),
    pauseOf(outcome),
  );
  for (const { message } of messages) {
    message.ack();
  }
}

export function lookUpQueue(env: Env): LookupDependencies {
  return {
    browser: browserBinding(env.ENVIRONMENT, env.BROWSER),
    pace: () => syncs(env).lookupPace(),
    report: (reports, pause) => syncs(env).recordLookups(reports, pause),
  };
}
