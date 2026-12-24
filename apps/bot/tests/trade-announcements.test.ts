import { describe, expect, it } from "vite-plus/test";

import { MAX_DESCRIPTION_LENGTH } from "../src/embeds.ts";
import { formatRoomInvite, formatTradeOffer } from "../src/trade-announcements.ts";

const people = { guildId: "1", channelId: "2", proposerId: "10", partnerId: "20" };
const url = "https://watcher.example/servers/1/trading/abc";
const commands = { proposer: "$trade <@20> Rem (DN)$Emilia", partner: "Ram" };
const offer = { kind: "announce-trade", ...people, url, agreed: false, commands } as const;

describe("formatRoomInvite", () => {
  it("says who is waiting and links the room", () => {
    expect(formatRoomInvite({ kind: "announce-room", ...people, url })).toMatchObject({
      title: "Trading room 🤝",
      url,
      description: `<@10> opened a trading room with you and is waiting there!\n\n**[Join the room](${url})**`,
      footer: { text: "The room closes after an hour without a trade." },
    });
  });
});

describe("formatTradeOffer", () => {
  it("shows the link and what each side sends", () => {
    const embeds = formatTradeOffer(offer);

    expect(embeds).toHaveLength(1);
    expect(embeds[0]).toMatchObject({
      title: "Trade offer 🤝",
      url,
      description: [
        "<@10> wants to trade with <@20>!",
        `**[See the trade](${url})**`,
        "",
        "**1.** <@10> sends:",
        "```",
        "$trade <@20> Rem (DN)$Emilia",
        "```",
        "",
        "**2.** When Mudae asks, <@20> answers:",
        "```",
        "Ram",
        "```",
      ].join("\n"),
    });
  });

  it("says when both agreed on it in a trading room", () => {
    expect(formatTradeOffer({ ...offer, agreed: true })[0]).toMatchObject({
      title: "Trade agreed 🤝",
      description: expect.stringContaining("<@20> and <@10> agreed on a trade!"),
    });
  });

  it("splits long commands over several embeds, in full", () => {
    const long = "x".repeat(3000);
    const embeds = formatTradeOffer({ ...offer, commands: { proposer: long, partner: long } });
    const descriptions = embeds.map(({ description = "" }) => description);

    expect(descriptions).toHaveLength(2);
    expect(descriptions.every(({ length }) => length <= MAX_DESCRIPTION_LENGTH)).toBe(true);
    expect(descriptions.every((description) => description.includes(long))).toBe(true);
    expect(embeds[1]?.title).toBeUndefined();
  });
});
