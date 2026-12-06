// One name per line; blank lines and repeats (ignoring case) are dropped.
export function characterLines(text: string): Array<string> {
  const names = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim().replaceAll(/\s+/g, " ");
    const key = name.toLowerCase();
    if (name && !names.has(key)) {
      names.set(key, name);
    }
  }
  return [...names.values()];
}
