import { z } from "zod";

export const Guild = z.object({
  id: z.string(),
  name: z.string(),
  iconUrl: z.url().nullable(),
  registered: z.boolean(),
  // Owners and members with Manage Server can add characters to anyone's collection.
  canManage: z.boolean(),
});
export type Guild = z.infer<typeof Guild>;

// Sorted: registered guilds first, then by name.
export const ListGuildsResponse = z.object({ guilds: z.array(Guild) });
export type ListGuildsResponse = z.infer<typeof ListGuildsResponse>;
