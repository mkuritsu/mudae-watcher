import type { LogEntry } from "@mudae-watcher/api-contract";
import { Fragment, useMemo } from "react";

import { groupByDay } from "../logs/days.ts";
import { useConsoleScroll } from "../logs/use-console-scroll.ts";
import { LogLine } from "./log-line.tsx";

type LogConsoleProps = {
  entries: ReadonlyArray<LogEntry>;
  now: number;
  onReachTop: () => void;
};

export function LogConsole({ entries, now, onReachTop }: LogConsoleProps) {
  const { scrollRef, listRef, atBottom, unseen, onScroll, onToggle, jumpToRecent } =
    useConsoleScroll({ entries, onReachTop });
  const days = useMemo(() => groupByDay(entries, new Date(now)), [entries, now]);

  return (
    <>
      <div
        className="console__scroll"
        role="log"
        aria-label="Events"
        tabIndex={0}
        ref={scrollRef}
        onScroll={onScroll}
      >
        <ol className="console__lines" ref={listRef}>
          {days.map(({ key, title, entries: listed }) => (
            <Fragment key={key}>
              <li className="console__day">{title}</li>
              {listed.map((entry) => (
                <LogLine key={entry.id} entry={entry} onToggle={onToggle} />
              ))}
            </Fragment>
          ))}
        </ol>
      </div>
      <button
        className="console__jump"
        type="button"
        data-shown={atBottom ? undefined : ""}
        inert={atBottom}
        onClick={jumpToRecent}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
        Jump to recent
        {unseen > 0 ? <span className="console__unseen">{unseen} new</span> : null}
      </button>
    </>
  );
}
