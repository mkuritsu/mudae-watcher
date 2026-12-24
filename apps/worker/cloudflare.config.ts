import { bindings, defineConfig, defineWorker, exports } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const sqliteObject = exports.durableObject({ storage: "sqlite" });

// The most Workers Paid allows, for each request to the worker or to a Durable Object.
const MAX_CPU_MS = 5 * 60 * 1000;

function baseWorker(name: string) {
  return defineWorker({
    name,
    entrypoint,
    compatibilityDate: "2026-12-01",
    previewUrls: false,
    workersDev: false,
    observability: { enabled: true },
    limits: { cpuMs: MAX_CPU_MS },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    exports: {
      Registrations: sqliteObject,
      Sessions: sqliteObject,
      Guild: sqliteObject,
      Syncs: sqliteObject,
      Catalog: sqliteObject,
      Trade: sqliteObject,
      TradingRoom: sqliteObject,
    },
  });
}

function durableObjects(worker: ReturnType<typeof baseWorker>) {
  return {
    REGISTRATIONS: bindings.durableObject({ worker, exportName: "Registrations" }),
    SESSIONS: bindings.durableObject({ worker, exportName: "Sessions" }),
    GUILDS: bindings.durableObject({ worker, exportName: "Guild" }),
    SYNCS: bindings.durableObject({ worker, exportName: "Syncs" }),
    CATALOG: bindings.durableObject({ worker, exportName: "Catalog" }),
    TRADES: bindings.durableObject({ worker, exportName: "Trade" }),
    TRADING_ROOMS: bindings.durableObject({ worker, exportName: "TradingRoom" }),
  };
}

const discordSecrets = {
  DISCORD_CLIENT_ID: bindings.secret(),
  DISCORD_CLIENT_SECRET: bindings.secret(),
};

const deployedSecrets = { API_TOKEN: bindings.secret(), ...discordSecrets };

export default defineConfig(({ mode }) => {
  switch (mode) {
    case "production": {
      const worker = baseWorker("mudae-watcher");
      return {
        worker: {
          ...worker,
          env: {
            ENVIRONMENT: bindings.text("production"),
            ...durableObjects(worker),
            ...deployedSecrets,
          },
        },
      };
    }
    case "dev": {
      const worker = baseWorker("mudae-watcher-dev");
      return {
        worker: {
          ...worker,
          env: {
            ENVIRONMENT: bindings.text("dev"),
            ...durableObjects(worker),
            ...deployedSecrets,
          },
        },
      };
    }
    default: {
      const worker = baseWorker("mudae-watcher-local");
      return {
        worker: {
          ...worker,
          env: {
            ENVIRONMENT: bindings.text("local"),
            ...durableObjects(worker),
            ...discordSecrets,
          },
        },
      };
    }
  }
});
