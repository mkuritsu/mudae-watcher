import { ConfirmDialog } from "./confirm-dialog.tsx";

type LogoutDialogProps = {
  open: boolean;
  pending: boolean;
  failed: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function LogoutDialog({ failed, ...dialog }: LogoutDialogProps) {
  return (
    <ConfirmDialog
      {...dialog}
      title="Log out?"
      confirm="Log out"
      confirming="Logging out…"
      dismiss="Cancel"
      error={failed ? "Couldn’t log you out. Try again." : null}
    >
      You’ll need to log in with Discord again to see your servers.
    </ConfirmDialog>
  );
}
