import type { ReactNode } from "react";
import { useId } from "react";

type CountTipProps = {
  count: ReactNode;
  role?: "status";
  columns: ReadonlyArray<string>;
  children: ReactNode;
};

export function CountTip({ count, role, columns, children }: CountTipProps) {
  const tipId = useId();
  return (
    <div className="count-tip">
      <p className="collection__count" role={role}>
        <button className="count-tip__trigger" type="button" aria-describedby={tipId}>
          {count}
        </button>
      </p>
      <div className="count-tip__panel" id={tipId} role="tooltip">
        <table className="count-tip__table">
          <thead>
            <tr>
              <td />
              {columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
