import type { BrowseCatalogResponse } from "@mudae-watcher/api-contract";
import type { ReactNode } from "react";
import { useId } from "react";

import { claimedPercent } from "../catalog/view.ts";
import { GenderIcon } from "./gender-icon.tsx";

const numberFormat = new Intl.NumberFormat("en");

type CatalogTotalProps = Pick<BrowseCatalogResponse, "total" | "claimed" | "genders">;

export function CatalogTotal({ total, claimed, genders }: CatalogTotalProps) {
  const tipId = useId();
  return (
    <div className="catalog-total">
      <p className="collection__count" role="status">
        <button className="catalog-total__count" type="button" aria-describedby={tipId}>
          {numberFormat.format(total)} {total === 1 ? "character" : "characters"}
        </button>
      </p>
      <div className="catalog-total__tip" id={tipId} role="tooltip">
        <table className="catalog-total__table">
          <thead>
            <tr>
              <td />
              <th scope="col">Total</th>
              <th scope="col">Claimed</th>
              <th scope="col">%</th>
            </tr>
          </thead>
          <tbody>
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
          </tbody>
        </table>
      </div>
    </div>
  );
}

type CountsRowProps = { label: ReactNode; total: number; claimed: number };

function CountsRow({ label, total, claimed }: CountsRowProps) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{numberFormat.format(total)}</td>
      <td>{numberFormat.format(claimed)}</td>
      <td>{claimedPercent(claimed, total)}</td>
    </tr>
  );
}
