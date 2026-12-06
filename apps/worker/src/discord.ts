import { prettifyError, z } from "zod";

const API_URL = "https://discord.com/api/v10";
const AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const CDN_URL = "https://cdn.discordapp.com";
export const OAUTH_SCOPES = ["identify", "guilds"] as const;

export type DiscordApplication = {
  clientId: string;
  clientSecret: string;
};

export type DiscordFailure = "unauthorized" | "rate-limited" | "unavailable";

export type DiscordResult<T> = { ok: true; data: T } | { ok: false; error: DiscordFailure };

export type DiscordToken = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: Array<string>;
};

const TokenResponse = z.compile(
  z.object({
    access_token: z.string(),
    refresh_token: z.string(),
    expires_in: z.number(),
    scope: z.string(),
  }),
);

const InvalidGrant = z.compile(z.object({ error: z.literal("invalid_grant") }));

const DiscordUser = z.compile(
  z.object({
    id: z.string(),
    username: z.string(),
    global_name: z.string().nullish(),
    discriminator: z.string(),
    avatar: z.string().nullable(),
  }),
);
export type DiscordUser = z.infer<typeof DiscordUser>;

const DiscordGuild = z.compile(
  z.object({
    id: z.string(),
    name: z.string(),
    icon: z.string().nullable(),
    owner: z.boolean(),
    permissions: z.string().regex(/^\d+$/),
  }),
);
export type DiscordGuild = z.infer<typeof DiscordGuild>;

const DiscordGuilds = z.compile(z.array(DiscordGuild));

export function authorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: OAUTH_SCOPES.join(" "),
    state,
    // Skips the consent screen when the user already authorized these scopes.
    prompt: "none",
  }).toString();
  return url.href;
}

export function exchangeCode(
  application: DiscordApplication,
  code: string,
  redirectUri: string,
): Promise<DiscordResult<DiscordToken>> {
  return requestToken(application, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
}

export function refreshToken(
  application: DiscordApplication,
  token: string,
): Promise<DiscordResult<DiscordToken>> {
  return requestToken(application, { grant_type: "refresh_token", refresh_token: token });
}

export async function revokeToken(application: DiscordApplication, token: string): Promise<void> {
  const url = `${API_URL}/oauth2/token/revoke`;
  try {
    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams({
        client_id: application.clientId,
        client_secret: application.clientSecret,
        token,
        token_type_hint: "refresh_token",
      }),
    });
    if (!response.ok) {
      console.error(`Discord request to ${url} failed with ${response.status}`);
    }
  } catch (error) {
    console.error(`Discord request to ${url} failed:`, error);
  }
}

export function getCurrentUser(accessToken: string): Promise<DiscordResult<DiscordUser>> {
  return call(DiscordUser, `${API_URL}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function getCurrentUserGuilds(
  accessToken: string,
): Promise<DiscordResult<Array<DiscordGuild>>> {
  return call(DiscordGuilds, `${API_URL}/users/@me/guilds?limit=200`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function userAvatarUrl(user: DiscordUser): string {
  if (user.avatar) {
    return `${CDN_URL}/avatars/${user.id}/${user.avatar}.webp?size=128`;
  }
  // https://discord.com/developers/docs/reference#image-formatting-cdn-endpoints (default avatar)
  const index =
    user.discriminator === "0"
      ? Number((BigInt(user.id) >> 22n) % 6n)
      : Number(user.discriminator) % 5;
  return `${CDN_URL}/embed/avatars/${index}.png`;
}

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

// `permissions` are the user's in that guild, overwrites excluded.
export function canManageGuild(guild: DiscordGuild): boolean {
  return guild.owner || (BigInt(guild.permissions) & (ADMINISTRATOR | MANAGE_GUILD)) !== 0n;
}

export function guildIconUrl(guild: DiscordGuild): string | null {
  return guild.icon ? `${CDN_URL}/icons/${guild.id}/${guild.icon}.webp?size=256` : null;
}

async function requestToken(
  application: DiscordApplication,
  grant: Record<string, string>,
): Promise<DiscordResult<DiscordToken>> {
  const requestedAt = Date.now();
  const result = await call(TokenResponse, `${API_URL}/oauth2/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: application.clientId,
      client_secret: application.clientSecret,
      ...grant,
    }),
  });
  if (!result.ok) {
    return result;
  }
  const { access_token, refresh_token, expires_in, scope } = result.data;
  return {
    ok: true,
    data: {
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresAt: requestedAt + expires_in * 1000,
      scopes: scope.split(" "),
    },
  };
}

async function call<T>(
  schema: z.ZodType<T>,
  url: string,
  init: RequestInit,
): Promise<DiscordResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    console.error(`Discord request to ${url} failed:`, error);
    return { ok: false, error: "unavailable" };
  }
  if (response.status === 401) {
    return { ok: false, error: "unauthorized" };
  }
  if (response.status === 429) {
    return { ok: false, error: "rate-limited" };
  }
  const json: unknown = await response.json().catch(() => undefined);
  if (response.status === 400 && InvalidGrant.safeParse(json).success) {
    return { ok: false, error: "unauthorized" };
  }
  if (!response.ok) {
    console.error(`Discord request to ${url} failed with ${response.status}:`, json);
    return { ok: false, error: "unavailable" };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error(`Unexpected Discord response from ${url}:`, prettifyError(parsed.error));
    return { ok: false, error: "unavailable" };
  }
  return { ok: true, data: parsed.data };
}
