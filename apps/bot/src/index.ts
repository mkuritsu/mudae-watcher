import { startBot } from "./bot.ts";
import type { Config } from "./config.ts";
import { ConfigError, loadConfig } from "./config.ts";

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error: unknown) {
  if (!ConfigError.is(error)) {
    throw error;
  }
  console.error(
    `${error.message}\n\nSet these in the env file of the script you ran: .env.local (dev, start:local), .env.dev (start:dev) or .env (start). See apps/bot/.env.example.`,
  );
  process.exit(1);
}

await startBot(config);
