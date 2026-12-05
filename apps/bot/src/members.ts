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
