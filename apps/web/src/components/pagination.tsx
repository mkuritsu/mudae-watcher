import type { ReactNode } from "react";

import { pageLinks } from "../catalog/view.ts";

type PaginationProps = {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
};

const numberFormat = new Intl.NumberFormat("en");

export function Pagination({ page, pageCount, onChange }: PaginationProps) {
  if (pageCount <= 1) {
    return null;
  }
  return (
    <nav className="pagination" aria-label="Pages">
      <PageStep label="Previous page" to={page - 1} disabled={page <= 1} onChange={onChange}>
        <path d="M14.500 6 8.500 12l6 6" />
      </PageStep>
      <ol className="pagination__pages">
        {pageLinks(page, pageCount).map((link) => (
          <li key={link}>
            {typeof link === "number" ? (
              <button
                className="pagination__page"
                type="button"
                aria-label={`Page ${numberFormat.format(link)}`}
                aria-current={link === page ? "page" : undefined}
                onClick={() => {
                  onChange(link);
                }}
              >
                {numberFormat.format(link)}
              </button>
            ) : (
              <span className="pagination__gap" aria-hidden="true">
                …
              </span>
            )}
          </li>
        ))}
      </ol>
      <PageStep label="Next page" to={page + 1} disabled={page >= pageCount} onChange={onChange}>
        <path d="m9.500 6 6 6-6 6" />
      </PageStep>
    </nav>
  );
}

type PageStepProps = {
  label: string;
  to: number;
  disabled: boolean;
  onChange: (page: number) => void;
  children: ReactNode;
};

function PageStep({ label, to, disabled, onChange, children }: PageStepProps) {
  return (
    <button
      className="pagination__page"
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        onChange(to);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {children}
      </svg>
    </button>
  );
}
