import type { CollectionCharacter, Gender } from "@mudae-watcher/api-contract";

import type { KakeraRange, SeriesCount } from "../collection/browse.ts";
import { isKakeraFiltered } from "../collection/browse.ts";
import { hiddenGendersLabel } from "../collection/genders.ts";
import { formatKakeraRange } from "../collection/kakera.ts";
import { FilterPopover } from "./filter-popover.tsx";
import { GenderFilter } from "./gender-filter.tsx";
import { KakeraFilter } from "./kakera-filter.tsx";
import { SeriesFilter } from "./series-filter.tsx";

type CollectionFilterProps = {
  characters: ReadonlyArray<CollectionCharacter>;
  otherCharacters: ReadonlyArray<CollectionCharacter>;
  series: ReadonlyArray<SeriesCount>;
  enabled: ReadonlySet<string>;
  hiddenGenders: ReadonlyArray<Gender>;
  range: KakeraRange;
  onSeriesChange: (enabled: ReadonlySet<string>) => void;
  onGendersChange: (hidden: ReadonlyArray<Gender>) => void;
  onRangeChange: (range: KakeraRange) => void;
};

function filterLabel(
  hiddenSeries: number,
  hiddenGenders: ReadonlyArray<Gender>,
  range: KakeraRange,
) {
  const active = [
    hiddenSeries > 0 ? `${hiddenSeries} series hidden` : null,
    hiddenGendersLabel(hiddenGenders),
    isKakeraFiltered(range) ? `kakera ${formatKakeraRange(range)}` : null,
  ].filter((part) => part !== null);
  return { label: ["Filters", ...active].join(", "), count: active.length };
}

export function CollectionFilter({
  characters,
  otherCharacters,
  series,
  enabled,
  hiddenGenders,
  range,
  onSeriesChange,
  onGendersChange,
  onRangeChange,
}: CollectionFilterProps) {
  const { label, count } = filterLabel(series.length - enabled.size, hiddenGenders, range);

  return (
    <FilterPopover label={label} count={count}>
      <KakeraFilter
        characters={characters}
        otherCharacters={otherCharacters}
        range={range}
        onChange={onRangeChange}
      />
      <GenderFilter hidden={hiddenGenders} onChange={onGendersChange} />
      <SeriesFilter series={series} enabled={enabled} onChange={onSeriesChange} />
    </FilterPopover>
  );
}
