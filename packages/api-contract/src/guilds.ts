import { z } from "zod";

export const Guild = z.compile(
  z.object({
    id: z.string(),
    name: z.string(),
    iconUrl: z.url().nullable(),
    registered: z.boolean(),
    // Owners and members with Administrator or Manage Server can add members to the server.
    canManage: z.boolean(),
  }),
);
export type Guild = z.infer<typeof Guild>;

// Sorted: registered guilds first, then by name.
export const ListGuildsResponse = z.compile(z.object({ guilds: z.array(Guild) }));
export type ListGuildsResponse = z.infer<typeof ListGuildsResponse>;
