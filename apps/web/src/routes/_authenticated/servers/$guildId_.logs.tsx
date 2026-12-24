import type { LogKind } from "@mudae-watcher/api-contract";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";

import { LogConsole } from "../../../components/log-console.tsx";
import { LogFilter } from "../../../components/log-filter.tsx";
import { LogSearch } from "../../../components/log-search.tsx";
import { PageLoading } from "../../../components/page-loading.tsx";
import { ServerNotFound, ServerPage } from "../../../components/server-page.tsx";
import { mergeEntries } from "../../../logs/feed.ts";
import { useLiveLogs } from "../../../logs/use-live-logs.ts";
import { logsQuery } from "../../../queries.ts";
import { loadGuild, loadLogs } from "../../../session.ts";
import { useDebounced } from "../../../use-debounced.ts";

const SEARCH_DELAY_MS = 250;

export const Route = createFileRoute("/_authenticated/servers/$guildId_/logs")({
  loader: async ({ context: { queryClient }, params: { guildId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (guild.registered) {
      await loadLogs(queryClient, guildId);
    }
  },
  component: LogsPage,
  notFoundComponent: ServerNotFound,
});

function LogsPage() {
  const { guildId } = Route.useParams();
  return (
    <ServerPage guildId={guildId}>{() => <Logs key={guildId} guildId={guildId} />}</ServerPage>
  );
}

function Logs({ guildId }: { guildId: string }) {
  const [kind, setKind] = useState<LogKind>();
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), SEARCH_DELAY_MS);
  const arrived = useLiveLogs(guildId);
  const { data, dataUpdatedAt, isError, isPlaceholderData, refetch, ...pages } = useInfiniteQuery(
    logsQuery(guildId, { kind, search }),
  );
  const { hasNextPage, isFetching, isFetchNextPageError, isFetchingNextPage, fetchNextPage } =
    pages;
  const entries = useMemo(
    () =>
      mergeEntries(data?.pages.flatMap((page) => page.entries) ?? [], arrived, { kind, search }),
    [data, arrived, kind, search],
  );
  const loadOlder = useCallback(() => {
    if (hasNextPage && !isFetching && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
  const isEmpty = data !== undefined && entries.length === 0;

  return (
    <>
      <h1 className="page-title">Logs</h1>
      <section className="console" aria-label="Console">
        <div className="console__body">
          {entries.length > 0 ? (
            <LogConsole
              key={`${kind ?? "all"}:${search}`}
              entries={entries}
              now={Math.max(dataUpdatedAt, Date.parse(entries.at(-1)?.at ?? "") || 0)}
              onReachTop={loadOlder}
            />
          ) : null}
          {isFetchingNextPage ? (
            <p className="console__older" role="status">
              <span className="spinner" />
              Loading older events
            </p>
          ) : null}
          {isFetchNextPageError && !isFetchingNextPage ? (
            <button
              className="console__older console__older--failed"
              type="button"
              onClick={() => {
                void fetchNextPage();
              }}
            >
              Couldn’t load older events. Try again
            </button>
          ) : null}
          {isEmpty && !isPlaceholderData ? (
            <div className="console__message" role="status">
              <p>
                {search === "" ? (
                  "Nothing here yet. Events show up as they happen on Discord."
                ) : (
                  <>No events match “{search}”.</>
                )}
              </p>
            </div>
          ) : null}
          {(isEmpty && isPlaceholderData) || (!data && !isError) ? <PageLoading /> : null}
          {!data && isError ? (
            <div className="console__message" role="alert">
              <p>The logs couldn’t be loaded.</p>
              <button
                className="button button--ghost button--small"
                type="button"
                onClick={() => {
                  void refetch();
                }}
              >
                Try again
              </button>
            </div>
          ) : null}
        </div>
        <div className="console__bar">
          <div className="log-search">
            <LogSearch value={query} onChange={setQuery} />
            <LogFilter value={kind} onChange={setKind} />
          </div>
        </div>
      </section>
    </>
  );
}
