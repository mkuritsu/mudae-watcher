import type { ClaimedFilter as Claimed } from "@mudae-watcher/api-contract";
import { useId } from "react";

type ClaimedFilterProps = {
  value: Claimed | undefined;
  onChange: (value: Claimed | undefined) => void;
  showMine: boolean;
  onShowMineChange: (showMine: boolean) => void;
};

const OPTIONS: ReadonlyArray<{ label: string; value: Claimed | undefined }> = [
  { label: "All", value: undefined },
  { label: "Claimed", value: "yes" },
  { label: "Unclaimed", value: "no" },
];

export function ClaimedFilter({ value, onChange, showMine, onShowMineChange }: ClaimedFilterProps) {
  const titleId = useId();
  const name = useId();

  return (
    <section className="filter-section" aria-labelledby={titleId}>
      <div className="filter-section__header">
        <h3 className="filter-section__title" id={titleId}>
          In this server
        </h3>
      </div>
      <div className="segments" role="radiogroup" aria-labelledby={titleId}>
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
      <label className="series-option">
        <input
          className="checkbox"
          type="checkbox"
          checked={showMine && value !== "no"}
          disabled={value === "no"}
          onChange={(event) => {
            onShowMineChange(event.target.checked);
          }}
        />
        <span className="series-option__name">Claimed by me</span>
      </label>
    </section>
  );
}
