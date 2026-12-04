import { z } from "zod";

import { Snowflake } from "./snowflake.ts";

export const User = z.compile(
  z.object({
    id: Snowflake,
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.url(),
  }),
);
export type User = z.infer<typeof User>;

export const GetMeResponse = z.compile(z.object({ user: User }));
export type GetMeResponse = z.infer<typeof GetMeResponse>;

// Why a Discord login failed, sent to the website as `/?loginError=<reason>`.
export const LoginError = z.compile(z.enum(["cancelled", "failed"]));
export type LoginError = z.infer<typeof LoginError>;
