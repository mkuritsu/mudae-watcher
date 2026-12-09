import type { Guild, Member, User } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";

import type { CollectionView } from "../../../collection/browse.ts";
import { browseCollection, countSeries } from "../../../collection/browse.ts";
import type { CopyMode } from "../../../collection/copy-names.ts";
import { formatKakera, totalKakera } from "../../../collection/kakera.ts";
import type { SavedView } from "../../../collection/saved-view.ts";
import { restoreView, saveView } from "../../../collection/saved-view.ts";
import { useArrivals } from "../../../collection/use-arrivals.ts";
import { useCopyNames } from "../../../collection/use-copy-names.ts";
import { useEntrances } from "../../../collection/use-entrances.ts";
import { useFlip } from "../../../collection/use-flip.ts";
import { BackToTop } from "../../../components/back-to-top.tsx";
import { CharacterCard } from "../../../components/character-card.tsx";
import { CollectionToolbar } from "../../../components/collection-toolbar.tsx";
import { CopyNotice } from "../../../components/copy-notice.tsx";
import { CursorTip } from "../../../components/cursor-tip.tsx";
import { EmptyState } from "../../../components/empty-state.tsx";
import { GuildIcon } from "../../../components/guild-icon.tsx";
import { MemberPicker } from "../../../components/member-picker.tsx";
import { useServerMorph } from "../../../components/server-morph.ts";
import { SyncWithMudae } from "../../../components/sync-dialog.tsx";
import { KakeraIcon } from "../../../landing/mudae-icons.tsx";
import { rememberServer } from "../../../last-server.ts";
import { collectionQuery, guildsQuery, membersQuery } from "../../../queries.ts";
import { loadCollection, loadGuilds, loadMembers } from "../../../session.ts";
import { useSettings } from "../../../settings.ts";
import { possessive } from "../../../sync/progress.ts";
import { useSyncs } from "../../../sync/use-syncs.ts";

// Whose collection is shown: `member`, the viewer's own without it. Its search, sort and filters
// stay out of the URL; the sort and filters are saved for each collection (`saved-view.ts`).
const CollectionSearch = z.object({
  member: z.string().regex(/^\d+$/).optional().catch(undefined),
});

function toView(saved: SavedView): CollectionView {
  return {
    query: "",
    sort: saved.sort,
    order: saved.order,
    onlySeries: saved.series ?? [],
    hiddenSeries: saved.hide ?? [],
    kakeraMin: saved.kmin,
    kakeraMax: saved.kmax,
  };
}

function toSaved(view: CollectionView): SavedView {
  return {
    sort: view.sort,
    order: view.order,
    series: view.onlySeries.length > 0 ? [...view.onlySeries] : undefined,
    hide: view.hiddenSeries.length > 0 ? [...view.hiddenSeries] : undefined,
    kmin: view.kakeraMin,
    kmax: view.kakeraMax,
  };
}

export const Route = createFileRoute("/_authenticated/servers/$guildId")({
  validateSearch: CollectionSearch,
  loaderDeps: ({ search }) => ({ member: search.member }),
  loader: async ({ context: { queryClient, user }, deps: { member }, params: { guildId } }) => {
    const guilds = await loadGuilds(queryClient);
    const guild = guilds.find(({ id }) => id === guildId);
    if (!guild) {
      throw notFound();
    }
    if (!guild.registered) {
      return;
    }
    const [members] = await Promise.all([
      loadMembers(queryClient, guildId),
      loadCollection(queryClient, guildId, member ?? user.id),
    ]);
    if (member !== undefined && member !== user.id && !members.some(({ id }) => id === member)) {
      throw redirect({
        to: "/servers/$guildId",
        params: { guildId },
        search: {},
        replace: true,
      });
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
        <WatchedServer guild={guild} />
      ) : (
        <EmptyState title="Mudae Watcher isn’t in this server yet">
          <p>Once the bot joins this server, its collections will show up here.</p>
        </EmptyState>
      )}
    </ServerSection>
  );
}

// The viewer first, as the server knows them when they play there, then everyone else.
function pickable(viewer: User, members: ReadonlyArray<Member>): Array<Member> {
  const own = members.find(({ id }) => id === viewer.id) ?? { ...viewer, characterCount: 0 };
  return [own, ...members.filter(({ id }) => id !== viewer.id)];
}

function WatchedServer({ guild }: { guild: Guild }) {
  const guildId = guild.id;
  const { user } = Route.useRouteContext();
  const { member } = Route.useSearch();
  const { data: members } = useSuspenseQuery(membersQuery(guildId));
  const people = useMemo(() => pickable(user, members), [user, members]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [viewer = { ...user, characterCount: 0 }] = people;
  const owner = (member === undefined ? undefined : peopleById.get(member)) ?? viewer;
  const feed = useSyncs(guildId, owner.id);
  // Kept across members, so names from several collections can be put together.
  const copy = useCopyNames();

  useEffect(() => {
    rememberServer(guildId);
  }, [guildId]);

  return (
    <>
      <div className="server__actions">
        <MemberPicker guild={guild} members={people} viewerId={user.id} selected={owner} />
        <SyncWithMudae key={owner.id} guildId={guildId} viewer={viewer} owner={owner} feed={feed} />
      </div>
      <Collection
        key={owner.id}
        guildId={guildId}
        ownerId={owner.id}
        ownerName={owner.id === user.id ? null : owner.displayName}
        copiedNames={copy.names}
        onCopyName={copy.copy}
      />
      <CopyNotice notice={copy.notice} names={copy.names} shown={copy.noticeShown} />
    </>
  );
}

type CollectionProps = {
  guildId: string;
  ownerId: string;
  // Null for the viewer's own collection.
  ownerName: string | null;
  copiedNames: ReadonlyArray<string>;
  onCopyName: (uniqueName: string, mode: CopyMode) => void;
};

function Collection({ guildId, ownerId, ownerName, copiedNames, onCopyName }: CollectionProps) {
  const { data: characters } = useSuspenseQuery(collectionQuery(guildId, ownerId));
  const { cardSize } = useSettings();
  const [view, setView] = useState(() => toView(restoreView(guildId, ownerId)));
  const query = useDeferredValue(view.query);
  const shown = useMemo(
    () => browseCollection(characters, { ...view, query }),
    [characters, view, query],
  );
  const seriesCounts = useMemo(() => countSeries(characters), [characters]);
  const kakera = useMemo(() => totalKakera(characters), [characters]);
  const shownKakera = useMemo(() => totalKakera(shown), [shown]);
  const ids = useMemo(() => characters.map(({ id }) => id), [characters]);
  const shownIds = useMemo(() => shown.map(({ id }) => id), [shown]);
  const copied = useMemo(() => new Set(copiedNames), [copiedNames]);
  const copyHintId = useId();
  const [toolbarKey, setToolbarKey] = useState(0);
  const sectionRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useFlip(gridRef, shown);
  useArrivals(gridRef, ids);
  useEntrances(gridRef, shownIds, ids);

  function show(next: CollectionView) {
    setView(next);
    saveView(guildId, ownerId, toSaved(next));
  }

  function update(patch: Partial<CollectionView>) {
    show({ ...view, ...patch });
  }

  // The toolbar keeps its own copy of the search text, so it starts over once cleared.
  function clearAll() {
    show({
      ...view,
      query: "",
      onlySeries: [],
      hiddenSeries: [],
      kakeraMin: undefined,
      kakeraMax: undefined,
    });
    setToolbarKey((key) => key + 1);
  }

  if (characters.length === 0) {
    return ownerName === null ? (
      <EmptyState title="You haven’t claimed anyone here yet">
        <p>
          Claim a character in this server and they’ll show up here, or sync the ones you already
          have with Mudae.
        </p>
      </EmptyState>
    ) : (
      <EmptyState title={`${ownerName} hasn’t claimed anyone here yet`}>
        <p>Their claims in this server show up here, or sync the ones they have with Mudae.</p>
      </EmptyState>
    );
  }
  return (
    <section className="collection" aria-labelledby="collection-title" ref={sectionRef}>
      <div className="collection__header">
        <h2 className="collection__title" id="collection-title" tabIndex={-1} ref={titleRef}>
          {ownerName === null ? "Your collection" : `${possessive(ownerName)} collection`}
        </h2>
        <div className="collection__stats">
          <p className="collection__count">
            {shown.length === characters.length ? "" : `${shown.length} of `}
            {characters.length} {characters.length === 1 ? "character" : "characters"}
          </p>
          {kakera > 0 ? (
            <p className="collection__kakera">
              <KakeraIcon />
              {shownKakera === kakera ? "" : `${formatKakera(shownKakera)} of `}
              {formatKakera(kakera)}
              <span className="visually-hidden"> kakera</span>
            </p>
          ) : null}
        </div>
      </div>
      <CollectionToolbar
        key={toolbarKey}
        view={view}
        series={seriesCounts}
        characters={characters}
        onChange={update}
      />
      {shown.length === 0 ? (
        <div className="collection__empty">
          <p>No characters match.</p>
          <button className="button button--ghost button--small" type="button" onClick={clearAll}>
            Clear search and filters
          </button>
        </div>
      ) : (
        <ul className="collection-grid" data-card-size={cardSize} ref={gridRef}>
          {shown.map((character) => (
            <CharacterCard
              key={character.id}
              character={character}
              copied={copied.has(character.uniqueName)}
              onCopyName={onCopyName}
              copyHintId={copyHintId}
            />
          ))}
        </ul>
      )}
      {createPortal(
        <CursorTip id={copyHintId} areaRef={sectionRef} selector=".character-card__name">
          Click to copy · Shift-click to add or remove
        </CursorTip>,
        document.body,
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
