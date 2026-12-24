export type OwnedCharacterRef = { characterId: string; ownerId: string };

export type OwnershipPlan<T extends OwnedCharacterRef> = {
  moves: Array<{ character: T; ownerId: string }>;
  removals: Array<T>;
  unknown: Array<string>;
};

export type FindByName<T> = (name: string) => ReadonlyArray<T>;

// How many characters Mudae shows on each page of a `$mm`.
export const HAREM_PAGE_SIZE = 15;

type Resolved<T> = { found: Array<T>; unknown: Array<string> };

// Mudae names characters only by name, so a name shared by several candidates is left alone.
function resolve<T extends OwnedCharacterRef>(
  names: ReadonlyArray<string>,
  candidates: (name: string) => ReadonlyArray<T>,
): Resolved<T> {
  const found = new Map<string, T>();
  const unknown: Array<string> = [];
  for (const name of names) {
    const matches = candidates(name);
    const [match] = matches;
    if (match && matches.length === 1) {
      found.set(match.characterId, match);
    } else {
      unknown.push(name);
    }
  }
  return { found: [...found.values()], unknown };
}

export function soleOwner(characters: ReadonlyArray<OwnedCharacterRef>): string | undefined {
  const owners = new Set(characters.map((character) => character.ownerId));
  const [owner] = owners;
  return owners.size === 1 ? owner : undefined;
}

export function planDivorce<T extends OwnedCharacterRef>(
  userId: string,
  name: string,
  findByName: FindByName<T>,
): OwnershipPlan<T> {
  const { found, unknown } = resolve([name], (candidate) =>
    findByName(candidate).filter((character) => character.ownerId === userId),
  );
  return { moves: [], removals: found, unknown };
}

export function planGift<T extends OwnedCharacterRef>(
  recipientId: string,
  names: ReadonlyArray<string>,
  findByName: FindByName<T>,
): OwnershipPlan<T> {
  const { found, unknown } = resolve(names, (name) =>
    findByName(name).filter((character) => character.ownerId !== recipientId),
  );
  return {
    moves: found.map((character) => ({ character, ownerId: recipientId })),
    removals: [],
    unknown,
  };
}

// `harem`: the giver's characters in claim order, which is the order `$mm` pages them in.
export function planPageGift<T extends OwnedCharacterRef>(
  recipientId: string,
  pages: ReadonlyArray<number>,
  harem: ReadonlyArray<T>,
): OwnershipPlan<T> {
  const plan: OwnershipPlan<T> = { moves: [], removals: [], unknown: [] };
  for (const page of new Set(pages)) {
    const characters = harem.slice((page - 1) * HAREM_PAGE_SIZE, page * HAREM_PAGE_SIZE);
    plan.moves.push(...characters.map((character) => ({ character, ownerId: recipientId })));
    if (characters.length === 0) {
      plan.unknown.push(`page ${page}`);
    }
  }
  return plan;
}

// Each side's characters go to the owner of the other side's. When that owner is unknown (the side
// gave only kakera, or characters the guild never saw claimed), they just leave their owner.
export function planTrade<T extends OwnedCharacterRef>(
  sides: readonly [ReadonlyArray<string>, ReadonlyArray<string>],
  findByName: FindByName<T>,
): OwnershipPlan<T> {
  const left = resolve(sides[0], findByName);
  const right = resolve(sides[1], findByName);
  const plan: OwnershipPlan<T> = {
    moves: [],
    removals: [],
    unknown: [...left.unknown, ...right.unknown],
  };
  for (const [given, receiver] of [
    [left.found, soleOwner(right.found)],
    [right.found, soleOwner(left.found)],
  ] as const) {
    for (const character of given) {
      if (receiver === undefined) {
        plan.removals.push(character);
      } else if (receiver !== character.ownerId) {
        plan.moves.push({ character, ownerId: receiver });
      }
    }
  }
  return plan;
}
