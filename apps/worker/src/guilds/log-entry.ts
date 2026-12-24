import type { LogCharacter, LogEntry, ServerMember } from "@mudae-watcher/api-contract";
import type { GuildUser } from "@mudae-watcher/service-contract";

import type { EventGroup } from "./events.ts";
import type { EventListing } from "./guild.ts";

export function toServerMember(user: GuildUser): ServerMember {
  return {
    id: user.userId,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
  };
}

export function toLogEntries({ events, users, characters }: EventListing): Array<LogEntry> {
  const member = (userId: string | null) => {
    const user = userId === null ? undefined : users.get(userId);
    return user ? toServerMember(user) : null;
  };
  const describe = (parts: EventGroup["characters"]): Array<LogCharacter> =>
    parts.map(({ characterId, kakera }) => {
      const character = characters.get(characterId);
      return {
        id: characterId,
        name: character?.name ?? null,
        series: character?.series ?? null,
        imageUrl: character?.imageUrl ?? null,
        kakera,
      };
    });
  return events.map((event) => ({
    id: String(event.id),
    kind: event.kind,
    at: new Date(event.at).toISOString(),
    user: member(event.userId),
    target: member(event.targetId),
    characters: describe(event.characters),
    received: describe(event.received),
  }));
}
