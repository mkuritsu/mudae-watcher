import { z } from "zod";

export * from "./auth.ts";
export * from "./guilds.ts";

export const ApiError = z.compile(z.object({ error: z.string() }));
export type ApiError = z.infer<typeof ApiError>;
