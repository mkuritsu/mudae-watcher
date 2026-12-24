import { z } from "zod";

export * from "./bot-requests.ts";
export * from "./claims.ts";
export * from "./ownership.ts";
export * from "./registrations.ts";
export * from "./rolls.ts";
export * from "./syncs.ts";

export const ApiError = z.compile(z.object({ error: z.string() }));
export type ApiError = z.infer<typeof ApiError>;
