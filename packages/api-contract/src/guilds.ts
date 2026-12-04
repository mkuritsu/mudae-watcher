import { z } from "zod";

import { Snowflake } from "./snowflake.ts";

export const Guild = z.compile(
  z.object({
    id: Snowflake,
    name: z.string(),
    iconUrl: z.url().nullable(),
    registered: z.boolean(),
  }),
);
export type Guild = z.infer<typeof Guild>;

// Sorted: registered guilds first, then by name.
export const ListGuildsResponse = z.compile(z.object({ guilds: z.array(Guild) }));
export type ListGuildsResponse = z.infer<typeof ListGuildsResponse>;
