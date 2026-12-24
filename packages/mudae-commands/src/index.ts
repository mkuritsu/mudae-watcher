// Mudae commands take several characters separated by `$` ("$divorce Rem (DN)$Emilia").
export const NAME_SEPARATOR = "$";

// On Discord, Mudae writes a unique name's series tag in parentheses: "Rem {DN}" is "Rem (DN)".
export function discordName(uniqueName: string): string {
  return uniqueName.replace(/\{([^{}]+)\}$/, "($1)");
}

export function joinNames(uniqueNames: ReadonlyArray<string>): string {
  return uniqueNames.map(discordName).join(NAME_SEPARATOR);
}

export type TradeCommands = { proposer: string; partner: string };

export function tradeCommands(
  partnerId: string,
  proposerNames: ReadonlyArray<string>,
  partnerNames: ReadonlyArray<string>,
): TradeCommands {
  return {
    proposer: `$trade <@${partnerId}> ${joinNames(proposerNames)}`,
    partner: joinNames(partnerNames),
  };
}
