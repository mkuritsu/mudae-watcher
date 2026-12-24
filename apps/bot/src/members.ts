import type { GuildUser } from "@mudae-watcher/service-contract";

export type NamedMember = {
  id: string;
  user: { username: string };
};

// Mudae's "Belongs to" footer names the claimer by their unique Discord username.
export function findMemberByUsername<T extends NamedMember>(
  members: Iterable<T>,
  username: string,
): T | null {
  for (const member of members) {
    if (member.user.username === username) {
      return member;
    }
  }
  return null;
}

export type ClaimingMember = NamedMember & {
  displayName: string;
  displayAvatarURL(options: { extension: "webp"; size: 128 }): string;
};

export function toGuildUser(member: ClaimingMember): GuildUser {
  return {
    userId: member.id,
    username: member.user.username,
    displayName: member.displayName,
    avatarUrl: member.displayAvatarURL({ extension: "webp", size: 128 }),
  };
}

export type DiscordUser = ClaimingMember["user"] &
  Pick<ClaimingMember, "id" | "displayName" | "displayAvatarURL">;

export function userProfile(user: DiscordUser): GuildUser {
  return {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.displayAvatarURL({ extension: "webp", size: 128 }),
  };
}

export type ListedMember = ClaimingMember & { user: { username: string; bot: boolean } };

// Discord's largest page of guild members.
export const MEMBERS_PAGE = 1000;
// Past this many pages, the rest of a huge guild is left out.
const MAX_MEMBER_PAGES = 10;

// Everyone in the guild but bots, a page at a time: `listPage` lists the members whose IDs come
// after `after`, in ID order.
export async function listGuildUsers(
  listPage: (after: string | undefined) => Promise<Iterable<ListedMember>>,
): Promise<Array<GuildUser>> {
  const users: Array<GuildUser> = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_MEMBER_PAGES; page++) {
    const members = [...(await listPage(after))];
    users.push(...members.flatMap((member) => (member.user.bot ? [] : [toGuildUser(member)])));
    after = members.at(-1)?.id;
    if (members.length < MEMBERS_PAGE || after === undefined) {
      break;
    }
  }
  return users;
}
