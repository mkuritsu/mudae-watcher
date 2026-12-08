import { z } from "zod";

// A member of the guild who plays Mudae there, as the bot last saw them.
export const Member = z.compile(
  z.object({
    id: z.string(),
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.url(),
    characterCount: z.int(),
  }),
);
export type Member = z.infer<typeof Member>;

// Sorted by display name.
export const ListMembersResponse = z.compile(z.object({ members: z.array(Member) }));
export type ListMembersResponse = z.infer<typeof ListMembersResponse>;

// Someone in the Discord server the bot has not seen play yet, whom a manager can add.
export const ServerMember = z.compile(
  z.object({
    id: z.string(),
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.url(),
  }),
);
export type ServerMember = z.infer<typeof ServerMember>;

// Sorted by display name; bots and the server's members already left out.
export const ListAddableMembersResponse = z.compile(z.object({ members: z.array(ServerMember) }));
export type ListAddableMembersResponse = z.infer<typeof ListAddableMembersResponse>;

export const AddMemberRequest = z.compile(z.object({ userId: z.string().regex(/^\d+$/) }));
export type AddMemberRequest = z.infer<typeof AddMemberRequest>;

export const AddMemberResponse = z.compile(z.object({ member: Member }));
export type AddMemberResponse = z.infer<typeof AddMemberResponse>;
