import { useEffect, useMemo, useRef, useState } from "react";

import type { SeriesCount } from "../collection/browse.ts";
import { usePopover } from "./use-popover.ts";

type SeriesFilterProps = {
  series: ReadonlyArray<SeriesCount>;
  enabled: ReadonlySet<string>;
  onChange: (enabled: ReadonlySet<string>) => void;
};

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mark}/gu, "")
    .toLowerCase();
}

export function SeriesFilter({ series, enabled, onChange }: SeriesFilterProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const [find, setFind] = useState("");
  const findRef = useRef<HTMLInputElement>(null);
  const disabled = series.length - enabled.size;

  const shown = useMemo(() => {
    const needle = normalize(find.trim());
    return needle ? series.filter((entry) => normalize(entry.series).includes(needle)) : series;
  }, [series, find]);

  useEffect(() => {
    if (open) {
      findRef.current?.focus();
    }
  }, [open]);

  // Enable all and Disable all act on the series the find box shows.
  function setShown(on: boolean) {
    const next = new Set(enabled);
    for (const entry of shown) {
      if (on) {
        next.add(entry.series);
      } else {
        next.delete(entry.series);
      }
    }
    onChange(next);
  }

  function toggleSeries(name: string) {
    const next = new Set(enabled);
    if (!next.delete(name)) {
      next.add(name);
    }
    onChange(next);
  }

  return (
    <div className="toolbar-popover toolbar-popover--wide" ref={rootRef}>
      <button
        className={`toolbar-button${disabled > 0 ? " toolbar-button--active" : ""}`}
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={disabled > 0 ? `Series, ${disabled} hidden` : "Series"}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" />
        </svg>
        Series
        {disabled > 0 ? (
          <span className="toolbar-button__badge" aria-hidden="true">
            {disabled}
          </span>
        ) : null}
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel series-filter"
          id={panelId}
          role="dialog"
          aria-label="Filter by series"
        >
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
          <div className="series-filter__actions">
            <span className="series-filter__summary">
              {enabled.size} of {series.length} shown
            </span>
            <button
              className="series-filter__action"
              type="button"
              disabled={shown.length === 0}
              onClick={() => {
                setShown(true);
              }}
            >
              Enable all
            </button>
            <button
              className="series-filter__action"
              type="button"
              disabled={shown.length === 0}
              onClick={() => {
                setShown(false);
              }}
            >
              Disable all
            </button>
          </div>
          {shown.length === 0 ? (
            <p className="series-filter__empty">No series match.</p>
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
        </div>
      ) : null}
    </div>
  );
}
