import { discordName, NAME_SEPARATOR } from "@mudae-watcher/mudae-commands";
import { createPortal } from "react-dom";

import type { CopyNotice as Notice } from "../collection/use-copy-names.ts";

type CopyNoticeProps = {
  notice: Notice | null;
  names: ReadonlyArray<string>;
  shown: boolean;
};

const SHOWN_NAMES = 3;

function copiedCount(count: number) {
  return count === 1 ? "1 name" : `${count} names`;
}

// Rendered into the body, so a transformed ancestor never pins it; stays mounted to fade out.
export function CopyNotice({ notice, names, shown }: CopyNoticeProps) {
  return createPortal(
    <div className={`copy-notice${shown ? " copy-notice--shown" : ""}`} role="status">
      {notice === null ? null : <NoticeBody key={notice.id} notice={notice} names={names} />}
    </div>,
    document.body,
  );
}

function NoticeBody({ notice, names }: { notice: Notice; names: ReadonlyArray<string> }) {
  if (notice.status === "failed") {
    return (
      <div className="copy-notice__body copy-notice__body--failed">
        <span className="copy-notice__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M12 7v6M12 17h.01" />
          </svg>
        </span>
        <span className="copy-notice__text">
          <span className="copy-notice__label">Couldn’t copy</span>
          <span className="copy-notice__names">The browser blocked the clipboard</span>
        </span>
      </div>
    );
  }
  if (notice.status === "removed") {
    return (
      <div className="copy-notice__body">
        <span className="copy-notice__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M6 12h12" />
          </svg>
        </span>
        <span className="copy-notice__text">
          <span className="copy-notice__label">
            {notice.count === 0
              ? "Removed, nothing left to copy"
              : `Removed, ${copiedCount(notice.count)} left`}
          </span>
          <span className="copy-notice__names">
            <del className="copy-notice__name copy-notice__name--removed">
              {discordName(notice.name)}
            </del>
          </span>
        </span>
      </div>
    );
  }
  const hidden = Math.max(0, names.length - SHOWN_NAMES);
  return (
    <div className="copy-notice__body">
      <span className="copy-notice__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <span className="copy-notice__text">
        <span className="copy-notice__label">
          {notice.count === 1 ? "Copied" : `Copied ${notice.count} names`}
        </span>
        <span className="copy-notice__names">
          {hidden > 0 ? <span className="copy-notice__separator">…{NAME_SEPARATOR}</span> : null}
          {names.slice(hidden).map((name, index) => (
            <span key={name}>
              {index > 0 ? <span className="copy-notice__separator">{NAME_SEPARATOR}</span> : null}
              <span
                className={
                  name === notice.name
                    ? "copy-notice__name copy-notice__name--new"
                    : "copy-notice__name"
                }
              >
                {discordName(name)}
              </span>
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}
