import { joinNames } from "@mudae-watcher/mudae-commands";
import { useCallback, useEffect, useRef, useState } from "react";

import type { CopyMode } from "./copy-names.ts";
import { nextCopiedNames } from "./copy-names.ts";

export type CopyNotice =
  | { id: number; status: "copied" | "removed"; name: string; count: number }
  | { id: number; status: "failed" };

const NOTICE_MS = 2600;

// The unique names copied last, which a plain click replaces and a shift-click (or a hold) adds to
// or takes from, and a notice of the last copy that hides itself after a moment (but stays rendered
// as it fades out).
export function useCopyNames() {
  const [names, setNames] = useState<ReadonlyArray<string>>([]);
  const [notice, setNotice] = useState<CopyNotice | null>(null);
  const [noticeShown, setNoticeShown] = useState(false);
  const latest = useRef<ReadonlyArray<string>>([]);
  const noticeId = useRef(0);

  useEffect(() => {
    if (!noticeShown) {
      return;
    }
    const timer = setTimeout(() => {
      setNoticeShown(false);
    }, NOTICE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [noticeShown, notice]);

  const copy = useCallback((name: string, mode: CopyMode) => {
    const previous = latest.current;
    const next = nextCopiedNames(previous, name, mode);
    // Set at once, so a quick second shift-click builds on this one.
    latest.current = next;
    const id = ++noticeId.current;
    navigator.clipboard.writeText(joinNames(next)).then(
      () => {
        setNames(next);
        const status = next.includes(name) ? "copied" : "removed";
        setNotice({ id, status, name, count: next.length });
        setNoticeShown(true);
      },
      (error: unknown) => {
        console.error("Could not copy the character's name:", error);
        if (latest.current === next) {
          latest.current = previous;
        }
        setNotice({ id, status: "failed" });
        setNoticeShown(true);
      },
    );
  }, []);

  return { names, copy, notice, noticeShown };
}
