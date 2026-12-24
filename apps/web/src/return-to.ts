const STORAGE_KEY = "mudae-watcher:return-to";

export function rememberDestination(href: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, href);
  } catch (error: unknown) {
    console.error("Could not remember the page to return to:", error);
  }
}

export function takeDestination(): string | null {
  try {
    const href = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return href !== null && /^\/(?![/\\])/.test(href) ? href : null;
  } catch {
    return null;
  }
}
