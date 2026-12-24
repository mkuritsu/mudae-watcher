import type { ReactNode } from "react";
import { useRef, useState } from "react";

import { ConfirmDialog } from "./confirm-dialog.tsx";

type CancelTradeProps = {
  children: ReactNode;
  disabled?: boolean;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
};

export function CancelTrade({
  children,
  disabled = false,
  pending = false,
  error = null,
  onConfirm,
}: CancelTradeProps) {
  const [asking, setAsking] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        className="button button--ghost button--small trade-cancel"
        type="button"
        ref={buttonRef}
        aria-haspopup="dialog"
        onClick={() => {
          setAsking(true);
        }}
      >
        Cancel trade
      </button>
      <ConfirmDialog
        open={asking}
        title="Cancel this trade?"
        confirm="Cancel trade"
        confirming="Cancelling…"
        dismiss="Keep it"
        pending={pending || disabled}
        error={error}
        onConfirm={onConfirm}
        onClose={() => {
          setAsking(false);
          buttonRef.current?.focus();
        }}
      >
        {children}
      </ConfirmDialog>
    </>
  );
}
