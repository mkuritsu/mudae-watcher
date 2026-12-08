const parenthesizedTagPattern = /^(.*\S)\s*\(([^()]+)\)$/;

export type Named = { characterId: string; uniqueName: string };

// `entry`: what named the character, such as a `$mmkm` line.
export type NameMatch<E, T> = { entry: E; character: T };

export type NameMatches<E, T> = { found: Array<NameMatch<E, T>>; missing: Array<string> };

export function nameKey(name: string): string {
  return name.normalize("NFKC").trim().replaceAll(/\s+/g, " ").toLowerCase();
}

// Uniquely named, keeping the first of each name, its name trimmed.
export function uniqueByName<E extends { name: string }>(entries: Iterable<E>): Array<E> {
  const byKey = new Map<string, E>();
  for (const entry of entries) {
    const name = entry.name.trim();
    const key = nameKey(name);
    if (key && !byKey.has(key)) {
      byKey.set(key, { ...entry, name });
    }
  }
  return [...byKey.values()];
}

// Names are matched against Mudae's unique name, which puts a series tag in braces
// ("Kokoro {OP}") that `$mm` writes in parentheses ("Kokoro (OP)"). The braced name is tried
// first, then the name as written.
export function nameQueries(name: string): Array<string> {
  const trimmed = name.trim().replaceAll(/\s+/g, " ");
  const tagged = parenthesizedTagPattern.exec(trimmed);
  return tagged ? [`${tagged[1]} {${tagged[2]}}`, trimmed] : [trimmed];
}

export function allNameQueries(names: Iterable<string>): Array<string> {
  return [...new Set([...names].flatMap(nameQueries))];
}

export type NameIndex<T> = ReadonlyMap<string, ReadonlyArray<T>>;

export function indexByName<T extends Named>(characters: Iterable<T>): NameIndex<T> {
  const index = new Map<string, Array<T>>();
  for (const character of characters) {
    const key = nameKey(character.uniqueName);
    const list = index.get(key);
    if (list) {
      list.push(character);
    } else {
      index.set(key, [character]);
    }
  }
  return index;
}

export function charactersNamed<T extends Named>(name: string, index: NameIndex<T>): Array<T> {
  for (const query of nameQueries(name)) {
    const matches = index.get(nameKey(query));
    if (matches && matches.length > 0) {
      return [...new Map(matches.map((match) => [match.characterId, match])).values()];
    }
  }
  return [];
}

// A character named by several entries is found once, with the last of them.
export function matchNames<E extends { name: string }, T extends Named>(
  entries: ReadonlyArray<E>,
  characters: Iterable<T>,
): NameMatches<E, T> {
  const index = indexByName(characters);
  const found = new Map<string, NameMatch<E, T>>();
  const missing: Array<string> = [];
  for (const entry of entries) {
    const [match, ...others] = charactersNamed(entry.name, index);
    if (match && others.length === 0) {
      found.set(match.characterId, { entry, character: match });
    } else {
      missing.push(entry.name);
    }
  }
  return { found: [...found.values()], missing };
}
