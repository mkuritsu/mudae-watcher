import type { Gender } from "@mudae-watcher/api-contract";
import { GENDERS } from "@mudae-watcher/api-contract";
import { useId } from "react";

import { toggleGender } from "../collection/genders.ts";

type GenderFilterProps = {
  hidden: ReadonlyArray<Gender>;
  onChange: (hidden: ReadonlyArray<Gender>) => void;
};

const LABELS: Record<Gender, string> = { female: "Female", male: "Male", other: "Other" };

export function GenderFilter({ hidden, onChange }: GenderFilterProps) {
  const titleId = useId();

  return (
    <section className="filter-section" aria-labelledby={titleId}>
      <div className="filter-section__header">
        <h3 className="filter-section__title" id={titleId}>
          Gender
        </h3>
      </div>
      <div className="gender-filter__options">
        {GENDERS.map((gender) => (
          <label className="series-option" key={gender}>
            <input
              className="checkbox"
              type="checkbox"
              checked={!hidden.includes(gender)}
              onChange={() => {
                onChange(toggleGender(hidden, gender));
              }}
            />
            <span className="series-option__name">{LABELS[gender]}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
