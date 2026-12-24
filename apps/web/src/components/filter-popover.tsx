import type { ReactNode } from "react";

import { usePopover } from "./use-popover.ts";

type FilterPopoverProps = {
  label: string;
  count: number;
  children: ReactNode;
};

export function FilterPopover({ label, count, children }: FilterPopoverProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();

  return (
    <div className="toolbar-popover toolbar-popover--wide" ref={rootRef}>
      <button
        className={`toolbar-button${count > 0 ? " toolbar-button--active" : ""}`}
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" />
        </svg>
        <span className="toolbar-button__label">Filters</span>
        {count > 0 ? (
          <span className="toolbar-button__badge" aria-hidden="true">
            {count}
          </span>
        ) : null}
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel collection-filter"
          id={panelId}
          role="dialog"
          aria-label="Filters"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
