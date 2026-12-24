// A plain click replaces what was copied; a shift-click or a touch hold adds the name, or
// removes it if it was there.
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
