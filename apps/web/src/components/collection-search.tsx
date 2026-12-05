import type { KeyboardEvent } from "react";
import { useId, useRef, useState } from "react";

type CollectionSearchProps = {
  value: string;
  onChange: (value: string) => void;
};

// Folded into its icon until it is used; an empty search folds back when it loses the focus.
export function CollectionSearch({ value, onChange }: CollectionSearchProps) {
  const [open, setOpen] = useState(value !== "");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    if (value) {
      onChange("");
    } else {
      setOpen(false);
      toggleRef.current?.focus();
    }
  }

  return (
    <div className={`collection-search${open ? " collection-search--open" : ""}`}>
      <div className="collection-search__field">
        <button
          className="collection-search__toggle"
          type="button"
          ref={toggleRef}
          aria-label="Search characters or series"
          aria-expanded={open}
          aria-controls={inputId}
          onClick={() => {
            setOpen(true);
            inputRef.current?.focus();
          }}
        >
          <svg className="collection-search__icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </button>
        <input
          className="collection-search__input"
          id={inputId}
          type="search"
          ref={inputRef}
          value={value}
          tabIndex={open ? 0 : -1}
          placeholder="Search characters or series"
          aria-label="Search characters or series"
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={(event) => {
            if (!value.trim() && event.relatedTarget !== toggleRef.current) {
              setOpen(false);
            }
          }}
        />
      </div>
    </div>
  );
}
