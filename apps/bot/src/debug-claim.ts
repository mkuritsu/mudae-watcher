import type { ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";

import type { ApiService } from "./api-service.ts";
import { toGuildUser } from "./members.ts";
import type { CharacterSearch } from "./mudae/browser-search.ts";
import { characterPageUrl } from "./mudae/roll.ts";
import type { FoundCharacter } from "./mudae/search.ts";

export const debugClaimCommand = new SlashCommandBuilder()
  .setName("debug-claim")
  .setDescription("Development only: claim a Mudae character as if you had claimed it in Mudae")
  .setContexts(InteractionContextType.Guild)
  .addStringOption((option) =>
    option
      .setName("character")
      .setDescription("Name of the character to search for on mudae.net")
      .setRequired(true)
      .setMaxLength(100),
  );

export type DebugClaimDependencies = {
  developmentMode: boolean;
  search: CharacterSearch;
  api: Pick<ApiService, "recordClaim">;
};

export function formatDebugClaimReply(character: FoundCharacter, claimer: string): string {
  const characterLink = `[${character.characterName}](<${characterPageUrl(character.characterId)}>)`;
  return `🛠️ Debug claim of ${characterLink} (${character.series}) by **${claimer}** was watched 🔍`;
}

export async function handleDebugClaim(
  interaction: ChatInputCommandInteraction,
  { developmentMode, search, api }: DebugClaimDependencies,
) {
  if (!developmentMode || !interaction.inCachedGuild()) {
    await interaction.reply({
      content: "This command is not available.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const name = interaction.options.getString("character", true);
  await interaction.deferReply();
  try {
    await claimCharacter(interaction, name, { search, api });
  } catch (error: unknown) {
    console.error("[debug-claim] failed", { guildId: interaction.guildId, name }, error);
    const reason =
      typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : "unknown error";
    await interaction.editReply(`Could not claim “${name}”: ${reason}`);
  }
}

async function claimCharacter(
  interaction: ChatInputCommandInteraction<"cached">,
  name: string,
  { search, api }: Omit<DebugClaimDependencies, "developmentMode">,
) {
  const character = await search.findCharacter(name);
  if (!character) {
    await interaction.editReply(`No Mudae character matches “${name}”.`);
    return;
  }
  const claimer = interaction.member;
  await api.recordClaim(interaction.guildId, {
    user: toGuildUser(claimer),
    character: {
      characterId: character.characterId,
      name: character.characterName,
      series: character.series,
    },
  });
  console.info("[debug-claim]", {
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    ...character,
    claimerId: claimer.id,
  });
  await interaction.editReply({
    content: formatDebugClaimReply(character, claimer.user.username),
    allowedMentions: { parse: [] },
  });
}
