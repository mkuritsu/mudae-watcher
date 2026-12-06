import { z } from "zod";

export * from "./claims.ts";
export * from "./ownership.ts";
export * from "./registrations.ts";
export * from "./syncs.ts";

export const ApiError = z.compile(z.object({ error: z.string() }));
export type ApiError = z.infer<typeof ApiError>;
