import { MAX_LOG_SEARCH_LENGTH } from "@mudae-watcher/api-contract";
import { useCallback, useRef } from "react";

import { SEARCH_SHORTCUT, useSearchShortcut } from "./use-search-shortcut.ts";

type LogSearchProps = {
  value: string;
  onChange: (value: string) => void;
};

export function LogSearch({ value, onChange }: LogSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focusSearch = useCallback(() => {
    inputRef.current?.focus();
  }, []);
  useSearchShortcut(focusSearch);

  return (
    <label className="log-search__field">
      <svg className="log-search__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      <input
        className="log-search__input"
        type="search"
        ref={inputRef}
        value={value}
        maxLength={MAX_LOG_SEARCH_LENGTH}
        placeholder="Search events"
        aria-label="Search events by member, character or series"
        aria-keyshortcuts={SEARCH_SHORTCUT}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onChange("");
          }
        }}
      />
    </label>
  );
}
