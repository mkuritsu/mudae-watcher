import type { CatalogSort } from "@mudae-watcher/api-contract";
import type { KeyboardEvent } from "react";
import { useEffect, useRef } from "react";

import type { SortKey, SortOrder } from "../collection/browse.ts";
import { SORT_ORDERS, defaultOrder } from "../collection/browse.ts";
import { usePopover } from "./use-popover.ts";

type MenuKey = SortKey | CatalogSort;

// No sort while searching means the best matches come first.
export type SortChoice<Key extends MenuKey> = {
  sort: Key | undefined;
  order: SortOrder | undefined;
};

type SortMenuProps<Key extends MenuKey> = SortChoice<Key> & {
  keys: ReadonlyArray<Key>;
  searching: boolean;
  onChange: (choice: SortChoice<Key>) => void;
};

const SORT_LABELS: Record<MenuKey, string> = {
  claimed: "Claim date",
  name: "Name",
  series: "Series",
  kakera: "Kakera",
  owner: "Owner",
};

const ORDER_LABELS: Record<MenuKey, Record<SortOrder, string>> = {
  claimed: { desc: "Newest first", asc: "Oldest first" },
  name: { asc: "A to Z", desc: "Z to A" },
  series: { asc: "A to Z", desc: "Z to A" },
  kakera: { desc: "Most first", asc: "Least first" },
  owner: { asc: "A to Z", desc: "Z to A" },
};

function ordersFor(sort: MenuKey): Array<SortOrder> {
  const first = defaultOrder(sort);
  return [first, ...SORT_ORDERS.filter((order) => order !== first)];
}

export function SortMenu<Key extends MenuKey>({
  keys,
  sort,
  order,
  searching,
  onChange,
}: SortMenuProps<Key>) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const menuRef = useRef<HTMLDivElement>(null);
  const label = sort ? SORT_LABELS[sort] : "Best match";
  const description =
    sort && order ? `${label}, ${ORDER_LABELS[sort][order].toLowerCase()}` : label;

  useEffect(() => {
    if (open) {
      menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    }
  }, [open]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [],
    );
    const index = items.findIndex((item) => item.matches(":focus"));
    const step = event.key === "ArrowDown" ? 1 : -1;
    items.at((index + step) % items.length)?.focus();
  }

  return (
    <div className="toolbar-popover" ref={rootRef}>
      <button
        className="toolbar-button"
        type="button"
        ref={triggerRef}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Sort: ${description}`}
        onClick={toggle}
      >
        <SortIcon order={sort ? order : undefined} />
        {label}
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel sort-menu"
          id={panelId}
          role="menu"
          aria-label="Sort"
          ref={menuRef}
          onKeyDown={onMenuKeyDown}
        >
          <div className="menu-group" role="group" aria-label="Sort by">
            <span className="menu-group__label" aria-hidden="true">
              Sort by
            </span>
            {searching ? (
              <MenuOption
                label="Best match"
                checked={sort === undefined}
                onSelect={() => {
                  onChange({ sort: undefined, order: undefined });
                }}
              />
            ) : null}
            {keys.map((key) => (
              <MenuOption
                key={key}
                label={SORT_LABELS[key]}
                checked={sort === key}
                onSelect={() => {
                  onChange({ sort: key, order: undefined });
                }}
              />
            ))}
          </div>
          {sort && order ? (
            <div className="menu-group" role="group" aria-label="Order">
              <span className="menu-group__label" aria-hidden="true">
                Order
              </span>
              {ordersFor(sort).map((value) => (
                <MenuOption
                  key={value}
                  label={ORDER_LABELS[sort][value]}
                  checked={order === value}
                  onSelect={() => {
                    onChange({ sort, order: value });
                  }}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type MenuOptionProps = {
  label: string;
  checked: boolean;
  onSelect: () => void;
};

function MenuOption({ label, checked, onSelect }: MenuOptionProps) {
  return (
    <button
      className="menu-option"
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      onClick={onSelect}
    >
      <svg className="menu-option__check" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
      {label}
    </button>
  );
}

// Bars from narrow to wide for ascending, wide to narrow for descending; no direction for best match.
function SortIcon({ order }: { order: SortOrder | undefined }) {
  if (!order) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" />
      </svg>
    );
  }
  return (
    <svg
      className="sort-icon"
      data-order={order}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M7 4v16M3.5 16.5 7 20l3.5-3.5" />
      <path className="sort-icon__bar" d="M12 6h9" />
      <path className="sort-icon__bar" d="M12 12h9" />
      <path className="sort-icon__bar" d="M12 18h9" />
    </svg>
  );
}
