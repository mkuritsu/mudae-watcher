import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import type { KakeraRange, SeriesCount } from "../collection/browse.ts";
import { isKakeraFiltered } from "../collection/browse.ts";
import { formatKakeraRange } from "../collection/kakera.ts";
import { FilterPopover } from "./filter-popover.tsx";
import { KakeraFilter } from "./kakera-filter.tsx";
import { SeriesFilter } from "./series-filter.tsx";

type CollectionFilterProps = {
  characters: ReadonlyArray<CollectionCharacter>;
  otherCharacters: ReadonlyArray<CollectionCharacter>;
  series: ReadonlyArray<SeriesCount>;
  enabled: ReadonlySet<string>;
  range: KakeraRange;
  onSeriesChange: (enabled: ReadonlySet<string>) => void;
  onRangeChange: (range: KakeraRange) => void;
};

function filterLabel(hiddenSeries: number, range: KakeraRange) {
  const active = [
    hiddenSeries > 0 ? `${hiddenSeries} series hidden` : null,
    isKakeraFiltered(range) ? `kakera ${formatKakeraRange(range)}` : null,
  ].filter((part) => part !== null);
  return { label: ["Filters", ...active].join(", "), count: active.length };
}

export function CollectionFilter({
  characters,
  otherCharacters,
  series,
  enabled,
  range,
  onSeriesChange,
  onRangeChange,
}: CollectionFilterProps) {
  const { label, count } = filterLabel(series.length - enabled.size, range);

  return (
    <FilterPopover label={label} count={count}>
      <KakeraFilter
        characters={characters}
        otherCharacters={otherCharacters}
        range={range}
        onChange={onRangeChange}
      />
      <SeriesFilter series={series} enabled={enabled} onChange={onSeriesChange} />
    </FilterPopover>
  );
}
