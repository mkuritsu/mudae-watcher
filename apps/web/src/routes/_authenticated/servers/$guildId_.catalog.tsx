import { CATALOG_SORTS, MAX_CATALOG_SEARCH_LENGTH } from "@mudae-watcher/api-contract";
import type { CatalogCharacter } from "@mudae-watcher/api-contract";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { CatalogView } from "../../../catalog/view.ts";
import { activeFilters, INITIAL_VIEW, pageSizeFor, toQuery } from "../../../catalog/view.ts";
import { useCopyNames } from "../../../collection/use-copy-names.ts";
import { useEntrances } from "../../../collection/use-entrances.ts";
import { useFlip } from "../../../collection/use-flip.ts";
import { BackToTop } from "../../../components/back-to-top.tsx";
import { CatalogSeriesFilter } from "../../../components/catalog-series-filter.tsx";
import { CharacterCard } from "../../../components/character-card.tsx";
import { ClaimedFilter } from "../../../components/claimed-filter.tsx";
import { CollectionSearch } from "../../../components/collection-search.tsx";
import { CopyNotice } from "../../../components/copy-notice.tsx";
import { CursorTip } from "../../../components/cursor-tip.tsx";
import { FilterPopover } from "../../../components/filter-popover.tsx";
import { GenderFilter } from "../../../components/gender-filter.tsx";
import { PageLoading } from "../../../components/page-loading.tsx";
import { Pagination } from "../../../components/pagination.tsx";
import { ServerNotFound, ServerPage } from "../../../components/server-page.tsx";
import { SortMenu } from "../../../components/sort-menu.tsx";
import { catalogQuery } from "../../../queries.ts";
import { loadCatalog, loadGuild } from "../../../session.ts";
import { useSettings } from "../../../settings.ts";

const SEARCH_DELAY_MS = 250;
const NO_CHARACTERS: ReadonlyArray<CatalogCharacter> = [];
const numberFormat = new Intl.NumberFormat("en");

export const Route = createFileRoute("/_authenticated/servers/$guildId_/catalog")({
  loader: async ({ context: { queryClient }, params: { guildId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (guild.registered) {
      await loadCatalog(queryClient, guildId);
    }
  },
  component: CatalogPage,
  notFoundComponent: ServerNotFound,
});

function CatalogPage() {
  const { guildId } = Route.useParams();
  return (
    <ServerPage guildId={guildId}>{() => <Catalog key={guildId} guildId={guildId} />}</ServerPage>
  );
}

function Catalog({ guildId }: { guildId: string }) {
  const [view, setView] = useState(INITIAL_VIEW);
  const [searchText, setSearchText] = useState("");
  const [searchKey, setSearchKey] = useState(0);
  const { cardSize } = useSettings();
  const pageSize = pageSizeFor(cardSize);
  const query = toQuery(view, pageSize);
  const { data, isError, isPlaceholderData, refetch } = useQuery({
    ...catalogQuery(guildId, query),
    placeholderData: keepPreviousData,
  });
  const characters = data?.characters ?? NO_CHARACTERS;
  const total = data?.total ?? 0;
  const ids = useMemo(() => characters.map(({ id }) => id), [characters]);
  const copy = useCopyNames();
  const copied = useMemo(() => new Set(copy.names), [copy.names]);
  const copyHintId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const turningPage = useRef(false);
  const searching = searchText.trim() !== "";
  const sort = view.sort ?? (searching ? undefined : "name");

  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchText.trim();
      setView((current) =>
        current.search === search ? current : { ...current, search, start: 0 },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [searchText]);

  useLayoutEffect(() => {
    if (turningPage.current && !isPlaceholderData) {
      turningPage.current = false;
      window.scrollTo({ top: 0, behavior: "instant" });
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [characters, isPlaceholderData]);
  useFlip(gridRef, characters);
  useEntrances(gridRef, ids, ids);

  function update(patch: Partial<CatalogView>) {
    setView((current) => ({ ...current, start: 0, ...patch }));
  }

  function clearAll() {
    setSearchText("");
    setSearchKey((key) => key + 1);
    update({ search: "", series: [], hiddenGenders: [], claimed: undefined, showMine: true });
  }

  return (
    <>
      <div className="collection-head">
        <h1 className="page-title" id="catalog-title" tabIndex={-1} ref={titleRef}>
          Catalog
        </h1>
      </div>
      <section className="collection" aria-labelledby="catalog-title" ref={sectionRef}>
        <div className="collection__stats">
          <p className="collection__count" role="status">
            {data
              ? `${numberFormat.format(total)} ${total === 1 ? "character" : "characters"}`
              : ""}
          </p>
        </div>
        <div className="collection-toolbar">
          <CollectionSearch
            key={searchKey}
            value={searchText}
            onChange={(text) => {
              setSearchText(text.slice(0, MAX_CATALOG_SEARCH_LENGTH));
            }}
          />
          <div className="collection-toolbar__controls">
            <SortMenu
              keys={CATALOG_SORTS}
              sort={sort}
              order={sort ? query.order : undefined}
              searching={searching}
              onChange={update}
            />
            <FilterPopover {...activeFilters(view)}>
              <ClaimedFilter
                value={view.claimed}
                onChange={(claimed) => {
                  update({ claimed });
                }}
                showMine={view.showMine}
                onShowMineChange={(showMine) => {
                  update({ showMine });
                }}
              />
              <GenderFilter
                hidden={view.hiddenGenders}
                onChange={(hiddenGenders) => {
                  update({ hiddenGenders });
                }}
              />
              <CatalogSeriesFilter
                selected={view.series}
                onChange={(series) => {
                  update({ series });
                }}
              />
            </FilterPopover>
          </div>
        </div>
        {view.series.length > 0 ? (
          <ul className="series-chips" aria-label="Series shown">
            {view.series.map((name) => (
              <li key={name}>
                <button
                  className="series-chip"
                  type="button"
                  aria-label={`Stop filtering by ${name}`}
                  onClick={() => {
                    update({ series: view.series.filter((series) => series !== name) });
                  }}
                >
                  <span className="series-chip__name">{name}</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M7 7l10 10M17 7 7 17" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {isError ? (
          <div className="collection__empty" role="alert">
            <p>The characters couldn’t be loaded.</p>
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
        {!data && !isError ? <PageLoading /> : null}
        {data && characters.length === 0 ? (
          <div className="collection__empty">
            <p>No characters match.</p>
            <button className="button button--ghost button--small" type="button" onClick={clearAll}>
              Clear search and filters
            </button>
          </div>
        ) : null}
        {characters.length > 0 ? (
          <>
            <ul
              className="collection-grid catalog-grid"
              data-card-size={cardSize}
              data-stale={isPlaceholderData ? "" : undefined}
              aria-busy={isPlaceholderData}
              ref={gridRef}
            >
              {characters.map((character) => (
                <CharacterCard
                  key={character.id}
                  character={character}
                  owner={character.owner}
                  copied={copied.has(character.uniqueName)}
                  onCopyName={copy.copy}
                  copyHintId={copyHintId}
                />
              ))}
            </ul>
            <Pagination
              page={query.page}
              pageCount={Math.ceil(total / pageSize)}
              onChange={(page) => {
                turningPage.current = true;
                update({ start: (page - 1) * pageSize });
              }}
            />
          </>
        ) : null}
        {createPortal(
          <CursorTip id={copyHintId} areaRef={sectionRef} selector=".character-card__name">
            Click to copy · Shift-click to add or remove
          </CursorTip>,
          document.body,
        )}
        <BackToTop focusRef={titleRef} />
      </section>
      <CopyNotice notice={copy.notice} names={copy.names} shown={copy.noticeShown} />
    </>
  );
}
