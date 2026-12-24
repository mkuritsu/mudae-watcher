import type { LogKind } from "@mudae-watcher/api-contract";
import { useId } from "react";

import { FilterPopover } from "./filter-popover.tsx";

type LogFilterProps = {
  value: LogKind | undefined;
  onChange: (value: LogKind | undefined) => void;
};

const OPTIONS: ReadonlyArray<{ label: string; value: LogKind | undefined }> = [
  { label: "All", value: undefined },
  { label: "Rolls", value: "roll" },
  { label: "Claims", value: "claim" },
  { label: "Gifts", value: "gift" },
  { label: "Trades", value: "trade" },
  { label: "Divorces", value: "divorce" },
];

export function LogFilter({ value, onChange }: LogFilterProps) {
  const name = useId();
  const titleId = useId();
  const active = OPTIONS.find((option) => option.value === value && value !== undefined);
  return (
    <FilterPopover
      label={active ? `Filters, ${active.label.toLowerCase()}` : "Filters"}
      count={active ? 1 : 0}
    >
      <section className="filter-section" aria-labelledby={titleId}>
        <div className="filter-section__header">
          <h3 className="filter-section__title" id={titleId}>
            Events
          </h3>
        </div>
        <div className="segments log-filter" role="radiogroup" aria-labelledby={titleId}>
          {OPTIONS.map((option) => (
            <label className="segments__option" key={option.label}>
              <input
                className="visually-hidden"
                type="radio"
                name={name}
                checked={value === option.value}
                onChange={() => {
                  onChange(option.value);
                }}
              />
              {option.label}
            </label>
          ))}
        </div>
      </section>
    </FilterPopover>
  );
}
