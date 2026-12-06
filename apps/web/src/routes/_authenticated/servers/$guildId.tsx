import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

import type { CollectionView } from "../../../collection/browse.ts";
import {
  SORT_KEYS,
  SORT_ORDERS,
  browseCollection,
  countSeries,
} from "../../../collection/browse.ts";
import { isEmptyView, restoreView, saveView } from "../../../collection/saved-view.ts";
import { useFlip } from "../../../collection/use-flip.ts";
import { AddCharacters } from "../../../components/add-characters-dialog.tsx";
import { BackToTop } from "../../../components/back-to-top.tsx";
import { CharacterCard } from "../../../components/character-card.tsx";
import { CollectionToolbar } from "../../../components/collection-toolbar.tsx";
import { EmptyState } from "../../../components/empty-state.tsx";
import { GuildIcon } from "../../../components/guild-icon.tsx";
import { useServerMorph } from "../../../components/server-morph.ts";
import { SyncButton, SyncCards } from "../../../components/sync-panel.tsx";
import { useFirstVisit } from "../../../first-visit.ts";
import { entranceWave } from "../../../guilds.ts";
import { collectionQuery, guildsQuery } from "../../../queries.ts";
import { loadCollection, loadGuilds } from "../../../session.ts";
import { useSyncs } from "../../../sync/use-syncs.ts";

// The collection's search, sort and series filters, kept in the URL. The sort and filters are also
// saved in local storage and restored on the next visit (`saved-view.ts`).
const CollectionSearch = z.object({
  q: z.string().optional().catch(undefined),
  sort: z.enum(SORT_KEYS).optional().catch(undefined),
  order: z.enum(SORT_ORDERS).optional().catch(undefined),
  series: z.array(z.string()).optional().catch(undefined),
  hide: z.array(z.string()).optional().catch(undefined),
});
type CollectionSearch = z.infer<typeof CollectionSearch>;

function toView(search: CollectionSearch): CollectionView {
  return {
    query: search.q ?? "",
    sort: search.sort,
    order: search.order,
    onlySeries: search.series ?? [],
    hiddenSeries: search.hide ?? [],
  };
}

function toSearch(view: CollectionView): CollectionSearch {
  return {
    q: view.query.trim() ? view.query : undefined,
    sort: view.sort,
    order: view.order,
    series: view.onlySeries.length > 0 ? [...view.onlySeries] : undefined,
    hide: view.hiddenSeries.length > 0 ? [...view.hiddenSeries] : undefined,
  };
}

export const Route = createFileRoute("/_authenticated/servers/$guildId")({
  validateSearch: CollectionSearch,
  // Links from the dashboard carry the saved view already; this covers URLs opened directly.
  beforeLoad: ({ cause, params, search }) => {
    if (cause !== "enter") {
      return;
    }
    const restored = restoreView(params.guildId, search);
    if (!isEmptyView(restored)) {
      throw redirect({
        to: "/servers/$guildId",
        params,
        search: { ...search, ...restored },
        replace: true,
      });
    }
  },
  loader: async ({ context, params: { guildId } }) => {
    const guilds = await loadGuilds(context.queryClient);
    const guild = guilds.find(({ id }) => id === guildId);
    if (!guild) {
      throw notFound();
    }
    if (guild.registered) {
      await loadCollection(context.queryClient, guildId);
    }
  },
  component: ServerPage,
  notFoundComponent: ServerNotFound,
});

function ServerPage() {
  const { guildId } = Route.useParams();
  const { data: guild } = useSuspenseQuery({
    ...guildsQuery,
    select: (guilds) => guilds.find(({ id }) => id === guildId),
  });
  const iconMorph = useServerMorph(guildId, "icon");
  const nameMorph = useServerMorph(guildId, "name");

  if (!guild) {
    throw notFound();
  }
  return (
    <ServerSection>
      <title>{`${guild.name} · Mudae Watcher`}</title>
      <div className="server__header">
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" ref={iconMorph} />
        <h1 className="server__name" ref={nameMorph}>
          {guild.name}
        </h1>
      </div>
      {guild.registered ? (
        <WatchedServer guildId={guildId} canManage={guild.canManage} />
      ) : (
        <EmptyState title="Mudae Watcher isn’t in this server yet">
          <p>Once the bot joins this server, its collections will show up here.</p>
        </EmptyState>
      )}
    </ServerSection>
  );
}

function WatchedServer({ guildId, canManage }: { guildId: string; canManage: boolean }) {
  const { user } = Route.useRouteContext();
  const syncs = useSyncs(guildId);

  return (
    <>
      <div className="server__actions">
        <SyncButton guildId={guildId} syncs={syncs} viewerId={user.id} />
        {canManage ? <AddCharacters guildId={guildId} viewer={user} /> : null}
      </div>
      <SyncCards guildId={guildId} syncs={syncs} viewerId={user.id} canManage={canManage} />
      <Collection guildId={guildId} />
    </>
  );
}

function logViewError(error: unknown) {
  console.error("Could not update the collection view:", error);
}

function Collection({ guildId }: { guildId: string }) {
  const { data: characters } = useSuspenseQuery(collectionQuery(guildId));
  const firstVisit = useFirstVisit(`collection-${guildId}`);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const view = toView(search);
  const query = useDeferredValue(view.query);
  const { sort, order, series, hide } = search;
  const shown = useMemo(
    () => browseCollection(characters, toView({ q: query, sort, order, series, hide })),
    [characters, query, sort, order, series, hide],
  );
  const seriesCounts = useMemo(() => countSeries(characters), [characters]);
  const [toolbarKey, setToolbarKey] = useState(0);
  const entranceRef = useRef(firstVisit);
  const gridRef = useRef<HTMLUListElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useFlip(gridRef, shown);

  useEffect(() => {
    entranceRef.current = false;
  }, []);

  function show(next: CollectionView) {
    const search = toSearch(next);
    saveView(guildId, search);
    return navigate({ search, replace: true, resetScroll: false });
  }

  function update(patch: Partial<CollectionView>) {
    show({ ...view, ...patch }).catch(logViewError);
  }

  // The toolbar keeps its own copy of the search text, so it starts over once the URL is cleared.
  function clearAll() {
    show({ ...view, query: "", onlySeries: [], hiddenSeries: [] })
      .then(() => {
        setToolbarKey((key) => key + 1);
      })
      .catch(logViewError);
  }

  if (characters.length === 0) {
    return (
      <EmptyState title="You haven’t claimed anyone here yet">
        <p>
          Claim a character in this server and they’ll show up here, or sync the ones you already
          have with Mudae.
        </p>
      </EmptyState>
    );
  }
  return (
    <section className="collection" aria-labelledby="collection-title">
      <div className="collection__header">
        <h2 className="collection__title" id="collection-title" tabIndex={-1} ref={titleRef}>
          Your collection
        </h2>
        <p className="collection__count">
          {shown.length === characters.length ? "" : `${shown.length} of `}
          {characters.length} {characters.length === 1 ? "character" : "characters"}
        </p>
      </div>
      <CollectionToolbar key={toolbarKey} view={view} series={seriesCounts} onChange={update} />
      {shown.length === 0 ? (
        <div className="collection__empty">
          <p>No characters match.</p>
          <button className="button button--ghost button--small" type="button" onClick={clearAll}>
            Clear search and filters
          </button>
        </div>
      ) : (
        <ul className="collection-grid" ref={gridRef}>
          {shown.map((character, index) => (
            <CharacterCard
              key={character.id}
              character={character}
              wave={entranceWave(index)}
              entranceRef={entranceRef}
            />
          ))}
        </ul>
      )}
      <BackToTop focusRef={titleRef} />
    </section>
  );
}

function ServerNotFound() {
  return (
    <ServerSection>
      <EmptyState title="Server not found">
        <title>Server not found · Mudae Watcher</title>
        <p>You’re not in this server, or it doesn’t exist.</p>
      </EmptyState>
    </ServerSection>
  );
}

function ServerSection({ children }: { children: ReactNode }) {
  return (
    <section className="server">
      <Link className="back-link" to="/dashboard" viewTransition>
        <span aria-hidden="true">←</span> All servers
      </Link>
      {children}
    </section>
  );
}
