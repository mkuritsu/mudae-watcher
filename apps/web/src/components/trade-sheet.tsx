import { useId, useRef } from "react";

import { plural } from "../sync/progress.ts";
import { isFull } from "../trading/offers.ts";
import { isBackdropClick, useModal } from "./dialog.ts";
import type { PickerProps } from "./trade-picker.tsx";
import { collectionTitle, PickerCollection } from "./trade-picker.tsx";

type TradeSheetProps = PickerProps & {
  open: boolean;
  onClose: () => void;
};

export function TradeSheet({ open, onClose, ...picker }: TradeSheetProps) {
  const dialogRef = useModal(open);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const side = picker.sides[picker.shown] ?? picker.sides[0];

  return (
    <dialog
      className="dialog trade-sheet"
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (isBackdropClick(event)) {
          onClose();
        }
      }}
    >
      <div className="dialog__header trade-sheet__header">
        <div>
          <h2 className="dialog__title" id={titleId}>
            {collectionTitle(side)}
          </h2>
          <p className="trade-sheet__count" role="status">
            {plural(side.offer.length, "character")} in the trade
            {side.onToggle && isFull(side.offer) ? " · full" : ""}
          </p>
        </div>
        <button className="dialog__close" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="trade-sheet__body" ref={bodyRef}>
        <PickerCollection
          {...picker}
          onPageChange={() => {
            bodyRef.current?.scrollTo({ top: 0 });
          }}
        />
      </div>
      <div className="trade-sheet__footer">
        <button className="button button--primary" type="button" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
