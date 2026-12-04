import type {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import { AddRegistrationRequest, RemoveRegistrationParams } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { timingSafeEqual } from "hono/utils/buffer";
import { prettifyError } from "zod";

function registrations(env: Env) {
  return env.REGISTRATIONS.getByName("global");
}

const authMiddleware = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const apiToken = c.env.ENVIRONMENT === "local" ? "undefined" : c.env.API_TOKEN;
  if (apiToken === undefined) {
    throw new Error(`API_TOKEN is not set for the ${c.env.ENVIRONMENT} environment`);
  }
  const authorization = c.req.header("authorization") ?? "";
  const authorized = await timingSafeEqual(authorization, `Bearer ${apiToken}`);
  if (!authorized) {
    throw new HTTPException(401, {
      res: Response.json({ error: "Unauthorized" } satisfies ApiError, {
        status: 401,
        headers: { "www-authenticate": "Bearer" },
      }),
    });
  }
  await next();
});

async function listRegistrations(c: Context<{ Bindings: Env }>) {
  const list = await registrations(c.env).list();
  return c.json({ registrations: list } satisfies ListRegistrationsResponse);
}

async function addRegistration(c: Context<{ Bindings: Env }>) {
  const json = await c.req.json<unknown>().then(
    (body) => ({ valid: true, body }) as const,
    () => ({ valid: false }) as const,
  );
  if (!json.valid) {
    return c.json({ error: "Request body must be valid JSON" } satisfies ApiError, 400);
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

export const botService = new Hono<{ Bindings: Env }>()
  .use(authMiddleware)
  .get("/registrations", listRegistrations)
  .post("/registrations", addRegistration)
  .delete("/registrations/:guildId", removeRegistration);
