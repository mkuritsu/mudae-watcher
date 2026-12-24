import type { BotRequest } from "@mudae-watcher/service-contract";
import type { APIEmbed } from "discord.js";

const EMBED_COLOR = 0xf3_b9_4d;

export const MAX_DESCRIPTION_LENGTH = 4096;

type RoomInvite = Extract<BotRequest, { kind: "announce-room" }>;
type TradeOffer = Extract<BotRequest, { kind: "announce-trade" }>;

export function formatRoomInvite({ proposerId, url }: RoomInvite): APIEmbed {
  return {
    color: EMBED_COLOR,
    title: "Live trading 🤝",
    url,
    description: `<@${proposerId}> opened a trading room with you and is waiting there!\n\n**[Join the room](${url})**`,
    footer: { text: "The room closes after an hour without a trade." },
  };
}

function commandBlock(instruction: string, command: string): string {
  return `${instruction}\n\`\`\`\n${command}\n\`\`\``;
}

function packed(blocks: ReadonlyArray<string>): Array<string> {
  const descriptions: Array<string> = [];
  for (const block of blocks) {
    const last = descriptions.at(-1);
    if (last !== undefined && last.length + 2 + block.length <= MAX_DESCRIPTION_LENGTH) {
      descriptions[descriptions.length - 1] = `${last}\n\n${block}`;
    } else {
      descriptions.push(block);
    }
  }
  return descriptions;
}

export function formatTradeOffer(offer: TradeOffer): Array<APIEmbed> {
  const { partnerId, proposerId, url, agreed, commands } = offer;
  const headline = agreed
    ? `<@${partnerId}> and <@${proposerId}> agreed on a trade!`
    : `<@${proposerId}> wants to trade with <@${partnerId}>!`;
  const descriptions = packed([
    `${headline}\n**[See the trade](${url})**`,
    commandBlock(`**1.** <@${proposerId}> sends:`, commands.proposer),
    commandBlock(`**2.** When Mudae asks, <@${partnerId}> answers:`, commands.partner),
  ]);
  return descriptions.map((description, index) => ({
    color: EMBED_COLOR,
    description,
    ...(index === 0 && { title: agreed ? "Trade agreed 🤝" : "Trade offer 🤝", url }),
  }));
}
