import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // The website is built on its own (apps/web) and published as the worker's static assets.
  publicDir: "../web/dist",
  plugins: [cloudflare()],
  // The website's dev server proxies /api here, and the bot's local SERVICE_URL points here.
  server: { port: 8787, strictPort: true },
  preview: { port: 8787, strictPort: true },
});
