import { MAX_CATALOG_SEARCH_LENGTH, MAX_CATALOG_SERIES } from "@mudae-watcher/api-contract";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";

import { mostUsedSeries, recordSeriesUse } from "../catalog/series-history.ts";
import { catalogSeriesQuery } from "../queries.ts";
import { isTouchScreen } from "../touch.ts";
import { useDebounced } from "../use-debounced.ts";

type CatalogSeriesFilterProps = {
  selected: ReadonlyArray<string>;
  onChange: (selected: ReadonlyArray<string>) => void;
};

const FIND_DELAY_MS = 200;
const numberFormat = new Intl.NumberFormat("en");

export function CatalogSeriesFilter({ selected, onChange }: CatalogSeriesFilterProps) {
  const [find, setFind] = useState("");
  const findRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [mostUsed, setMostUsed] = useState(mostUsedSeries);
  const search = useDebounced(find.trim(), FIND_DELAY_MS);
  const finding = find.trim() !== "" && search !== "";
  const { data, isError } = useQuery({ ...catalogSeriesQuery(search), enabled: finding });
  const chosen = new Set(selected);
  const full = chosen.size >= MAX_CATALOG_SERIES;
  const found = finding ? data : undefined;
  const listed: ReadonlyArray<{ series: string; count?: number }> = finding
    ? (found?.series ?? [])
    : mostUsed.map((series) => ({ series }));
  const unlisted = found ? found.total - found.series.length : 0;

  useEffect(() => {
    if (!isTouchScreen()) {
      findRef.current?.focus();
    }
  }, []);

  function toggleSeries(name: string) {
    if (chosen.has(name)) {
      onChange(selected.filter((series) => series !== name));
      return;
    }
    recordSeriesUse(name);
    onChange([...selected, name]);
  }

  return (
    <section className="filter-section series-filter" aria-labelledby={titleId}>
      <div className="filter-section__header">
        <h3 className="filter-section__title" id={titleId}>
          Series
        </h3>
        <span className="filter-section__summary">
          {chosen.size === 0
            ? "All shown"
            : `Only ${chosen.size}${full ? " (the most at once)" : ""}`}
        </span>
        <button
          className="filter-section__action"
          type="button"
          disabled={chosen.size === 0}
          onClick={() => {
            onChange([]);
          }}
        >
          Show all
        </button>
      </div>
      <input
        className="series-filter__find"
        type="search"
        ref={findRef}
        value={find}
        maxLength={MAX_CATALOG_SEARCH_LENGTH}
        placeholder="Find a series"
        aria-label="Find a series"
        onChange={(event) => {
          const text = event.target.value;
          setFind(text);
          if (text.trim() === "") {
            setMostUsed(mostUsedSeries());
          }
        }}
      />
      {finding && isError ? (
        <p className="filter-section__empty" role="alert">
          Couldn’t load the series.
        </p>
      ) : null}
      {found?.total === 0 ? <p className="filter-section__empty">No series match.</p> : null}
      {!finding && mostUsed.length === 0 ? (
        <p className="filter-section__empty">The series you use most will show up here.</p>
      ) : null}
      {listed.length > 0 ? (
        <ul
          className="series-filter__list series-filter__list--picking"
          aria-label={finding ? "Series found" : "Series you use most"}
        >
          {listed.map(({ series: name, count }) => (
            <li key={name}>
              <label className="series-option">
                <input
                  className="checkbox"
                  type="checkbox"
                  checked={chosen.has(name)}
                  disabled={full && !chosen.has(name)}
                  onChange={() => {
                    toggleSeries(name);
                  }}
                />
                <span className="series-option__name" title={name}>
                  {name}
                </span>
                {count === undefined ? null : (
                  <span className="series-option__count">{numberFormat.format(count)}</span>
                )}
              </label>
            </li>
          ))}
          {unlisted > 0 ? (
            <li className="series-filter__more">
              {numberFormat.format(unlisted)} more, search to find them
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}
