import { z } from "zod";

export const Snowflake = z.string().regex(/^\d{17,20}$/, "must be a Discord ID");
export type Snowflake = z.infer<typeof Snowflake>;
