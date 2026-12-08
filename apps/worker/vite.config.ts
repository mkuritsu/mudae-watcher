import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig(({ mode }) => ({
  publicDir: "../web/dist",
  plugins: [
    mode === "test"
      ? cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } })
      : cloudflare(),
  ],
  server: { port: 8787, strictPort: true },
  preview: { port: 8787, strictPort: true },
}));
