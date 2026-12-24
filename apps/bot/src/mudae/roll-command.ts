const rollCommandPattern = /^\$(?:[wmh][ag]?|(?:waifu|marry|husbando)[ag]?|mk)$/i;

const rollLimitPattern = /^(?<username>[\w.]+), the roulette is limited to/i;

export function isRollCommand(content: string): boolean {
  return rollCommandPattern.test(content.trim());
}

export function parseRollLimit(content: string): string | null {
  return rollLimitPattern.exec(content.replaceAll("**", "").trim())?.groups?.["username"] ?? null;
}
