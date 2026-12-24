import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { KakeraRange } from "../collection/browse.ts";
import { inKakeraRange, isKakeraFiltered } from "../collection/browse.ts";
import { formatKakera, kakeraRange, kakeraStops, rangeThumbs } from "../collection/kakera.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";

type KakeraFilterProps = {
  characters: ReadonlyArray<CollectionCharacter>;
  otherCharacters: ReadonlyArray<CollectionCharacter>;
  range: KakeraRange;
  onChange: (range: KakeraRange) => void;
};

const OPEN_RANGE: KakeraRange = { kakeraMin: undefined, kakeraMax: undefined };

function boundText(bound: number | undefined) {
  return bound === undefined ? "" : String(bound);
}

function parseBound(text: string): number | undefined {
  const value = Number.parseInt(text.replaceAll(/[^\d]/g, ""), 10);
  return Number.isSafeInteger(value) ? value : undefined;
}

function sameRange(a: KakeraRange, b: KakeraRange) {
  return a.kakeraMin === b.kakeraMin && a.kakeraMax === b.kakeraMax;
}

// The range is drafted here and only applied once a thumb is let go or a field is left, so
// dragging never re-sorts the whole collection on every step.
export function KakeraFilter({ characters, otherCharacters, range, onChange }: KakeraFilterProps) {
  const stops = useMemo(
    () => kakeraStops([...characters, ...otherCharacters]),
    [characters, otherCharacters],
  );
  const [draft, setDraft] = useState(range);
  const [minText, setMinText] = useState(boundText(range.kakeraMin));
  const [maxText, setMaxText] = useState(boundText(range.kakeraMax));
  const titleId = useId();
  const latest = useRef({ stops, minText, maxText, range, onChange });
  const inRange = characters.filter(({ kakera }) => inKakeraRange(kakera, draft)).length;
  const unvalued = characters.filter(({ kakera }) => kakera === null).length;

  useEffect(() => {
    latest.current = { stops, minText, maxText, range, onChange };
  }, [stops, minText, maxText, range, onChange]);

  // Applies what the fields hold when the panel closes before they are left.
  useEffect(
    () => () => {
      const fields = latest.current;
      const next = kakeraRange(
        fields.stops,
        parseBound(fields.minText),
        parseBound(fields.maxText),
      );
      if (!sameRange(next, fields.range)) {
        fields.onChange(next);
      }
    },
    [],
  );

  function show(next: KakeraRange) {
    setDraft(next);
    setMinText(boundText(next.kakeraMin));
    setMaxText(boundText(next.kakeraMax));
  }

  function apply(next: KakeraRange) {
    show(next);
    if (!sameRange(next, range)) {
      onChange(next);
    }
  }

  function applyFields() {
    apply(kakeraRange(stops, parseBound(minText), parseBound(maxText)));
  }

  function onFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      applyFields();
    }
  }

  const header = (
    <div className="filter-section__header">
      <h3 className="filter-section__title filter-section__title--kakera" id={titleId}>
        <KakeraIcon />
        Kakera
      </h3>
      {stops.length === 0 ? null : (
        <>
          <span className="filter-section__summary">
            {inRange} of {characters.length} shown
          </span>
          <button
            className="filter-section__action"
            type="button"
            disabled={!isKakeraFiltered(draft)}
            onClick={() => {
              apply(OPEN_RANGE);
            }}
          >
            Reset
          </button>
        </>
      )}
    </div>
  );
  if (stops.length === 0) {
    return (
      <section className="filter-section kakera-filter" aria-labelledby={titleId}>
        {header}
        <p className="filter-section__empty">
          No kakera values yet. Claims and syncs with <code>$mmkm</code> fill them in.
        </p>
      </section>
    );
  }
  const lowest = stops[0] ?? 0;
  const highest = stops.at(-1) ?? 0;
  return (
    <section className="filter-section kakera-filter" aria-labelledby={titleId}>
      {header}
      <div className="kakera-filter__fields">
        <label className="kakera-field">
          <span className="kakera-field__label">Min</span>
          <input
            className="kakera-field__input"
            type="text"
            inputMode="numeric"
            value={minText}
            placeholder={formatKakera(lowest)}
            onChange={(event) => {
              setMinText(event.target.value);
            }}
            onBlur={applyFields}
            onKeyDown={onFieldKeyDown}
          />
        </label>
        <span className="kakera-filter__dash" aria-hidden="true">
          –
        </span>
        <label className="kakera-field">
          <span className="kakera-field__label">Max</span>
          <input
            className="kakera-field__input"
            type="text"
            inputMode="numeric"
            value={maxText}
            placeholder={formatKakera(highest)}
            onChange={(event) => {
              setMaxText(event.target.value);
            }}
            onBlur={applyFields}
            onKeyDown={onFieldKeyDown}
          />
        </label>
      </div>
      {stops.length > 1 ? (
        <RangeSlider
          stops={stops}
          range={draft}
          onInput={show}
          onCommit={() => {
            apply(draft);
          }}
        />
      ) : null}
      {unvalued > 0 ? (
        <p className="kakera-filter__note">
          {unvalued} {unvalued === 1 ? "character" : "characters"} without a value{" "}
          {unvalued === 1 ? "is" : "are"} left out by any range.
        </p>
      ) : null}
    </section>
  );
}

type RangeSliderProps = {
  stops: ReadonlyArray<number>;
  range: KakeraRange;
  onInput: (range: KakeraRange) => void;
  onCommit: () => void;
};

// Two native range inputs over one rail, stepping through the collection's own values, so every
// step changes what is shown. The fill spans the thumbs (--from and --to, 0 to 1).
function RangeSlider({ stops, range, onInput, onCommit }: RangeSliderProps) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const last = stops.length - 1;
  const { low, high } = rangeThumbs(stops, range);

  useLayoutEffect(() => {
    sliderRef.current?.style.setProperty("--from", String(low / last));
    sliderRef.current?.style.setProperty("--to", String(high / last));
  }, [low, high, last]);

  function move(index: number, thumb: "low" | "high") {
    const lowIndex = thumb === "low" ? Math.min(index, high) : low;
    const highIndex = thumb === "high" ? Math.max(index, low) : high;
    onInput(kakeraRange(stops, stops[lowIndex], stops[highIndex]));
  }

  const commitEvents = { onPointerUp: onCommit, onKeyUp: onCommit };
  return (
    <div className="kakera-slider" ref={sliderRef}>
      <input
        className="kakera-slider__input"
        type="range"
        min={0}
        max={last}
        step={1}
        value={low}
        aria-label="Minimum kakera"
        aria-valuetext={formatKakera(stops[low] ?? 0)}
        // Both thumbs at the end: the minimum must stay reachable.
        data-raised={low === last ? "" : undefined}
        onChange={(event) => {
          move(event.target.valueAsNumber, "low");
        }}
        {...commitEvents}
      />
      <input
        className="kakera-slider__input"
        type="range"
        min={0}
        max={last}
        step={1}
        value={high}
        aria-label="Maximum kakera"
        aria-valuetext={formatKakera(stops[high] ?? 0)}
        onChange={(event) => {
          move(event.target.valueAsNumber, "high");
        }}
        {...commitEvents}
      />
    </div>
  );
}
