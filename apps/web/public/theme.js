// Runs before the first paint, so a chosen theme never flashes the other one. src/theme.ts takes over.
try {
  const { theme } = JSON.parse(localStorage.getItem("mudae-watcher:settings") ?? "{}");
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // The system's theme then.
}
