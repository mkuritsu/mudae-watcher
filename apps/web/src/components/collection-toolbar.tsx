import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { useMemo, useState } from "react";

import type { CollectionView, SeriesCount } from "../collection/browse.ts";
import {
  DEFAULT_SORT,
  SORT_KEYS,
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
  onChange: (patch: Partial<CollectionView>) => void;
};

export function CollectionToolbar({ view, series, characters, onChange }: CollectionToolbarProps) {
  const [query, setQuery] = useState(view.query);
  const searching = query.trim() !== "";
  const sort = view.sort ?? (searching ? undefined : DEFAULT_SORT);
  const order = sort ? (view.order ?? defaultOrder(sort)) : undefined;
  const allSeries = useMemo(() => series.map((entry) => entry.series), [series]);
  const enabled = useMemo(
    () => enabledSeries(allSeries, view.onlySeries, view.hiddenSeries),
    [allSeries, view.onlySeries, view.hiddenSeries],
  );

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
          series={series}
          enabled={enabled}
          range={{ kakeraMin: view.kakeraMin, kakeraMax: view.kakeraMax }}
          onSeriesChange={(next) => {
            onChange(seriesFilterFor(allSeries, next));
          }}
          onRangeChange={onChange}
        />
      </div>
    </div>
  );
}
