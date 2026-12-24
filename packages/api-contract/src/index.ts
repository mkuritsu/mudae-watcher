import { z } from "zod";

export * from "./admin.ts";
export * from "./auth.ts";
export * from "./catalog.ts";
export * from "./collection.ts";
export * from "./gender.ts";
export * from "./guilds.ts";
export * from "./logs.ts";
export * from "./members.ts";
export * from "./syncs.ts";
export * from "./trades.ts";

export const ApiError = z.compile(z.object({ error: z.string() }));
export type ApiError = z.infer<typeof ApiError>;
