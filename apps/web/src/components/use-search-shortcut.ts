import { useEffect } from "react";

export const SEARCH_SHORTCUT = "/";

// The keydown lands on whatever has the focus.
function isTyping() {
  const typingIn = document.activeElement?.closest(
    "input, textarea, select, [contenteditable], dialog",
  );
  return typingIn !== null && typingIn !== undefined;
}

export function useSearchShortcut(focusSearch: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== SEARCH_SHORTCUT ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        isTyping()
      ) {
        return;
      }
      event.preventDefault();
      focusSearch();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [focusSearch]);
}
