import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

/**
 * Root Vite+ config: the single source of truth for formatting, linting,
 * type-checking and the task runner across the monorepo.
 *
 * Nested `lint` / `fmt` blocks in package configs are ignored by `vp check`;
 * use `overrides` below for package-specific settings.
 */

/** Generated or vendored files that must never be linted or formatted. */
const generated = ["**/dist/**", "**/.cloudflare/**", "**/routeTree.gen.ts"];

export default defineConfig({
  fmt: {
    printWidth: 100,
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    sortImports: true,
    sortPackageJson: true,
    ignorePatterns: [...generated, "pnpm-lock.yaml"],
  },

  lint: {
    // Strict, type-aware preset (type safety, promise handling, type-only imports).
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ...generated],
    options: {
      // Type-aware rules + full TypeScript type checking (tsrs) in `vp lint` / `vp check`.
      typeAware: true,
      typeCheck: true,
      reportUnusedDisableDirectives: "error",
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "no-console": ["error", { allow: ["error"] }],

      // Extra correctness rules on top of the preset.
      "typescript/no-deprecated": "error",
      "typescript/no-unnecessary-condition": "error",
      "typescript/prefer-nullish-coalescing": "error",
      "typescript/prefer-optional-chain": "error",
      "typescript/require-await": "error",
      "typescript/restrict-template-expressions": "error",
      "typescript/no-base-to-string": "error",
      "typescript/prefer-promise-reject-errors": "error",
      "typescript/no-unnecessary-boolean-literal-compare": "error",
      "typescript/no-unnecessary-template-expression": "error",
      "typescript/prefer-readonly": "error",
      "typescript/consistent-type-exports": "error",
      "unicorn/prefer-node-protocol": "error",
      "unicorn/throw-new-error": "error",
      "no-param-reassign": "error",
      "no-var": "error",
      "prefer-const": "error",
    },
    overrides: [
      {
        // Long-running Node.js process: stdout/stderr logging is intentional.
        files: ["apps/bot/**"],
        rules: {
          "no-console": ["error", { allow: ["info", "warn", "error", "debug"] }],
        },
      },
      {
        // TanStack Router redirects and not-founds are thrown by design: `throw redirect(...)`.
        files: ["apps/web/**"],
        rules: {
          "typescript/only-throw-error": [
            "error",
            {
              allow: [
                {
                  from: "package",
                  package: "@tanstack/router-core",
                  name: ["Redirect", "NotFoundError"],
                },
              ],
            },
          ],
        },
      },
      {
        // Search and settings schemas use zod's `.catch()` fallbacks, which this rule mistakes for
        // promise chains.
        files: [
          "apps/web/src/routes/**",
          "apps/web/src/collection/search.ts",
          "apps/web/src/settings.ts",
        ],
        rules: {
          "unicorn/prefer-top-level-await": "off",
        },
      },
      {
        // `cf` infers the worker's types from a namespace import of its entrypoint.
        files: ["apps/worker/cloudflare.config.ts"],
        rules: {
          "import/no-namespace": "off",
        },
      },
    ],
  },

  run: {
    // Cache `vite.config.ts` tasks only. package.json scripts (dev, start, deploy, ...)
    // have side effects and must never be replayed from cache.
    cache: { tasks: true, scripts: false },
  },
});
