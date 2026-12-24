import type { ReactNode } from "react";
import { useId } from "react";

import { isBackdropClick, useModal } from "./dialog.ts";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  dismiss: string;
  confirming: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmDialog({
  open,
  title,
  children,
  confirm,
  dismiss,
  confirming,
  pending,
  error,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useModal(open);
  const titleId = useId();
  const textId = useId();

  return (
    <dialog
      className="dialog confirm-dialog"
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
        {title}
      </h2>
      <p className="confirm-dialog__text" id={textId}>
        {children}
      </p>
      {error === null ? null : (
        <p className="confirm-dialog__error" role="alert">
          {error}
        </p>
      )}
      <div className="confirm-dialog__actions">
        <button className="button button--ghost" type="button" onClick={onClose}>
          {dismiss}
        </button>
        <button
          className="button button--danger"
          type="button"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? confirming : confirm}
        </button>
      </div>
    </dialog>
  );
}
