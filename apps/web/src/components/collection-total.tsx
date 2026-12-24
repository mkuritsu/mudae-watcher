import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import { countGenders } from "../collection/genders.ts";
import { formatShare } from "../share.ts";
import { CountTip } from "./count-tip.tsx";
import { GenderIcon } from "./gender-icon.tsx";

const numberFormat = new Intl.NumberFormat("en");

type CollectionTotalProps = { shown: ReadonlyArray<CollectionCharacter>; total: number };

export function CollectionTotal({ shown, total }: CollectionTotalProps) {
  return (
    <CountTip
      count={`${shown.length === total ? "" : `${shown.length} of `}${total} ${total === 1 ? "character" : "characters"}`}
      columns={["Total", "%"]}
    >
      <tr>
        <th scope="row">All</th>
        <td>{numberFormat.format(shown.length)}</td>
        <td>{formatShare(shown.length, shown.length)}</td>
      </tr>
      {countGenders(shown).map(({ gender, count }) => (
        <tr key={gender}>
          <th scope="row">
            <GenderIcon gender={gender} />
          </th>
          <td>{numberFormat.format(count)}</td>
          <td>{formatShare(count, shown.length)}</td>
        </tr>
      ))}
    </CountTip>
  );
}
