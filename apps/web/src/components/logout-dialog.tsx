import { useId } from "react";

import { isBackdropClick, useModal } from "./dialog.ts";

type LogoutDialogProps = {
  open: boolean;
  pending: boolean;
  failed: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function LogoutDialog({ open, pending, failed, onConfirm, onClose }: LogoutDialogProps) {
  const dialogRef = useModal(open);
  const titleId = useId();
  const textId = useId();

  return (
    <dialog
      className="dialog logout-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onClose={onClose}
      onClick={(event) => {
        if (isBackdropClick(event)) {
          onClose();
        }
      }}
    >
      <h2 className="dialog__title" id={titleId}>
        Log out?
      </h2>
      <p className="logout-dialog__text" id={textId}>
        You’ll need to log in with Discord again to see your servers.
      </p>
      {failed ? (
        <p className="logout-dialog__error" role="alert">
          Couldn’t log you out. Try again.
        </p>
      ) : null}
      <div className="logout-dialog__actions">
        <button className="button button--ghost" type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button button--danger"
          type="button"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? "Logging out…" : "Log out"}
        </button>
      </div>
    </dialog>
  );
}
