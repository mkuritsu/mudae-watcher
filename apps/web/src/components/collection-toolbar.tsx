import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { useMemo, useState } from "react";

import type { CollectionView, SeriesCount, SortKey } from "../collection/browse.ts";
import {
  DEFAULT_SORT,
  SORT_KEYS,
  countSeries,
  defaultOrder,
  enabledSeries,
  seriesFilterFor,
} from "../collection/browse.ts";
import { CollectionFilter } from "./collection-filter.tsx";
import { CollectionSearch } from "./collection-search.tsx";
import { SortMenu } from "./sort-menu.tsx";

type CollectionToolbarProps = {
  view: CollectionView;
  series: ReadonlyArray<SeriesCount>;
  characters: ReadonlyArray<CollectionCharacter>;
  otherCharacters?: ReadonlyArray<CollectionCharacter> | undefined;
  defaultSort?: SortKey | undefined;
  onChange: (patch: Partial<CollectionView>) => void;
};

const NO_CHARACTERS: ReadonlyArray<CollectionCharacter> = [];

export function CollectionToolbar({
  view,
  series,
  characters,
  otherCharacters = NO_CHARACTERS,
  defaultSort = DEFAULT_SORT,
  onChange,
}: CollectionToolbarProps) {
  const [query, setQuery] = useState(view.query);
  const searching = query.trim() !== "";
  const sort = view.sort ?? (searching ? undefined : defaultSort);
  const order = sort ? (view.order ?? defaultOrder(sort)) : undefined;
  const allSeries = useMemo(() => series.map((entry) => entry.series), [series]);
  const enabled = useMemo(
    () => enabledSeries(allSeries, view.onlySeries, view.hiddenSeries),
    [allSeries, view.onlySeries, view.hiddenSeries],
  );
  const otherSeries = useMemo(() => {
    const listed = new Set(allSeries);
    return countSeries(otherCharacters)
      .map((entry) => entry.series)
      .filter((name) => !listed.has(name));
  }, [allSeries, otherCharacters]);

  function changeSeries(next: ReadonlySet<string>) {
    const others = enabledSeries(otherSeries, view.onlySeries, view.hiddenSeries);
    onChange(seriesFilterFor([...allSeries, ...otherSeries], new Set([...next, ...others])));
  }

  return (
    <div className="collection-toolbar">
      <CollectionSearch
        value={query}
        onChange={(text) => {
          setQuery(text);
          onChange({ query: text });
        }}
      />
      <div className="collection-toolbar__controls">
        <SortMenu
          keys={SORT_KEYS}
          sort={sort}
          order={order}
          searching={searching}
          onChange={onChange}
        />
        <CollectionFilter
          characters={characters}
          otherCharacters={otherCharacters}
          series={series}
          enabled={enabled}
          hiddenGenders={view.hiddenGenders}
          range={{ kakeraMin: view.kakeraMin, kakeraMax: view.kakeraMax }}
          onSeriesChange={changeSeries}
          onGendersChange={(hiddenGenders) => {
            onChange({ hiddenGenders });
          }}
          onRangeChange={onChange}
        />
      </div>
    </div>
  );
}
