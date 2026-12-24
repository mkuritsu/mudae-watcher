import { useEffect, useState } from "react";

const COPIED_MS = 1600;

// Copies `text` to the clipboard; `copied` stays true for a moment after it lands.
export function useCopy(text: string, what: string) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => {
      setCopied(false);
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  function copy() {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
      },
      (error: unknown) => {
        console.error(`Could not copy the ${what}:`, error);
      },
    );
  }

  return { copied, copy };
}
