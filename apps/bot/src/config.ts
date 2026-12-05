import type { core } from "zod";
import { z } from "zod";

export type Config = {
  discordToken: string;
  mudaeBotId: string;
  developmentMode: boolean;
  apiService: {
    url: string;
    apiToken: string;
  };
};

const configErrorBrand = Symbol("ConfigError");

export class ConfigError extends Error {
  override readonly name = "ConfigError";
  readonly [configErrorBrand] = true;

  constructor(issues: ReadonlyArray<core.$ZodIssue>) {
    const problems = issues.map((issue) => {
      const name = issue.path.map(String).join(".");
      return `  - ${name ? `${name}: ${issue.message}` : issue.message}`;
    });
    super(`Invalid bot configuration:\n${problems.join("\n")}`);
  }

  static is(error: unknown): error is ConfigError {
    return typeof error === "object" && error !== null && configErrorBrand in error;
  }
}

function required() {
  return z.string({ error: (issue) => (issue.input === undefined ? "is not set" : undefined) });
}

const EnvSchema = z.object({
  DISCORD_TOKEN: required(),
  MUDAE_BOT_ID: required(),
  SERVICE_URL: required().pipe(
    z.url({ protocol: /^https?$/, error: "must be an http:// or https:// URL" }),
  ),
  SERVICE_API_TOKEN: required(),
  DEVELOPMENT_MODE: z.stringbool({ error: "must be true or false" }).default(false),
});

export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(result.error.issues);
  }
  const { data } = result;
  return {
    discordToken: data.DISCORD_TOKEN,
    mudaeBotId: data.MUDAE_BOT_ID,
    developmentMode: data.DEVELOPMENT_MODE,
    apiService: { url: data.SERVICE_URL, apiToken: data.SERVICE_API_TOKEN },
  };
}
