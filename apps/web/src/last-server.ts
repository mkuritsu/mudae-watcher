import { readSettings } from "./settings.ts";

const STORAGE_KEY = "mudae-watcher:last-server";

// The server whose page was seen last, which the site opens on when no page is asked for.
export function lastServer(): string | null {
  if (!readSettings().rememberServer) {
    return null;
  }
  try {
    const guildId = localStorage.getItem(STORAGE_KEY);
    return guildId !== null && /^\d+$/.test(guildId) ? guildId : null;
  } catch {
    return null;
  }
}

export function rememberServer(guildId: string) {
  if (!readSettings().rememberServer) {
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, guildId);
  } catch (error: unknown) {
    console.error("Could not remember the server:", error);
  }
}

export function forgetLastServer() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing could have been saved.
  }
}
