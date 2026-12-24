import type { Member, TradeKind } from "@mudae-watcher/api-contract";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { openTradingRoom } from "../api.ts";
import { matchesName } from "../members/roster.ts";
import { aroundFirst, byCollectionSize } from "../trading/partners.ts";
import { isBackdropClick, useModal } from "./dialog.ts";
import { PartnerWheel } from "./partner-wheel.tsx";
import { TradeKindPicker } from "./trade-kind-picker.tsx";

type NewTradeDialogProps = {
  guildId: string;
  members: ReadonlyArray<Member>;
  open: boolean;
  onClose: () => void;
};

const FIND_FROM = 6;

export function NewTradeDialog({ guildId, members, open, onClose }: NewTradeDialogProps) {
  const dialogRef = useModal(open);
  const titleId = useId();
  const [kind, setKind] = useState<TradeKind | null>(null);
  const [wentBack, setWentBack] = useState(false);

  return (
    <dialog
      className="dialog new-trade"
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
        {kind === null ? null : (
          <button
            className="dialog__close new-trade__back"
            type="button"
            aria-label="Back"
            onClick={() => {
              setWentBack(true);
              setKind(null);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M14.500 6 8.500 12l6 6" />
            </svg>
          </button>
        )}
        <h2 className="dialog__title new-trade__title" id={titleId}>
          {kind === null ? "New trade" : "Who with?"}
        </h2>
        <button className="dialog__close" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="new-trade__stage">
        {kind === null ? (
          <div className="new-trade__step" data-from={wentBack ? "back" : undefined} key="kind">
            <TradeKindPicker onPick={setKind} />
          </div>
        ) : (
          <div className="new-trade__step" data-from="next" key="partner">
            <PartnerStep guildId={guildId} kind={kind} members={members} />
          </div>
        )}
      </div>
    </dialog>
  );
}

type PartnerStepProps = {
  guildId: string;
  kind: TradeKind;
  members: ReadonlyArray<Member>;
};

function PartnerStep({ guildId, kind, members }: PartnerStepProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const stepRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const matches = useMemo(
    () => byCollectionSize(members).filter((member) => matchesName(member, find)),
    [members, find],
  );
  const people = useMemo(() => aroundFirst(matches), [matches]);
  const selected = matches.find(({ id }) => id === selectedId) ?? matches[0];
  const openRoom = useMutation({
    mutationFn: (partnerId: string) => openTradingRoom(guildId, partnerId),
    onSuccess: ({ id }) =>
      navigate({
        to: "/servers/$guildId/trading/rooms/$roomId",
        params: { guildId, roomId: id },
      }),
  });

  useEffect(() => {
    stepRef.current
      ?.querySelector<HTMLInputElement>("input[type=radio]:checked")
      ?.focus({ preventScroll: true });
  }, []);

  if (members.length === 0) {
    return <p className="new-trade__empty">Mudae Watcher hasn’t seen anyone else play here yet.</p>;
  }
  async function start(partnerId: string) {
    if (kind === "online") {
      openRoom.mutate(partnerId);
      return;
    }
    await navigate({
      to: "/servers/$guildId/trading/new",
      params: { guildId },
      search: { partner: partnerId },
    });
  }
  return (
    <div className="new-trade__partner" ref={stepRef}>
      {members.length > FIND_FROM ? (
        <input
          className="series-filter__find"
          type="search"
          value={find}
          placeholder="Find someone"
          aria-label="Find someone"
          onChange={(event) => {
            setFind(event.target.value);
            setSelectedId(null);
          }}
        />
      ) : null}
      {selected ? (
        <PartnerWheel people={people} selected={selected} onSelect={setSelectedId} />
      ) : (
        <p className="new-trade__empty" role="status">
          No one by that name.
        </p>
      )}
      {openRoom.isError ? (
        <p className="confirm-dialog__error" role="alert">
          Couldn’t open the room: {openRoom.error.message}
        </p>
      ) : null}
      <button
        className="button button--primary new-trade__start"
        type="button"
        disabled={!selected || openRoom.isPending}
        aria-busy={openRoom.isPending}
        onClick={() => {
          if (selected) {
            void start(selected.id);
          }
        }}
      >
        <span className="new-trade__start-label">
          {openRoom.isPending ? "Opening the room…" : startLabel(kind, selected)}
        </span>
      </button>
    </div>
  );
}

function startLabel(kind: TradeKind, partner: Member | undefined): string {
  if (!partner) {
    return "Pick someone";
  }
  return kind === "online"
    ? `Open a room with ${partner.displayName}`
    : `Trade with ${partner.displayName}`;
}
