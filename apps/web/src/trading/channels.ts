import type { TradeChannel } from "@mudae-watcher/api-contract";

export type ChannelBranch = {
  name: string;
  channel: TradeChannel | null;
  threads: ReadonlyArray<TradeChannel>;
};

export function channelTree(channels: ReadonlyArray<TradeChannel>): Array<ChannelBranch> {
  const branches: Array<ChannelBranch> = [];
  for (const channel of channels) {
    const { name, parentName } = channel;
    const last = branches.at(-1);
    if (parentName === undefined) {
      branches.push({ name, channel, threads: [] });
    } else if (last?.name === parentName) {
      branches.splice(-1, 1, { ...last, threads: [...last.threads, channel] });
    } else {
      branches.push({ name: parentName, channel: null, threads: [channel] });
    }
  }
  return branches;
}
