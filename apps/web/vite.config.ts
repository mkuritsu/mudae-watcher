import mdx from "@mdx-js/rollup";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import remarkFrontmatter from "remark-frontmatter";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import { defineConfig } from "vite-plus";

// Forwards /api to `vp run @mudae-watcher/worker#dev`. Keeps the Host header (no `changeOrigin`):
// the worker builds the Discord OAuth redirect URI from it, which must point back at this server.
const apiProxy = { "/api": { target: "http://localhost:8787", ws: true } };

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    { enforce: "pre", ...mdx({ remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter] }) },
    react(),
  ],
  build: {
    // The first versions with light-dark(): its fallback for older ones ignores a nested color-scheme.
    cssTarget: ["chrome123", "safari17.5", "firefox120"],
  },
  server: {
    // Discord only redirects to registered URLs, so the dev origin must not change.
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy: apiProxy,
  },
  test: {
    environment: "happy-dom",
  },
});
