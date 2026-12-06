import { z } from "zod";

// A member of the guild who plays Mudae there, as the bot last saw them.
export const Member = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.url(),
  characterCount: z.int(),
});
export type Member = z.infer<typeof Member>;

// Sorted by display name.
export const ListMembersResponse = z.object({ members: z.array(Member) });
export type ListMembersResponse = z.infer<typeof ListMembersResponse>;
