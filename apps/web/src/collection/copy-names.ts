// Mudae commands take several characters separated by `$` ("$divorce Rem {DN}$Emilia").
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

export function joinNames(names: ReadonlyArray<string>): string {
  return names.join(NAME_SEPARATOR);
}
