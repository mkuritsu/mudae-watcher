// Mudae commands take several characters separated by `$` ("$divorce Rem (DN)$Emilia").
export const NAME_SEPARATOR = "$";

// A plain click replaces what was copied; a shift-click adds the name, or removes it if it was there.
export type CopyMode = "replace" | "toggle";

export function nextCopiedNames(
  copied: ReadonlyArray<string>,
  name: string,
  mode: CopyMode,
): Array<string> {
  if (mode === "replace") {
    return [name];
  }
  return copied.includes(name)
    ? copied.filter((copiedName) => copiedName !== name)
    : [...copied, name];
}

// On Discord, Mudae writes a unique name's series tag in parentheses: "Rem {DN}" is "Rem (DN)".
export function discordName(uniqueName: string): string {
  return uniqueName.replace(/\{([^{}]+)\}$/, "($1)");
}

export function joinNames(names: ReadonlyArray<string>): string {
  return names.map(discordName).join(NAME_SEPARATOR);
}
