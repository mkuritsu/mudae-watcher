import type { APIEmbed } from "discord.js";

export const MUDAE_WEBSITE = "https://mudae.net";

const characterImagePattern = /^https:\/\/mudae\.net\/uploads\/(\d+)\//;

const kakeraPattern = /\*\*([\d,]+)\*\*\s*<a?:kakera\w*:\d+>/;

const claimedFooterPrefix = "Belongs to ";

const infoEmbedMarkers = ["Claim Rank:", "Like Rank:"];

export type CharacterRoll = {
  characterId: string;
  characterName: string;
  series: string;
  kakeraValue: number;
  claimedBy: string | null;
};

export type CharacterClaim = CharacterRoll & { claimedBy: string };

export function characterPageUrl(characterId: string): string {
  return `${MUDAE_WEBSITE}/character/${characterId}`;
}

export function parseCharacterId(imageUrl: string): string | null {
  return characterImagePattern.exec(imageUrl)?.[1] ?? null;
}

export function parseKakera(description: string): number | null {
  const digits = kakeraPattern.exec(description)?.[1]?.replaceAll(",", "");
  return digits ? Number(digits) : null;
}

// The series is everything above the kakera line; a long one can wrap onto several lines.
export function parseSeries(description: string): string | null {
  const lines = description.split("\n");
  const kakeraLine = lines.findIndex((line) => kakeraPattern.test(line));
  const series = lines
    .slice(0, Math.max(kakeraLine, 0))
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
  return series || null;
}

function parseClaimedBy(footerText: string | undefined): string | null {
  if (!footerText?.startsWith(claimedFooterPrefix)) {
    return null;
  }
  const owner = footerText.slice(claimedFooterPrefix.length).split("~~")[0]?.trim();
  return owner ?? null;
}

export function parseCharacterRoll(embeds: ReadonlyArray<APIEmbed>): CharacterRoll | null {
  if (embeds.length !== 1) {
    return null;
  }
  const [embed] = embeds;
  const characterName = embed?.author?.name;
  const imageUrl = embed?.image?.url;
  const description = embed?.description;
  if (!characterName || !imageUrl || !description) {
    return null;
  }
  if (infoEmbedMarkers.some((marker) => description.includes(marker))) {
    return null;
  }
  const characterId = parseCharacterId(imageUrl);
  const kakeraValue = parseKakera(description);
  const series = parseSeries(description);
  if (!characterId || kakeraValue === null || !series) {
    return null;
  }
  return {
    characterId,
    characterName,
    series,
    kakeraValue,
    claimedBy: parseClaimedBy(embed.footer?.text),
  };
}

export function parseCharacterClaim(embeds: ReadonlyArray<APIEmbed>): CharacterClaim | null {
  const roll = parseCharacterRoll(embeds);
  if (!roll?.claimedBy) {
    return null;
  }
  return { ...roll, claimedBy: roll.claimedBy };
}
