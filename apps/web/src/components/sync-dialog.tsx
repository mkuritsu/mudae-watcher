import type { CollectionCharacter, Sync } from "@mudae-watcher/api-contract";
import { useMutation } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { cancelSync, startSync } from "../api.ts";
import { placeholderCover } from "../collection/placeholder-cover.ts";
import { stableHash } from "../guilds.ts";
import { ClaimIcon } from "../landing/mudae-icons.tsx";
import type { FinishedSync, SyncPage } from "../sync/progress.ts";
import {
  SYNC_PAGES,
  describeResult,
  formatCountdown,
  fraction,
  isActiveSync,
  isFinished,
  latestSync,
  nextPage,
  pageIndex,
  pageOf,
  plural,
  possessive,
  switchDelay,
} from "../sync/progress.ts";
import type { SyncFeed } from "../sync/use-syncs.ts";

// A member as the dialog shows them, in Discord's mock of the `$mm`.
export type Person = { id: string; username: string; displayName: string; avatarUrl: string };

type SyncWithMudaeProps = {
  guildId: string;
  viewer: Person;
  // Whose collection it syncs.
  owner: Person;
  // Everyone who may have started the collection's sync, by ID.
  people: ReadonlyMap<string, Person>;
  feed: SyncFeed;
};

// Who sends the `$mm` of a sync, when the member list no longer has them.
function someone(id: string): Person {
  return {
    id,
    username: "someone",
    displayName: "Someone",
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  };
}

const STEPS = [
  { page: "send", label: "Send $mm" },
  { page: "read", label: "Turn pages" },
  { page: "save", label: "Add characters" },
] as const satisfies ReadonlyArray<{ page: SyncPage; label: string }>;

// Pages a $mm has at most for one dot each; past that, a bar.
const MAX_PIPS = 20;
const PILE_TILTS = 5;

function SyncIcon() {
  return (
    <svg className="button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

// The page the dialog shows: it follows the sync one step at a time, and lingers on each so the
// step's last change can be seen before the next page slides in. A new session starts over at the
// sync's current page.
function useShownPage(sync: Sync | undefined, session: number): SyncPage {
  const [shown, setShown] = useState({ session, page: pageOf(sync) });
  if (shown.session !== session) {
    setShown({ session, page: pageOf(sync) });
  }
  const page = shown.session === session ? shown.page : pageOf(sync);
  const next = nextPage(page, sync);
  const shownAt = useRef(0);
  const endedAt = useRef<number | null>(null);

  useEffect(() => {
    shownAt.current = performance.now();
    endedAt.current = null;
  }, [page, session]);

  useEffect(() => {
    if (next === page) {
      endedAt.current = null;
      return;
    }
    const now = performance.now();
    endedAt.current ??= now;
    const timer = setTimeout(
      () => {
        setShown({ session, page: next });
      },
      switchDelay(now - shownAt.current, now - endedAt.current),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [next, page, session]);

  return page;
}

function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) {
      return;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [ticking]);
  return now;
}

// Syncing a collection with its owner's harem: the button starts a sync (or shows the running one)
// in a dialog that walks through its steps. The viewer sends `$mm`, or `$mm @owner` for someone
// else's collection. While the characters are saved, the dialog steps aside to the corner so the
// collection can be watched filling up behind it.
export function SyncWithMudae({ guildId, viewer, owner, people, feed }: SyncWithMudaeProps) {
  const { syncs, recent } = feed;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [followed, setFollowed] = useState<string | null>(null);
  const [watched, setWatched] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const start = useMutation({
    mutationFn: () => startSync(guildId, owner.id),
    onSuccess: (sync) => {
      setFollowed(sync.id);
    },
  });
  const cancel = useMutation({
    mutationFn: () => cancelSync(guildId, owner.id),
    onSuccess: () => {
      closeDialog();
    },
  });

  const latest = syncs ? latestSync(syncs) : undefined;
  if (latest && isActiveSync(latest) && !watched.has(latest.id)) {
    setWatched(new Set([...watched, latest.id]));
  }
  const running = latest !== undefined && isActiveSync(latest);
  // A sync this page saw running, which finished while its dialog was closed.
  const unseen =
    latest !== undefined &&
    isFinished(latest) &&
    watched.has(latest.id) &&
    !seen.has(latest.id) &&
    !open;
  const sync =
    syncs?.find(({ id }) => id === followed) ??
    (start.data?.id === followed ? start.data : undefined);
  const page = useShownPage(sync, session);
  const docked = open && page === "save";
  const requester =
    sync === undefined || sync.requesterId === viewer.id
      ? viewer
      : (people.get(sync.requesterId) ?? someone(sync.requesterId));
  const ownerName = owner.id === viewer.id ? null : owner.displayName;
  const canCancel = requester.id === viewer.id || owner.id === viewer.id;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open]);

  function startNew() {
    setSession((current) => current + 1);
    setFollowed(null);
    start.reset();
    start.mutate();
  }

  function openDialog() {
    if (latest && (running || unseen)) {
      setSession((current) => current + 1);
      setFollowed(latest.id);
    } else {
      startNew();
    }
    setOpen(true);
  }

  function closeDialog() {
    if (sync && isFinished(sync)) {
      setSeen((previous) => new Set([...previous, sync.id]));
    }
    setOpen(false);
    triggerRef.current?.focus();
  }

  const label = running ? "Syncing…" : unseen ? "Sync finished" : "Sync with Mudae";
  return (
    <>
      <button
        className={`button button--ghost button--small sync-trigger${running ? " sync-trigger--running" : ""}`}
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        onClick={openDialog}
      >
        <SyncIcon />
        {label}
        {unseen ? <span className="sync-trigger__badge" aria-hidden="true" /> : null}
      </button>
      <dialog
        className={`sync-dialog${docked ? " sync-dialog--docked" : ""}`}
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={closeDialog}
      >
        <div className="sync-dialog__header">
          <h2 className="sync-dialog__title" id={titleId}>
            Sync with Mudae
          </h2>
          <button
            className="sync-dialog__close"
            type="button"
            aria-label="Close"
            onClick={closeDialog}
          >
            <CloseIcon />
          </button>
        </div>
        <SyncStepper page={page} sync={sync} />
        <div className="sync-dialog__stage">
          {SYNC_PAGES.map((name) => (
            <PageFrame key={name} name={name} shown={page}>
              {renderPage(name)}
            </PageFrame>
          ))}
        </div>
      </dialog>
    </>
  );

  function renderPage(name: SyncPage) {
    switch (name) {
      case "send":
        return (
          <SendPage
            sync={sync}
            viewer={viewer}
            requester={requester}
            owner={owner}
            canCancel={canCancel}
            error={start.error?.message ?? cancel.error?.message ?? null}
            busy={start.isPending || cancel.isPending}
            onCancel={() => {
              cancel.mutate();
            }}
            onRetry={startNew}
          />
        );
      case "read":
        return (
          <ReadPage
            sync={sync}
            reader={requester.id === viewer.id ? null : requester.displayName}
            canCancel={canCancel}
            current={page === "read"}
            cancelling={cancel.isPending}
            onCancel={() => {
              cancel.mutate();
            }}
          />
        );
      case "save":
        return (
          <SavePage
            sync={sync}
            ownerName={ownerName}
            recent={sync ? (recent.get(sync.id) ?? []) : []}
          />
        );
      case "result":
        return sync && isFinished(sync) ? (
          <ResultPage sync={sync} ownerName={ownerName} onClose={closeDialog} onRetry={startNew} />
        ) : null;
    }
  }
}

function PageFrame({
  name,
  shown,
  children,
}: {
  name: SyncPage;
  shown: SyncPage;
  children: ReactNode;
}) {
  const offset = pageIndex(name) - pageIndex(shown);
  const state = offset === 0 ? "current" : offset < 0 ? "past" : "next";
  return (
    <section
      className={`sync-page sync-page--${name}`}
      data-state={state}
      aria-hidden={state === "current" ? undefined : true}
      inert={state !== "current"}
    >
      {children}
    </section>
  );
}

function failedStep(sync: Sync | undefined): SyncPage | null {
  if (sync?.status !== "failed") {
    return null;
  }
  switch (sync.reason) {
    case "not-sent":
      return "send";
    case "expired":
      return "read";
    case "not-found":
    case "error":
      return "save";
  }
}

function SyncStepper({ page, sync }: { page: SyncPage; sync: Sync | undefined }) {
  const failed = failedStep(sync);
  const reached = page === "result" && failed ? pageIndex(failed) : pageIndex(page);
  return (
    <ol className="sync-stepper" data-reached={reached}>
      {STEPS.map((step, index) => {
        const state =
          step.page === failed && page === "result"
            ? "failed"
            : index < reached
              ? "done"
              : index === reached
                ? "current"
                : "next";
        return (
          <li
            key={step.page}
            className="sync-stepper__step"
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="sync-stepper__dot" aria-hidden="true">
              {state === "done" ? <CheckIcon /> : state === "failed" ? <CloseIcon /> : null}
            </span>
            <span className="sync-stepper__label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function PageText({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sync-page__text">
      <h3 className="sync-page__title">{title}</h3>
      <p className="sync-page__detail">{children}</p>
    </div>
  );
}

type SendPageProps = {
  sync: Sync | undefined;
  viewer: Person;
  // Who sends the `$mm`.
  requester: Person;
  owner: Person;
  canCancel: boolean;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onRetry: () => void;
};

function SendPage({
  sync,
  viewer,
  requester,
  owner,
  canCancel,
  error,
  busy,
  onCancel,
  onRetry,
}: SendPageProps) {
  const found =
    sync !== undefined &&
    sync.status !== "waiting" &&
    !(sync.status === "failed" && sync.reason === "not-sent");
  const [waiting, setWaiting] = useState<Extract<Sync, { status: "waiting" }> | null>(null);
  if (sync?.status === "waiting" && sync.id !== waiting?.id) {
    setWaiting(sync);
  }

  const byViewer = requester.id === viewer.id;
  const ownHarem = requester.id === owner.id;
  const command = ownHarem ? "$mm" : `$mm @${owner.username}`;
  const where = "in any channel of this server Mudae Watcher can see";
  const title = byViewer
    ? found
      ? "Spotted your $mm"
      : "Send $mm in Discord"
    : found
      ? `Spotted ${requester.displayName}’s $mm`
      : `Waiting for ${requester.displayName}’s $mm`;

  return (
    <>
      <PageText title={title}>
        {byViewer ? (
          ownHarem ? (
            <>
              Just <code>$mm</code>, {where}.
            </>
          ) : (
            <>
              Mention {owner.displayName}: <code>{command}</code>, {where}.
            </>
          )
        ) : (
          <>
            {requester.displayName} started this sync and sends <code>{command}</code>.
          </>
        )}{" "}
        It reacts with 🔍 when it spots it.
      </PageText>
      <div className="discord-message" data-found={found ? "" : undefined} aria-hidden="true">
        <img
          className="discord-message__avatar"
          src={requester.avatarUrl}
          alt=""
          draggable={false}
        />
        <div className="discord-message__body">
          <span className="discord-message__author">{requester.displayName}</span>
          <span className="discord-message__content">
            $mm
            {ownHarem ? null : (
              <>
                {" "}
                <span className="discord-message__mention">@{owner.displayName}</span>
              </>
            )}
          </span>
          <span className="discord-message__reaction">
            <span className="discord-message__emoji">🔍</span>1
          </span>
        </div>
      </div>
      {error ? (
        <p className="sync-page__error" role="alert">
          {error}
        </p>
      ) : (
        <Countdown waiting={waiting} found={found} />
      )}
      <div className="sync-page__actions">
        {error ? (
          <button
            className="button button--primary button--small"
            type="button"
            disabled={busy}
            onClick={onRetry}
          >
            Try again
          </button>
        ) : canCancel ? (
          <button
            className="button button--ghost button--small"
            type="button"
            disabled={busy || sync?.status !== "waiting"}
            onClick={onCancel}
          >
            Cancel sync
          </button>
        ) : null}
      </div>
    </>
  );
}

// The five minutes the bot waits for the `$mm`, draining.
function Countdown({
  waiting,
  found,
}: {
  waiting: Extract<Sync, { status: "waiting" }> | null;
  found: boolean;
}) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const animation = useRef<Animation | null>(null);
  const now = useNow(waiting !== null && !found);

  useLayoutEffect(() => {
    const fill = fillRef.current;
    if (!fill || !waiting) {
      return;
    }
    const end = Date.parse(waiting.expiresAt);
    const remaining = Math.max(end - Date.now(), 0);
    const from = fraction(remaining, end - Date.parse(waiting.startedAt));
    const drain = fill.animate([{ scale: `${from} 1` }, { scale: "0 1" }], {
      duration: remaining,
      fill: "both",
    });
    animation.current = drain;
    return () => {
      // Cancelling rejects `finished`, which nothing else waits on.
      drain.finished.catch(() => undefined);
      drain.cancel();
    };
  }, [waiting]);

  useEffect(() => {
    if (found) {
      animation.current?.pause();
    }
  }, [found]);

  const left = waiting ? Date.parse(waiting.expiresAt) - now : null;
  return (
    <div className="countdown" data-found={found ? "" : undefined}>
      <span className="countdown__track" aria-hidden="true">
        <span className="countdown__fill" ref={fillRef} />
      </span>
      <span className="countdown__label">
        {found ? "Found it" : left === null ? "Starting…" : `${formatCountdown(left)} left`}
      </span>
    </div>
  );
}

type ReadPageProps = {
  sync: Sync | undefined;
  // Who turns the pages, when it is not the viewer.
  reader: string | null;
  canCancel: boolean;
  current: boolean;
  cancelling: boolean;
  onCancel: () => void;
};

function ReadPage({ sync, reader, canCancel, current, cancelling, onCancel }: ReadPageProps) {
  const [last, setLast] = useState<{ pagesRead: number; pageCount: number } | null>(null);
  if (
    sync?.status === "reading" &&
    (last?.pagesRead !== sync.pagesRead || last.pageCount !== sync.pageCount)
  ) {
    setLast({ pagesRead: sync.pagesRead, pageCount: sync.pageCount });
  }
  // The thumbnail of the `$mm` itself; a placeholder until one arrives, or if it fails to load.
  const [image, setImage] = useState<string | null>(null);
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  const thumbnail = sync?.status === "reading" || sync?.status === "saving" ? sync.imageUrl : null;
  if (thumbnail && thumbnail !== image) {
    setImage(thumbnail);
  }
  const complete = sync?.status === "saving" || sync?.status === "done";
  const pageCount = last?.pageCount ?? null;
  const pagesRead = complete ? (pageCount ?? 1) : (last?.pagesRead ?? 0);
  const cover =
    image && image !== brokenImage ? image : placeholderCover({ id: sync?.id ?? "", name: "" });

  return (
    <>
      <PageText title={complete ? "Every page read" : "Turn every page"}>
        {reader === null ? "Flip through your " : `${reader} flips through their `}
        <code>$mm</code> with Mudae’s arrows, all the way to the last page.
      </PageText>
      <div className="page-turn">
        <PageStack
          cover={cover}
          turns={pagesRead}
          animate={current}
          onCoverError={() => {
            setBrokenImage(image);
          }}
        />
        <p className="page-turn__count">
          {pageCount === null && !complete ? (
            "Waiting for the first page"
          ) : (
            <>
              Page{" "}
              <span className="page-turn__number" key={pagesRead}>
                {pagesRead}
              </span>
              {pageCount === null ? null : ` of ${pageCount}`}
            </>
          )}
        </p>
      </div>
      <PageProgress pagesRead={pagesRead} pageCount={complete ? (pageCount ?? 1) : pageCount} />
      <div className="sync-page__actions">
        {canCancel ? (
          <button
            className="button button--ghost button--small"
            type="button"
            disabled={cancelling || sync?.status !== "reading"}
            onClick={onCancel}
          >
            Cancel sync
          </button>
        ) : null}
      </div>
    </>
  );
}

const TURN: Array<Keyframe> = [
  { opacity: 1, translate: "0 0", rotate: "0deg" },
  { opacity: 0, translate: "-70% -8%", rotate: "-14deg" },
];

// A pile of `$mm` pages: each page read turns the top one away.
function PageStack({
  cover,
  turns,
  animate,
  onCoverError,
}: {
  cover: string | undefined;
  onCoverError: () => void;
  turns: number;
  animate: boolean;
}) {
  const turnRef = useRef<HTMLDivElement>(null);
  const previous = useRef(turns);

  useLayoutEffect(() => {
    const sheet = turnRef.current;
    const turned = turns > previous.current;
    previous.current = turns;
    if (!sheet || !turned || !animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    sheet.animate(TURN, { duration: 560, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
  }, [turns, animate]);

  const sheet = (
    <>
      <span className="page-sheet__title" />
      <span className="page-sheet__line" />
      <span className="page-sheet__line" />
      <span className="page-sheet__line" />
      <span className="page-sheet__line" />
      {cover ? (
        <img
          className="page-sheet__cover"
          src={cover}
          alt=""
          draggable={false}
          // mudae.net refuses images requested with another site's referrer.
          referrerPolicy="no-referrer"
          onError={onCoverError}
        />
      ) : null}
    </>
  );
  return (
    <div className="page-stack" aria-hidden="true">
      <div className="page-sheet page-sheet--back" />
      <div className="page-sheet page-sheet--middle" />
      <div className="page-sheet page-sheet--top">{sheet}</div>
      <div className="page-sheet page-sheet--turning" ref={turnRef}>
        {sheet}
      </div>
    </div>
  );
}

function PageProgress({ pagesRead, pageCount }: { pagesRead: number; pageCount: number | null }) {
  if (pageCount !== null && pageCount <= MAX_PIPS) {
    return (
      <ol className="page-pips" aria-hidden="true">
        {Array.from({ length: pageCount }, (_, index) => (
          <li
            key={index}
            className="page-pips__pip"
            data-read={index < pagesRead ? "" : undefined}
          />
        ))}
      </ol>
    );
  }
  return <Meter value={pageCount === null ? 0 : fraction(pagesRead, pageCount)} />;
}

// Grows by scale only, from the value set in --progress.
function Meter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    ref.current?.style.setProperty("--progress", String(value));
  }, [value]);
  return (
    <span className="meter" ref={ref} aria-hidden="true">
      <span className="meter__fill" />
    </span>
  );
}

function savedCounts(sync: Sync | undefined) {
  switch (sync?.status) {
    case "saving":
      return {
        processed: sync.processed,
        total: sync.total,
        added: sync.added,
        missing: sync.missingCount,
      };
    case "done": {
      const total = sync.total + sync.missing.length;
      return { processed: total, total, added: sync.added, missing: sync.missing.length };
    }
    case undefined:
    case "waiting":
    case "reading":
    case "failed":
      return null;
  }
}

function SavePage({
  sync,
  ownerName,
  recent,
}: {
  sync: Sync | undefined;
  ownerName: string | null;
  recent: ReadonlyArray<CollectionCharacter>;
}) {
  const counts = savedCounts(sync);
  const whose = possessive(ownerName);
  return (
    <>
      <PageText title={`Adding ${whose} characters`}>
        They land in {whose} collection as soon as they’re matched.
      </PageText>
      <div className="save-progress">
        <CoverPile characters={recent} />
        <div className="save-progress__numbers">
          <p className="save-progress__count">
            <span className="save-progress__processed">
              {(counts?.processed ?? 0).toLocaleString("en")}
            </span>{" "}
            of {(counts?.total ?? 0).toLocaleString("en")}
          </p>
          <p className="save-progress__stats">
            <span className="save-progress__added">
              <ClaimIcon />
              {(counts?.added ?? 0).toLocaleString("en")} new
            </span>
            {counts && counts.missing > 0 ? (
              <span className="save-progress__missing">
                {counts.missing.toLocaleString("en")} not found
              </span>
            ) : null}
          </p>
        </div>
      </div>
      <Meter value={counts ? fraction(counts.processed, counts.total) : 0} />
      <p className="visually-hidden" role="status">
        {counts ? `${counts.processed} of ${counts.total} characters matched` : ""}
      </p>
    </>
  );
}

// The characters just added, dealt onto a pile one after another.
function CoverPile({ characters }: { characters: ReadonlyArray<CollectionCharacter> }) {
  return (
    <ul className="cover-pile" aria-hidden="true">
      {characters.map((character) => {
        const cover = character.imageUrl ?? placeholderCover(character);
        return (
          <li
            key={character.id}
            className={`cover-pile__card cover-pile__card--tilt-${stableHash(character.id) % PILE_TILTS}`}
          >
            {cover ? (
              <img
                src={cover}
                alt=""
                draggable={false}
                // mudae.net refuses images requested with another site's referrer.
                referrerPolicy="no-referrer"
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ResultPage({
  sync,
  ownerName,
  onClose,
  onRetry,
}: {
  sync: FinishedSync;
  ownerName: string | null;
  onClose: () => void;
  onRetry: () => void;
}) {
  const result = describeResult(sync, ownerName);
  return (
    <>
      <div className="sync-result" data-tone={result.tone}>
        {result.tone === "done" ? (
          <span className="sync-result__icon" aria-hidden="true">
            <ClaimIcon />
          </span>
        ) : null}
        <PageText title={result.title}>{result.detail}</PageText>
      </div>
      {sync.missing.length > 0 ? <MissingNames names={sync.missing} /> : null}
      <div className="sync-page__actions">
        {result.tone === "done" ? (
          <button className="button button--primary button--small" type="button" onClick={onClose}>
            Done
          </button>
        ) : (
          <>
            <button className="button button--ghost button--small" type="button" onClick={onClose}>
              Close
            </button>
            <button
              className="button button--primary button--small"
              type="button"
              onClick={onRetry}
            >
              Try again
            </button>
          </>
        )}
      </div>
    </>
  );
}

const COPIED_MS = 1600;

// Every name of the `$mm` that matched no character, or several, and was left out.
function MissingNames({ names }: { names: ReadonlyArray<string> }) {
  const [copied, setCopied] = useState(false);
  const titleId = useId();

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
    navigator.clipboard.writeText(names.join("\n")).then(
      () => {
        setCopied(true);
      },
      (error: unknown) => {
        console.error("Could not copy the names:", error);
      },
    );
  }

  return (
    <section className="missing-names" aria-labelledby={titleId}>
      <div className="missing-names__header">
        <h4 className="missing-names__title" id={titleId}>
          {plural(names.length, "name")} not found
        </h4>
        <button className="missing-names__copy" type="button" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <ul className="missing-names__list">
        {names.map((name, index) => (
          <li key={`${index}-${name}`}>{name}</li>
        ))}
      </ul>
    </section>
  );
}
