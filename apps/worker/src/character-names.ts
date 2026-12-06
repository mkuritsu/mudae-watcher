const parenthesizedTagPattern = /^(.*\S)\s*\(([^()]+)\)$/;

export type Named = { characterId: string; uniqueName: string };

export type NameMatches<T> = { found: Array<T>; missing: Array<string> };

export function nameKey(name: string): string {
  return name.normalize("NFKC").trim().replaceAll(/\s+/g, " ").toLowerCase();
}

// Uniquely named, keeping the first spelling of each name.
export function uniqueNames(names: Iterable<string>): Array<string> {
  const byKey = new Map<string, string>();
  for (const name of names) {
    const trimmed = name.trim();
    const key = nameKey(trimmed);
    if (key && !byKey.has(key)) {
      byKey.set(key, trimmed);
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

export function matchNames<T extends Named>(
  names: ReadonlyArray<string>,
  characters: Iterable<T>,
): NameMatches<T> {
  const index = indexByName(characters);
  const found = new Map<string, T>();
  const missing: Array<string> = [];
  for (const name of names) {
    const [match, ...others] = charactersNamed(name, index);
    if (match && others.length === 0) {
      found.set(match.characterId, match);
    } else {
      missing.push(name);
    }
  }
  return { found: [...found.values()], missing };
}
