import { useId, useState } from "react";

import type { EntryComponents } from "../changelog/entries.ts";
import { CHANGELOG } from "../changelog/entries.ts";
import { isBackdropClick, useModal } from "./dialog.ts";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

// An entry's own headings sit under its title.
const COMPONENTS: EntryComponents = {
  h2: ({ children }) => <h4>{children}</h4>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

type ChangelogDialogProps = {
  open: boolean;
  lastRead: number;
  onClose: () => void;
};

export function ChangelogDialog({ open, lastRead, onClose }: ChangelogDialogProps) {
  const dialogRef = useModal(open);
  const titleId = useId();
  // Held while it closes, so the "New" labels do not vanish before the dialog does.
  const [shownRead, setShownRead] = useState(lastRead);
  if (open && shownRead !== lastRead) {
    setShownRead(lastRead);
  }

  return (
    <dialog
      className="dialog changelog-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (isBackdropClick(event)) {
          onClose();
        }
      }}
    >
      <div className="dialog__header">
        <h2 className="dialog__title" id={titleId}>
          What’s new
        </h2>
        <button className="dialog__close" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="changelog" role="region" aria-labelledby={titleId} tabIndex={0}>
        {CHANGELOG.map((entry) => (
          <article className="changelog__entry" key={entry.version}>
            <p className="changelog__date">
              <time dateTime={entry.date}>{dateFormat.format(new Date(entry.date))}</time>
              {entry.version > shownRead ? <span className="changelog__new">New</span> : null}
            </p>
            <h3 className="changelog__title">{entry.title}</h3>
            <div className="changelog__body">
              <entry.Content components={COMPONENTS} />
            </div>
          </article>
        ))}
      </div>
    </dialog>
  );
}
