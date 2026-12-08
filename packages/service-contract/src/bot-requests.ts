import { z } from "zod";

import { GuildUser } from "./claims.ts";
import { ListeningSync } from "./syncs.ts";

// What the worker asks the bot over its socket (`GET /api/bot/syncs/socket`), which only the bot can
// answer from Discord: everyone in a guild, or one member of it. Bots are never members.
export const BotRequest = z.compile(
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("list-members"), guildId: z.string() }),
    z.object({ kind: z.literal("get-member"), guildId: z.string(), userId: z.string() }),
  ]),
);
export type BotRequest = z.infer<typeof BotRequest>;

export const BotAnswer = z.compile(
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("members"), members: z.array(GuildUser) }),
    // Null when the user is not in the guild, or is a bot.
    z.object({ kind: z.literal("member"), member: GuildUser.nullable() }),
    z.object({ kind: z.literal("failed") }),
  ]),
);
export type BotAnswer = z.infer<typeof BotAnswer>;

// Everything the worker sends the bot: who to listen for, and its questions, each with an `id`
// that the bot's `BotReply` repeats.
export const WorkerMessage = z.compile(
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("listening"), syncs: z.array(ListeningSync) }),
    z.object({ type: z.literal("request"), id: z.string(), request: BotRequest }),
  ]),
);
export type WorkerMessage = z.infer<typeof WorkerMessage>;

export const BotReply = z.compile(
  z.object({ type: z.literal("reply"), id: z.string(), answer: BotAnswer }),
);
export type BotReply = z.infer<typeof BotReply>;
