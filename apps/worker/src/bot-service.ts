import type {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  RecordClaimResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import {
  AddRegistrationRequest,
  RecordClaimParams,
  RecordClaimRequest,
  RemoveRegistrationParams,
} from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { timingSafeEqual } from "hono/utils/buffer";
import { prettifyError } from "zod";

import { browserBinding, fetchCharacterImage } from "./character-image.ts";
import { guild, registrations } from "./stubs.ts";

const authMiddleware = createMiddleware<{ Bindings: Env }>(async (c, next) => {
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

async function storeCharacterImage(env: Env, guildId: string, characterId: string) {
  try {
    const imageUrl = await fetchCharacterImage(
      browserBinding(env.ENVIRONMENT, env.BROWSER),
      characterId,
    );
    await guild(env, guildId).setCharacterImage(characterId, imageUrl);
  } catch (error: unknown) {
    console.error(`Could not store the image of character ${characterId}:`, error);
  }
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
  const character = await guild(c.env, guildId).recordClaim(
    request.data.user,
    request.data.character,
  );
  // Loading the page takes seconds, so the claim is answered first and a later claim retries a failure.
  if (character.imageUrl === null) {
    c.executionCtx.waitUntil(storeCharacterImage(c.env, guildId, character.characterId));
  }
  return c.json({
    character: { ...character, claimedAt: new Date(character.claimedAt).toISOString() },
  } satisfies RecordClaimResponse);
}

export const botService = new Hono<{ Bindings: Env }>()
  .use(authMiddleware)
  .get("/registrations", listRegistrations)
  .post("/registrations", addRegistration)
  .delete("/registrations/:guildId", removeRegistration)
  .post("/guilds/:guildId/claims", recordClaim);
