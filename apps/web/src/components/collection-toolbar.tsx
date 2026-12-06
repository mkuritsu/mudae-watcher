import { useMemo, useState } from "react";

import type { CollectionView, SeriesCount } from "../collection/browse.ts";
import {
  DEFAULT_SORT,
  defaultOrder,
  enabledSeries,
  seriesFilterFor,
} from "../collection/browse.ts";
import { CollectionSearch } from "./collection-search.tsx";
import { SeriesFilter } from "./series-filter.tsx";
import { SortMenu } from "./sort-menu.tsx";

type CollectionToolbarProps = {
  view: CollectionView;
  series: ReadonlyArray<SeriesCount>;
  onChange: (patch: Partial<CollectionView>) => void;
};

export function CollectionToolbar({ view, series, onChange }: CollectionToolbarProps) {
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
        <SortMenu sort={sort} order={order} searching={searching} onChange={onChange} />
        <SeriesFilter
          series={series}
          enabled={enabled}
          onChange={(next) => {
            onChange(seriesFilterFor(allSeries, next));
          }}
        />
      </div>
    </div>
  );
}
