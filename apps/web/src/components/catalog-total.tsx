import type { BrowseCatalogResponse } from "@mudae-watcher/api-contract";
import type { ReactNode } from "react";

import { formatShare } from "../share.ts";
import { CountTip } from "./count-tip.tsx";
import { GenderIcon } from "./gender-icon.tsx";

const numberFormat = new Intl.NumberFormat("en");

type CatalogTotalProps = Pick<BrowseCatalogResponse, "total" | "claimed" | "genders">;

export function CatalogTotal({ total, claimed, genders }: CatalogTotalProps) {
  return (
    <CountTip
      role="status"
      count={`${numberFormat.format(total)} ${total === 1 ? "character" : "characters"}`}
      columns={["Total", "Claimed", "%"]}
    >
      <CountsRow label="All" total={total} claimed={claimed} />
      {genders
        .filter((counts) => counts.total > 0)
        .map((counts) => (
          <CountsRow
            key={counts.gender}
            label={<GenderIcon gender={counts.gender} />}
            total={counts.total}
            claimed={counts.claimed}
          />
        ))}
    </CountTip>
  );
}

type CountsRowProps = { label: ReactNode; total: number; claimed: number };

function CountsRow({ label, total, claimed }: CountsRowProps) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{numberFormat.format(total)}</td>
      <td>{numberFormat.format(claimed)}</td>
      <td>{formatShare(claimed, total)}</td>
    </tr>
  );
}
