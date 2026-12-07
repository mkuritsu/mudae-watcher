import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import type { KakeraRange, SeriesCount } from "../collection/browse.ts";
import { isKakeraFiltered } from "../collection/browse.ts";
import { formatKakeraRange } from "../collection/kakera.ts";
import { KakeraFilter } from "./kakera-filter.tsx";
import { SeriesFilter } from "./series-filter.tsx";
import { usePopover } from "./use-popover.ts";

type CollectionFilterProps = {
  characters: ReadonlyArray<CollectionCharacter>;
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
  series,
  enabled,
  range,
  onSeriesChange,
  onRangeChange,
}: CollectionFilterProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const { label, count } = filterLabel(series.length - enabled.size, range);

  return (
    <div className="toolbar-popover toolbar-popover--wide" ref={rootRef}>
      <button
        className={`toolbar-button${count > 0 ? " toolbar-button--active" : ""}`}
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" />
        </svg>
        <span className="toolbar-button__label">Filters</span>
        {count > 0 ? (
          <span className="toolbar-button__badge" aria-hidden="true">
            {count}
          </span>
        ) : null}
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel collection-filter"
          id={panelId}
          role="dialog"
          aria-label="Filters"
        >
          <KakeraFilter characters={characters} range={range} onChange={onRangeChange} />
          <SeriesFilter series={series} enabled={enabled} onChange={onSeriesChange} />
        </div>
      ) : null}
    </div>
  );
}
