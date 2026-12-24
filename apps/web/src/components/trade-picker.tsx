import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useDeferredValue, useId, useMemo, useState } from "react";

import type { CollectionView } from "../collection/browse.ts";
import { browseCollection, countSeries } from "../collection/browse.ts";
import { collectionQuery } from "../queries.ts";
import { possessive } from "../sync/progress.ts";
import type { OfferedCharacter } from "../trading/offers.ts";
import { isFull } from "../trading/offers.ts";
import { CollectionToolbar } from "./collection-toolbar.tsx";
import { Pagination } from "./pagination.tsx";
import { TradeCard } from "./trade-card.tsx";

const PAGE_SIZE = 24;

const INITIAL_VIEW: CollectionView = {
  query: "",
  sort: undefined,
  order: undefined,
  onlySeries: [],
  hiddenSeries: [],
  kakeraMin: undefined,
  kakeraMax: undefined,
};

export type PickerSide = {
  name: string | null;
  userId: string;
  offer: ReadonlyArray<OfferedCharacter>;
  onToggle?: ((character: CollectionCharacter) => void) | undefined;
  locked?: string | undefined;
};

type TradePickerProps = {
  guildId: string;
  sides: readonly [PickerSide, PickerSide];
};

export function TradePicker({ guildId, sides }: TradePickerProps) {
  const [shown, setShown] = useState(0);
  const name = useId();
  const side = sides[shown] ?? sides[0];

  return (
    <section className="trade-picker" aria-label="Collections">
      <div className="segments trade-picker__tabs" role="radiogroup" aria-label="Collection">
        {sides.map((option, index) => (
          <label className="segments__option" key={option.userId}>
            <input
              className="visually-hidden"
              type="radio"
              name={name}
              checked={index === shown}
              onChange={() => {
                setShown(index);
              }}
            />
            {option.name === null ? "Your collection" : `${possessive(option.name)} collection`}
          </label>
        ))}
      </div>
      <PickerCollection key={side.userId} guildId={guildId} side={side} />
    </section>
  );
}

function PickerCollection({ guildId, side }: { guildId: string; side: PickerSide }) {
  const { data: characters } = useSuspenseQuery(collectionQuery(guildId, side.userId));
  const [view, setView] = useState(INITIAL_VIEW);
  const [toolbarKey, setToolbarKey] = useState(0);
  const [page, setPage] = useState(1);
  const query = useDeferredValue(view.query);
  const matches = useMemo(
    () => browseCollection(characters, { ...view, query }),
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
        onChange={(patch) => {
          setView((previous) => ({ ...previous, ...patch }));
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
              setView(INITIAL_VIEW);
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
      <Pagination page={current} pageCount={pageCount} onChange={setPage} />
    </>
  );
}
