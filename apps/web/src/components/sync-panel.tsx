import type { Sync } from "@mudae-watcher/api-contract";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";

import { cancelSync, startSync } from "../api.ts";
import { membersQuery } from "../queries.ts";
import { describeSync, isActiveSync } from "../sync/progress.ts";

type SyncButtonProps = {
  guildId: string;
  syncs: ReadonlyArray<Sync> | null;
  viewerId: string;
};

const HAREM_STEPS = ["Send $mm", "Turn its pages", "Match characters"] as const;

const STEP_INDEX: Partial<Record<Sync["status"], number>> = {
  waiting: 0,
  reading: 1,
  resolving: 2,
};

function SyncIcon() {
  return (
    <svg className="button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
    </svg>
  );
}

// The viewer can sync their own collection once at a time: the bot listens for their next `$mm`.
export function SyncButton({ guildId, syncs, viewerId }: SyncButtonProps) {
  const running = syncs?.some((sync) => sync.userId === viewerId && isActiveSync(sync)) ?? false;
  const { mutate, isPending, error } = useMutation({
    mutationFn: () => startSync(guildId),
  });

  return (
    <div className="sync-button">
      <button
        className="button button--ghost button--small"
        type="button"
        disabled={isPending || running}
        onClick={() => {
          mutate();
        }}
      >
        <SyncIcon />
        Sync with Mudae
      </button>
      {error ? (
        <p className="sync-button__error" role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

type SyncCardsProps = {
  guildId: string;
  syncs: ReadonlyArray<Sync> | null;
  viewerId: string;
  canManage: boolean;
};

// One card per sync the viewer can see, until a finished one is dismissed.
export function SyncCards({ guildId, syncs, viewerId, canManage }: SyncCardsProps) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const shown = syncs?.filter((sync) => !dismissed.has(sync.id)) ?? [];
  const forSomeoneElse = shown.some((sync) => sync.userId !== viewerId);
  const { data: members } = useQuery({
    ...membersQuery(guildId),
    enabled: canManage && forSomeoneElse,
  });

  if (shown.length === 0) {
    return null;
  }
  return (
    <ul className="sync-cards" aria-label="Syncs">
      {shown.map((sync) => (
        <SyncCard
          key={sync.id}
          guildId={guildId}
          sync={sync}
          target={
            sync.userId === viewerId
              ? undefined
              : (members?.find(({ id }) => id === sync.userId)?.displayName ?? "a member")
          }
          onDismiss={() => {
            setDismissed((previous) => new Set([...previous, sync.id]));
          }}
        />
      ))}
    </ul>
  );
}

type SyncCardProps = {
  guildId: string;
  sync: Sync;
  target: string | undefined;
  onDismiss: () => void;
};

function SyncCard({ guildId, sync, target, onDismiss }: SyncCardProps) {
  const step = describeSync(sync, target);
  const barRef = useRef<HTMLDivElement>(null);
  const { mutate: cancel, isPending: cancelling } = useMutation({
    mutationFn: () => cancelSync(guildId),
  });
  const stepIndex = STEP_INDEX[sync.status];
  const cancellable =
    target === undefined && (sync.status === "waiting" || sync.status === "reading");

  useLayoutEffect(() => {
    barRef.current?.style.setProperty("--progress", String(step.progress ?? 0));
  }, [step.progress]);

  return (
    <li className={`sync-card sync-card--${step.state}`}>
      <div className="sync-card__text" role="status">
        <h3 className="sync-card__title">{step.title}</h3>
        <p className="sync-card__detail">{step.detail}</p>
      </div>
      {sync.kind === "harem" && step.state === "active" ? (
        <ol className="sync-card__steps">
          {HAREM_STEPS.map((label, index) => (
            <li
              key={label}
              className="sync-card__step"
              aria-current={index === stepIndex ? "step" : undefined}
              data-done={stepIndex !== undefined && index < stepIndex ? "" : undefined}
            >
              {label}
            </li>
          ))}
        </ol>
      ) : null}
      {step.progress === null ? null : (
        <div className="sync-card__bar" ref={barRef} aria-hidden="true">
          <div className="sync-card__fill" />
        </div>
      )}
      <div className="sync-card__actions">
        {cancellable ? (
          <button
            className="button button--ghost button--small"
            type="button"
            disabled={cancelling}
            onClick={() => {
              cancel();
            }}
          >
            Cancel
          </button>
        ) : null}
        {step.state === "active" ? null : (
          <button className="button button--ghost button--small" type="button" onClick={onDismiss}>
            Dismiss
          </button>
        )}
      </div>
    </li>
  );
}
