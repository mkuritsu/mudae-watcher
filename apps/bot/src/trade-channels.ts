import type { TextChannel } from "@mudae-watcher/service-contract";
import type { Guild } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";

export type ListedThread = {
  id: string;
  name: string;
  parent: { id: string; name: string } | null;
};

export function withThreads(
  channels: ReadonlyArray<TextChannel>,
  threads: ReadonlyArray<ListedThread>,
): Array<TextChannel> {
  const byParent = Map.groupBy(threads, ({ parent }) => parent?.id);
  const listed = new Set<string | undefined>(channels.map(({ id }) => id));
  const threadsOf = (parentId: string | undefined) =>
    (byParent.get(parentId) ?? []).flatMap(({ id, name, parent }) =>
      parent ? [{ id, name, parentName: parent.name }] : [],
    );
  const elsewhere = Array.from(byParent.keys()).filter((parentId) => !listed.has(parentId));
  return [
    ...channels.flatMap((channel) => [channel, ...threadsOf(channel.id)]),
    ...elsewhere.flatMap(threadsOf),
  ];
}

export async function postableChannels(guild: Guild): Promise<Array<TextChannel>> {
  const { me } = guild.members;
  const channels = Array.from(guild.channels.cache.values())
    .filter((channel) => channel.type === ChannelType.GuildText)
    .filter((channel) =>
      me
        ?.permissionsIn(channel)
        .has([
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
        ]),
    )
    .toSorted((a, b) => a.position - b.position)
    .map(({ id, name }) => ({ id, name }));
  const { threads } = await guild.channels.fetchActiveThreads();
  const postable = Array.from(threads.values()).filter(
    (thread) =>
      thread.sendable &&
      me
        ?.permissionsIn(thread)
        .has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.EmbedLinks]),
  );
  return withThreads(channels, postable);
}
