import type { Gender } from "@mudae-watcher/api-contract";

import { GENDER_LABELS } from "../collection/genders.ts";

const PATHS: Record<Gender, string> = {
  female: "M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12 14v7.5M8.5 18h7",
  male: "M10 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM14.3 9.7 20.5 3.5M15 3.5h5.5V9",
  other: "M7.5 8.5a4.5 4.5 0 1 1 6.7 3.9c-1.4.8-2.2 1.6-2.2 3.1M12 20v.01",
};

export function GenderIcon({ gender }: { gender: Gender }) {
  return (
    <>
      <svg
        className={`gender-icon gender-icon--${gender}`}
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d={PATHS[gender]} />
      </svg>
      <span className="visually-hidden">{GENDER_LABELS[gender]}</span>
    </>
  );
}
