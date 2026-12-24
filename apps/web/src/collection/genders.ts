import type { Gender } from "@mudae-watcher/api-contract";
import { GENDERS } from "@mudae-watcher/api-contract";

export const GENDER_LABELS: Record<Gender, string> = {
  female: "Female",
  male: "Male",
  other: "Other",
};

const list = new Intl.ListFormat("en");

export function toggleGender(hidden: ReadonlyArray<Gender>, toggled: Gender): Array<Gender> {
  return GENDERS.filter((gender) => hidden.includes(gender) !== (gender === toggled));
}

export function hiddenGendersLabel(hidden: ReadonlyArray<Gender>): string | null {
  return hidden.length > 0 ? `${list.format(hidden)} hidden` : null;
}

export function countGenders(
  characters: ReadonlyArray<{ gender: Gender | null }>,
): Array<{ gender: Gender; count: number }> {
  return GENDERS.map((gender) => ({
    gender,
    count: characters.filter((character) => character.gender === gender).length,
  })).filter(({ count }) => count > 0);
}
