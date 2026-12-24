import type { LogEntry } from "@mudae-watcher/api-contract";
import type { RefObject } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { countAfter } from "./feed.ts";

const BOTTOM_MARGIN = 24;
const OLDER_MARGIN = 400;
const SLIDE_MS = 320;

type Options = {
  entries: ReadonlyArray<LogEntry>;
  onReachTop: () => void;
};

type ConsoleScroll = {
  scrollRef: RefObject<HTMLDivElement | null>;
  listRef: RefObject<HTMLOListElement | null>;
  atBottom: boolean;
  unseen: number;
  onScroll: () => void;
  onToggle: (line: HTMLElement) => void;
  jumpToRecent: () => void;
};

type Settled = { first: HTMLElement | null; top: number; last: string | undefined; height: number };

function isReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function reachesBottom(scroller: HTMLElement) {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= BOTTOM_MARGIN;
}

function slideFrom(list: HTMLElement, distance: number) {
  const [running] = list.getAnimations();
  const left = running ? new DOMMatrixReadOnly(getComputedStyle(list).transform).m42 : 0;
  running?.cancel();
  list.animate([{ transform: `translateY(${distance + left}px)` }, { transform: "none" }], {
    duration: SLIDE_MS,
    easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  });
}

export function useConsoleScroll({ entries, onReachTop }: Options): ConsoleScroll {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const lastTop = useRef(0);
  const pinned = useRef(true);
  const settled = useRef<Settled | null>(null);
  const [leftAt, setLeftAt] = useState<string | null>(null);
  const last = entries.at(-1)?.id;

  const pin = useCallback(
    (next: boolean) => {
      if (pinned.current !== next) {
        pinned.current = next;
        setLeftAt(next ? null : (last ?? null));
      }
    },
    [last],
  );

  const loadOlder = useCallback(() => {
    const scroller = scrollRef.current;
    if (scroller && scroller.scrollTop < OLDER_MARGIN) {
      onReachTop();
    }
  }, [onReachTop]);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const list = listRef.current;
    if (!scroller || !list) {
      return;
    }
    const before = settled.current;
    const height = list.offsetHeight;
    if (pinned.current) {
      scroller.scrollTop = scroller.scrollHeight;
      const growth = before ? height - before.height : 0;
      if (before && before.last !== last && growth > 0 && !isReduced()) {
        slideFrom(list, Math.min(growth, scroller.clientHeight));
      }
    } else if (before?.first?.isConnected) {
      scroller.scrollTop += before.first.offsetTop - before.top;
    }
    lastTop.current = scroller.scrollTop;
    const first = list.querySelector<HTMLElement>(".log-line");
    settled.current = { first, top: first?.offsetTop ?? 0, last, height };
  }, [entries, last]);

  useEffect(loadOlder, [entries, loadOlder]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (pinned.current) {
        scroller.scrollTop = scroller.scrollHeight;
        lastTop.current = scroller.scrollTop;
      }
    });
    observer.observe(scroller);
    return () => {
      observer.disconnect();
    };
  }, []);

  const onScroll = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return;
    }
    const wentUp = scroller.scrollTop < lastTop.current;
    lastTop.current = scroller.scrollTop;
    pin(reachesBottom(scroller) || (pinned.current && !wentUp));
    loadOlder();
  }, [pin, loadOlder]);

  const onToggle = useCallback(
    (line: HTMLElement) => {
      const scroller = scrollRef.current;
      const list = listRef.current;
      if (!scroller || !list) {
        return;
      }
      if (pinned.current && line === list.lastElementChild) {
        scroller.scrollTop = scroller.scrollHeight;
      } else {
        line.scrollIntoView({ block: "nearest" });
      }
      lastTop.current = scroller.scrollTop;
      if (settled.current) {
        settled.current.height = list.offsetHeight;
        settled.current.top = settled.current.first?.offsetTop ?? 0;
      }
      pin(reachesBottom(scroller));
    },
    [pin],
  );

  const jumpToRecent = useCallback(() => {
    const scroller = scrollRef.current;
    scroller?.scrollTo({
      top: scroller.scrollHeight,
      behavior: isReduced() ? "auto" : "smooth",
    });
    scroller?.focus({ preventScroll: true });
  }, []);

  return {
    scrollRef,
    listRef,
    atBottom: leftAt === null,
    unseen: countAfter(entries, leftAt),
    onScroll,
    onToggle,
    jumpToRecent,
  };
}
