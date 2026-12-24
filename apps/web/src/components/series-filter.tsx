import { foldText } from "@mudae-watcher/character-search";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { SeriesCount } from "../collection/browse.ts";
import { isTouchScreen } from "../touch.ts";

type SeriesFilterProps = {
  series: ReadonlyArray<SeriesCount>;
  enabled: ReadonlySet<string>;
  onChange: (enabled: ReadonlySet<string>) => void;
};

export function SeriesFilter({ series, enabled, onChange }: SeriesFilterProps) {
  const [find, setFind] = useState("");
  const findRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const disabled = series.length - enabled.size;

  const shown = useMemo(() => {
    const needle = foldText(find.trim());
    return needle ? series.filter((entry) => foldText(entry.series).includes(needle)) : series;
  }, [series, find]);

  useEffect(() => {
    if (!isTouchScreen()) {
      findRef.current?.focus();
    }
  }, []);

  function setAll(on: boolean) {
    onChange(new Set(on ? series.map((entry) => entry.series) : []));
  }

  function toggleSeries(name: string) {
    const next = new Set(enabled);
    if (!next.delete(name)) {
      next.add(name);
    }
    onChange(next);
  }

  return (
    <section className="filter-section series-filter" aria-labelledby={titleId}>
      <div className="filter-section__header">
        <h3 className="filter-section__title" id={titleId}>
          Series
        </h3>
        <span className="filter-section__summary">
          {enabled.size} of {series.length} shown
        </span>
        <button
          className="filter-section__action"
          type="button"
          disabled={disabled === 0}
          onClick={() => {
            setAll(true);
          }}
        >
          Enable all
        </button>
        <button
          className="filter-section__action"
          type="button"
          disabled={enabled.size === 0}
          onClick={() => {
            setAll(false);
          }}
        >
          Disable all
        </button>
      </div>
      <input
        className="series-filter__find"
        type="search"
        ref={findRef}
        value={find}
        placeholder="Find a series"
        aria-label="Find a series"
        onChange={(event) => {
          setFind(event.target.value);
        }}
      />
      {shown.length === 0 ? (
        <p className="filter-section__empty">No series match.</p>
      ) : (
        <ul className="series-filter__list">
          {shown.map(({ series: name, count }) => (
            <li key={name}>
              <label className="series-option">
                <input
                  className="checkbox"
                  type="checkbox"
                  checked={enabled.has(name)}
                  onChange={() => {
                    toggleSeries(name);
                  }}
                />
                <span className="series-option__name" title={name}>
                  {name}
                </span>
                <span className="series-option__count">{count}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
