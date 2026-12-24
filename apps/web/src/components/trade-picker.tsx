import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";
import { useDeferredValue, useId, useMemo, useState } from "react";

import type { CollectionView, SortKey } from "../collection/browse.ts";
import { browseCollection, countSeries } from "../collection/browse.ts";
import { collectionQuery } from "../queries.ts";
import { possessive } from "../sync/progress.ts";
import type { OfferedCharacter } from "../trading/offers.ts";
import { isFull } from "../trading/offers.ts";
import { CollectionToolbar } from "./collection-toolbar.tsx";
import { Pagination } from "./pagination.tsx";
import { TradeCard } from "./trade-card.tsx";

const PAGE_SIZE = 24;

const DEFAULT_SORT: SortKey = "kakera";

export const INITIAL_VIEW: CollectionView = {
  query: "",
  sort: undefined,
  order: undefined,
  onlySeries: [],
  hiddenSeries: [],
  hiddenGenders: [],
  kakeraMin: undefined,
  kakeraMax: undefined,
};

export type PickerSide = {
  name: string | null;
  userId: string;
  offer: ReadonlyArray<OfferedCharacter>;
  onToggle?: ((character: OfferedCharacter) => void) | undefined;
  locked?: string | undefined;
};

export type PickerProps = {
  guildId: string;
  sides: readonly [PickerSide, PickerSide];
  shown: number;
  view: CollectionView;
  onViewChange: Dispatch<SetStateAction<CollectionView>>;
};

type TradePickerProps = PickerProps & { onShow: (index: number) => void };

export function collectionTitle({ name }: PickerSide): string {
  return name === null ? "Your collection" : `${possessive(name)} collection`;
}

export function TradePicker({ onShow, ...picker }: TradePickerProps) {
  const name = useId();

  return (
    <section className="trade-picker" aria-label="Collections">
      <div className="segments trade-picker__tabs" role="radiogroup" aria-label="Collection">
        {picker.sides.map((side, index) => (
          <label className="segments__option" key={side.userId}>
            <input
              className="visually-hidden"
              type="radio"
              name={name}
              checked={index === picker.shown}
              onChange={() => {
                onShow(index);
              }}
            />
            {collectionTitle(side)}
          </label>
        ))}
      </div>
      <PickerCollection {...picker} />
    </section>
  );
}

type PickerCollectionProps = PickerProps & { onPageChange?: () => void };

export function PickerCollection({
  guildId,
  sides,
  shown,
  view,
  onViewChange,
  onPageChange,
}: PickerCollectionProps) {
  const { data: own } = useSuspenseQuery(collectionQuery(guildId, sides[0].userId));
  const { data: theirs } = useSuspenseQuery(collectionQuery(guildId, sides[1].userId));
  const side = sides[shown] ?? sides[0];
  const [characters, otherCharacters] = shown === 0 ? [own, theirs] : [theirs, own];

  return (
    <SideCollection
      key={side.userId}
      side={side}
      characters={characters}
      otherCharacters={otherCharacters}
      view={view}
      onViewChange={onViewChange}
      onPageChange={onPageChange}
    />
  );
}

type SideCollectionProps = {
  side: PickerSide;
  characters: ReadonlyArray<CollectionCharacter>;
  otherCharacters: ReadonlyArray<CollectionCharacter>;
  view: CollectionView;
  onViewChange: Dispatch<SetStateAction<CollectionView>>;
  onPageChange: (() => void) | undefined;
};

function SideCollection({
  side,
  characters,
  otherCharacters,
  view,
  onViewChange,
  onPageChange,
}: SideCollectionProps) {
  const [toolbarKey, setToolbarKey] = useState(0);
  const [page, setPage] = useState(1);
  const query = useDeferredValue(view.query);
  const matches = useMemo(
    () => browseCollection(characters, { ...view, query }, DEFAULT_SORT),
    [characters, view, query],
  );
  const series = useMemo(() => countSeries(characters), [characters]);
  const offered = useMemo(() => new Set(side.offer.map(({ id }) => id)), [side.offer]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const { onToggle } = side;
  const full = isFull(side.offer);

  if (characters.length === 0) {
    return (
      <p className="collection__empty">
        {side.name === null ? "You haven’t" : `${side.name} hasn’t`} claimed anyone here yet.
      </p>
    );
  }
  return (
    <>
      <CollectionToolbar
        key={toolbarKey}
        view={view}
        series={series}
        characters={characters}
        otherCharacters={otherCharacters}
        defaultSort={DEFAULT_SORT}
        onChange={(patch) => {
          onViewChange((previous) => ({ ...previous, ...patch }));
          setPage(1);
        }}
      />
      {side.locked ? <p className="trade-picker__note">{side.locked}</p> : null}
      {matches.length === 0 ? (
        <div className="collection__empty">
          <p>No characters match.</p>
          <button
            className="button button--ghost button--small"
            type="button"
            onClick={() => {
              onViewChange(INITIAL_VIEW);
              setToolbarKey((key) => key + 1);
            }}
          >
            Clear search and filters
          </button>
        </div>
      ) : (
        <ul className="trade-picker__grid">
          {matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((character) => {
            const isOffered = offered.has(character.id);
            return (
              <TradeCard
                key={character.id}
                character={character}
                offered={isOffered}
                disabled={full && !isOffered}
                action={`${isOffered ? "Remove" : "Add"} ${character.name}`}
                onPick={
                  onToggle &&
                  (() => {
                    onToggle(character);
                  })
                }
              />
            );
          })}
        </ul>
      )}
      <Pagination
        page={current}
        pageCount={pageCount}
        onChange={(next) => {
          setPage(next);
          onPageChange?.();
        }}
      />
    </>
  );
}
