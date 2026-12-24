import type {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  OwnedCharacter,
  OwnershipChanges,
  RecordClaimResponse,
  RecordHaremPageResponse,
  RecordRollsResponse,
  RecordTradeResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import {
  AddRegistrationRequest,
  GuildParams,
  RecordClaimParams,
  RecordClaimRequest,
  RecordDivorceRequest,
  RecordGiftRequest,
  RecordHaremPageRequest,
  RecordPageGiftRequest,
  RecordRollsRequest,
  RecordTradeRequest,
  RemoveRegistrationParams,
  SyncParams,
} from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { defineMiddleware } from "hono/handler";
import { timingSafeEqual } from "hono/utils/buffer";
import type { z } from "zod";
import { prettifyError } from "zod";

import { isoTime } from "../guilds/collection-character.ts";
import type {
  CharacterChanges,
  ClaimResult,
  OwnedCharacter as StoredCharacter,
} from "../guilds/guild.ts";
import { guild } from "../guilds/guild.ts";
import { registrations } from "../guilds/registrations.ts";
import { syncs } from "../syncs/syncs.ts";

const authMiddleware = defineMiddleware<{ Bindings: Env }>(async (c, next) => {
  const apiToken = c.env.ENVIRONMENT === "local" ? "undefined" : c.env.API_TOKEN;
  if (apiToken === undefined) {
    throw new Error(`API_TOKEN is not set for the ${c.env.ENVIRONMENT} environment`);
  }
  const authorization = c.req.header("authorization") ?? "";
  const authorized = await timingSafeEqual(authorization, `Bearer ${apiToken}`);
  if (!authorized) {
    return c.json({ error: "Unauthorized" } satisfies ApiError, 401, {
      "www-authenticate": "Bearer",
    });
  }
  return next();
});

async function listRegistrations(c: Context<{ Bindings: Env }>) {
  const list = await registrations(c.env).list();
  return c.json({ registrations: list } satisfies ListRegistrationsResponse);
}

function readJson(c: Context): Promise<{ valid: true; body: unknown } | { valid: false }> {
  return c.req.json<unknown>().then(
    (body) => ({ valid: true, body }) as const,
    () => ({ valid: false }) as const,
  );
}

function invalidJson(c: Context) {
  return c.json({ error: "Request body must be valid JSON" } satisfies ApiError, 400);
}

async function addRegistration(c: Context<{ Bindings: Env }>) {
  const json = await readJson(c);
  if (!json.valid) {
    return invalidJson(c);
  }
  const request = AddRegistrationRequest.safeParse(json.body);
  if (!request.success) {
    return c.json({ error: prettifyError(request.error) } satisfies ApiError, 400);
  }
  const result = await registrations(c.env).add(request.data.guildId);
  return c.json(result satisfies AddRegistrationResponse, result.created ? 201 : 200);
}

async function removeRegistration(c: Context<{ Bindings: Env }, "/registrations/:guildId">) {
  const params = RemoveRegistrationParams.safeParse(c.req.param());
  if (!params.success) {
    return c.json({ error: prettifyError(params.error) } satisfies ApiError, 400);
  }
  const removed = await registrations(c.env).remove(params.data.guildId);
  return c.json({ removed } satisfies RemoveRegistrationResponse);
}

async function recordClaim(c: Context<{ Bindings: Env }, "/guilds/:guildId/claims">) {
  const params = RecordClaimParams.safeParse(c.req.param());
  if (!params.success) {
    return c.json({ error: prettifyError(params.error) } satisfies ApiError, 400);
  }
  const json = await readJson(c);
  if (!json.valid) {
    return invalidJson(c);
  }
  const request = RecordClaimRequest.safeParse(json.body);
  if (!request.success) {
    return c.json({ error: prettifyError(request.error) } satisfies ApiError, 400);
  }
  const { guildId } = params.data;
  if (!(await registrations(c.env).has(guildId))) {
    return c.json({ error: `Guild ${guildId} is not registered` } satisfies ApiError, 404);
  }
  const { user, characterId, kakera, at } = request.data;
  const result = await guild(c.env, guildId).recordClaim(user, characterId, kakera, Date.parse(at));
  return c.json(toClaimResponse(result) satisfies RecordClaimResponse);
}

function toClaimResponse(result: ClaimResult): RecordClaimResponse {
  switch (result.status) {
    case "claimed":
      return { status: "claimed", character: toOwnedCharacter(result.character) };
    case "unknown-character":
      return { status: "unknown-character" };
  }
}

function toOwnedCharacter(character: StoredCharacter): OwnedCharacter {
  return {
    ...character,
    claimedAt: new Date(character.claimedAt).toISOString(),
    kakeraUpdatedAt: isoTime(character.kakeraUpdatedAt),
  };
}

function toOwnershipChanges(changes: CharacterChanges): OwnershipChanges {
  return {
    moved: changes.moved.map(toOwnedCharacter),
    removed: changes.removed.map(toOwnedCharacter),
    unknown: changes.unknown,
  };
}

type GuildRequest<T> =
  | { valid: true; guildId: string; body: T }
  | { valid: false; response: Response };

async function readGuildRequest<T>(
  c: Context<{ Bindings: Env }>,
  schema: { safeParse(data: unknown): z.ZodSafeParseResult<T> },
): Promise<GuildRequest<T>> {
  const params = GuildParams.safeParse(c.req.param());
  if (!params.success) {
    return {
      valid: false,
      response: c.json({ error: prettifyError(params.error) } satisfies ApiError, 400),
    };
  }
  const json = await readJson(c);
  if (!json.valid) {
    return { valid: false, response: invalidJson(c) };
  }
  const request = schema.safeParse(json.body);
  if (!request.success) {
    return {
      valid: false,
      response: c.json({ error: prettifyError(request.error) } satisfies ApiError, 400),
    };
  }
  const { guildId } = params.data;
  if (!(await registrations(c.env).has(guildId))) {
    return {
      valid: false,
      response: c.json({ error: `Guild ${guildId} is not registered` } satisfies ApiError, 404),
    };
  }
  return { valid: true, guildId, body: request.data };
}

async function recordDivorce(c: Context<{ Bindings: Env }, "/guilds/:guildId/divorces">) {
  const request = await readGuildRequest(c, RecordDivorceRequest);
  if (!request.valid) {
    return request.response;
  }
  const { userId, characterName, at } = request.body;
  const changes = await guild(c.env, request.guildId).recordDivorce(
    userId,
    characterName,
    Date.parse(at),
  );
  return c.json(toOwnershipChanges(changes) satisfies OwnershipChanges);
}

async function recordGift(c: Context<{ Bindings: Env }, "/guilds/:guildId/gifts">) {
  const request = await readGuildRequest(c, RecordGiftRequest);
  if (!request.valid) {
    return request.response;
  }
  const { recipient, characterNames, at } = request.body;
  const changes = await guild(c.env, request.guildId).recordGift(
    recipient,
    characterNames,
    Date.parse(at),
  );
  return c.json(toOwnershipChanges(changes) satisfies OwnershipChanges);
}

async function recordPageGift(c: Context<{ Bindings: Env }, "/guilds/:guildId/page-gifts">) {
  const request = await readGuildRequest(c, RecordPageGiftRequest);
  if (!request.valid) {
    return request.response;
  }
  const { giverId, recipient, pages, at } = request.body;
  const changes = await guild(c.env, request.guildId).recordPageGift(
    giverId,
    recipient,
    pages,
    Date.parse(at),
  );
  return c.json(toOwnershipChanges(changes) satisfies OwnershipChanges);
}

async function recordTrade(c: Context<{ Bindings: Env }, "/guilds/:guildId/trades">) {
  const request = await readGuildRequest(c, RecordTradeRequest);
  if (!request.valid) {
    return request.response;
  }
  const { sides, at } = request.body;
  const changes = await guild(c.env, request.guildId).recordTrade(sides, Date.parse(at));
  return c.json({
    ...toOwnershipChanges(changes),
    completedTrades: changes.completedTrades,
  } satisfies RecordTradeResponse);
}

async function recordRolls(c: Context<{ Bindings: Env }, "/guilds/:guildId/rolls">) {
  const request = await readGuildRequest(c, RecordRollsRequest);
  if (!request.valid) {
    return request.response;
  }
  const recorded = await guild(c.env, request.guildId).recordRolls(
    request.body.rolls.map((roll) => ({ ...roll, at: Date.parse(roll.at) })),
  );
  return c.json({ recorded } satisfies RecordRollsResponse);
}

// The bot keeps this socket open to learn whose `$mmkm` to read (see `Syncs`).
async function syncSocket(c: Context<{ Bindings: Env }>) {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected a WebSocket upgrade" } satisfies ApiError, 426);
  }
  const response = await syncs(c.env).fetch("https://syncs/bot", {
    headers: { upgrade: "websocket" },
  });
  return new Response(null, { status: response.status, webSocket: response.webSocket });
}

async function recordHaremPage(c: Context<{ Bindings: Env }, "/syncs/:syncId/pages">) {
  const params = SyncParams.safeParse(c.req.param());
  if (!params.success) {
    return c.json({ error: prettifyError(params.error) } satisfies ApiError, 400);
  }
  const json = await readJson(c);
  if (!json.valid) {
    return invalidJson(c);
  }
  const request = RecordHaremPageRequest.safeParse(json.body);
  if (!request.success) {
    return c.json({ error: prettifyError(request.error) } satisfies ApiError, 400);
  }
  const accepted = await syncs(c.env).recordHaremPage(params.data.syncId, request.data);
  return c.json({ accepted } satisfies RecordHaremPageResponse);
}

export const botService = new Hono<{ Bindings: Env }>()
  .use(authMiddleware)
  .get("/registrations", listRegistrations)
  .post("/registrations", addRegistration)
  .delete("/registrations/:guildId", removeRegistration)
  .post("/guilds/:guildId/claims", recordClaim)
  .post("/guilds/:guildId/divorces", recordDivorce)
  .post("/guilds/:guildId/gifts", recordGift)
  .post("/guilds/:guildId/page-gifts", recordPageGift)
  .post("/guilds/:guildId/trades", recordTrade)
  .post("/guilds/:guildId/rolls", recordRolls)
  .get("/syncs/socket", syncSocket)
  .post("/syncs/:syncId/pages", recordHaremPage);
