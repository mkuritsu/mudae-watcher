import type { APIEmbed } from "discord.js";

const WATCHED = 0xf3_b9_4d;
const NOT_WATCHED = 0xff_8a_8a;

export const MAX_DESCRIPTION_LENGTH = 4096;

function embed(color: number, description: string, notes: ReadonlyArray<string>): APIEmbed {
  return {
    color,
    description,
    ...(notes.length > 0 && { footer: { text: notes.join("\n") } }),
  };
}

export function watchedEmbed(description: string, notes: ReadonlyArray<string> = []): APIEmbed {
  return embed(WATCHED, description, notes);
}

export function unwatchedEmbed(description: string): APIEmbed {
  return embed(NOT_WATCHED, description, []);
}
