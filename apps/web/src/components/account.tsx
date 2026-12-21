import type { User } from "@mudae-watcher/api-contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { logout } from "../api.ts";
import { clearSession } from "../session.ts";
import { LogoutDialog } from "./logout-dialog.tsx";
import { SettingsDialog } from "./settings-dialog.tsx";

export function Account({ user }: { user: User }) {
  const [dialog, setDialog] = useState<"settings" | "logout" | null>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const logoutRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const {
    mutate: logOut,
    isPending: loggingOut,
    isError: logoutFailed,
    reset: resetLogout,
  } = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      clearSession(queryClient);
      await navigate({ to: "/" });
    },
  });

  return (
    <div className="account">
      <img className="avatar" src={user.avatarUrl} alt="" width={32} height={32} />
      <span className="account__name">{user.displayName}</span>
      <button
        className="account__button"
        type="button"
        ref={settingsRef}
        aria-label="Settings"
        aria-haspopup="dialog"
        title="Settings"
        onClick={() => {
          setDialog("settings");
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      <button
        className="account__button account__button--danger"
        type="button"
        ref={logoutRef}
        aria-label="Log out"
        aria-haspopup="dialog"
        title="Log out"
        onClick={() => {
          resetLogout();
          setDialog("logout");
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        </svg>
      </button>
      <SettingsDialog
        open={dialog === "settings"}
        onClose={() => {
          setDialog(null);
          settingsRef.current?.focus();
        }}
      />
      <LogoutDialog
        open={dialog === "logout"}
        pending={loggingOut}
        failed={logoutFailed}
        onConfirm={() => {
          logOut();
        }}
        onClose={() => {
          setDialog(null);
          logoutRef.current?.focus();
        }}
      />
    </div>
  );
}
