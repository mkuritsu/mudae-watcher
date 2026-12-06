import { describe, expect, it, vi } from "vite-plus/test";

import type { SearchOutcome, SearchResult } from "../src/character-search.ts";
import type { LookupReport, Pace, Pause } from "../src/lookup-state.ts";
import { lookUpBatch } from "../src/lookups.ts";

const browser = { fetch };

const rem = {
  characterId: "4190198",
  name: "Rem",
  series: "Re:Zero kara Hajimeru Isekai Seikatsu",
  imageUrl: null,
};

function message(body: unknown) {
  return {
    id: crypto.randomUUID(),
    timestamp: new Date(),
    body,
    attempts: 1,
    ack: vi.fn<() => void>(),
    retry: vi.fn<(options?: QueueRetryOptions) => void>(),
  };
}

function batch(messages: Array<ReturnType<typeof message>>) {
  return {
    queue: "lookups",
    messages,
    metadata: { metrics: { backlogCount: 0, backlogBytes: 0 } },
    retryAll: vi.fn<() => void>(),
    ackAll: vi.fn<() => void>(),
  };
}

function searching(
  results: Record<string, SearchResult>,
  rateLimit: SearchOutcome["rateLimit"] = null,
) {
  return vi.fn((_: unknown, names: ReadonlyArray<string>, _interval: number) =>
    Promise.resolve({
      results: new Map(names.flatMap((name) => (results[name] ? [[name, results[name]]] : []))),
      rateLimit,
    }),
  );
}

function dependencies(
  search: (_: unknown, names: ReadonlyArray<string>, interval: number) => Promise<SearchOutcome>,
  pace: Pace = { waitMs: 0, intervalMs: 1500 },
) {
  return {
    browser,
    search,
    pace: () => Promise.resolve(pace),
    report: vi.fn<(reports: Array<LookupReport>, pause: Pause | null) => Promise<void>>(() =>
      Promise.resolve(),
    ),
  };
}

describe("lookUpBatch", () => {
  it("searches every name once, at the pace it is given, and reports what was found", async () => {
    const messages = [
      message({ syncId: "a", name: "Rem" }),
      message({ syncId: "b", name: "Rem" }),
      message({ syncId: "a", name: "Nobody" }),
    ];
    const search = searching({
      Rem: { status: "found", character: rem },
      Nobody: { status: "missing" },
    });
    const deps = dependencies(search, { waitMs: 0, intervalMs: 3000 });

    await lookUpBatch(batch(messages), deps);

    expect(search).toHaveBeenCalledWith(browser, ["Rem", "Nobody"], 3000);
    expect(deps.report).toHaveBeenCalledWith(
      [
        { syncId: "a", name: "Rem", status: "found", character: rem },
        { syncId: "b", name: "Rem", status: "found", character: rem },
        { syncId: "a", name: "Nobody", status: "missing" },
      ],
      null,
    );
    for (const { ack } of messages) {
      expect(ack).toHaveBeenCalled();
    }
  });

  it("reports failed searches, for the sync to retry", async () => {
    const pending = message({ syncId: "a", name: "Rem" });
    const deps = dependencies(searching({ Rem: { status: "failed" } }));

    await lookUpBatch(batch([pending]), deps);

    expect(deps.report).toHaveBeenCalledWith(
      [{ syncId: "a", name: "Rem", status: "failed" }],
      null,
    );
    expect(pending.ack).toHaveBeenCalled();
    expect(pending.retry).not.toHaveBeenCalled();
  });

  it("defers the names mudae.net refused to search, and passes its pause on", async () => {
    const messages = [message({ syncId: "a", name: "Rem" }), message({ syncId: "a", name: "Ram" })];
    const deps = dependencies(
      searching({ Rem: { status: "found", character: rem } }, { retryAfterMs: 120_000 }),
    );

    await lookUpBatch(batch(messages), deps);

    expect(deps.report).toHaveBeenCalledWith(
      [
        { syncId: "a", name: "Rem", status: "found", character: rem },
        { syncId: "a", name: "Ram", status: "deferred" },
      ],
      { source: "mudae", retryAfterMs: 120_000 },
    );
  });

  it("opens no browser while lookups are paused", async () => {
    const pending = message({ syncId: "a", name: "Rem" });
    const search = searching({});
    const deps = dependencies(search, { waitMs: 30_000, intervalMs: 1500 });

    await lookUpBatch(batch([pending]), deps);

    expect(search).not.toHaveBeenCalled();
    expect(deps.report).toHaveBeenCalledWith(
      [{ syncId: "a", name: "Rem", status: "deferred" }],
      null,
    );
    expect(pending.ack).toHaveBeenCalled();
  });

  it("defers everything when Browser Run has no browser to spare", async () => {
    const deps = dependencies(() =>
      Promise.reject(
        new Error("Unable to create new browser: code: 429: message: Rate limit exceeded"),
      ),
    );

    await lookUpBatch(batch([message({ syncId: "a", name: "Rem" })]), deps);

    expect(deps.report).toHaveBeenCalledWith([{ syncId: "a", name: "Rem", status: "deferred" }], {
      source: "browser",
      retryAfterMs: null,
    });
  });

  it("reports every name as failed when the browser breaks otherwise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = dependencies(() => Promise.reject(new Error("no browser binding")));

    await lookUpBatch(batch([message({ syncId: "a", name: "Rem" })]), deps);

    expect(deps.report).toHaveBeenCalledWith(
      [{ syncId: "a", name: "Rem", status: "failed" }],
      null,
    );
  });

  it("acknowledges nothing when the report fails, so the queue retries", async () => {
    const pending = message({ syncId: "a", name: "Rem" });
    const deps = dependencies(searching({ Rem: { status: "found", character: rem } }));
    deps.report.mockRejectedValue(new Error("unavailable"));

    await expect(lookUpBatch(batch([pending]), deps)).rejects.toThrow("unavailable");
    expect(pending.ack).not.toHaveBeenCalled();
  });

  it("drops malformed messages", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const malformed = message({ name: "" });
    const search = searching({});
    const deps = dependencies(search);

    await lookUpBatch(batch([malformed]), deps);

    expect(malformed.ack).toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
    expect(deps.report).not.toHaveBeenCalled();
  });
});
