import { COVERS } from "../covers.ts";

export type Roll = {
  id: number;
  name: string;
  series: string;
  kakera: number;
  image: string;
  color: string;
  wave: number;
  owner: string | null;
};

export type RollColumn = { id: number; rolls: Array<Roll> };

const OWNERS: ReadonlyArray<string> = ["nelly", "aki", "ren", "momo", "sora", "kei"];

export const ROLL_COLUMNS = 12;
export const ROLL_ROWS = 6;
const WAVES = 8;

// A fixed seed keeps the wall identical between renders, including the magnified copy.
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffled<T>(items: ReadonlyArray<T>, next: () => number) {
  return items
    .map((item) => ({ item, key: next() }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

function cast() {
  // Built once per page load, so the cards move between visits but every copy of the wall agrees.
  const order = shuffled(COVERS, Math.random);
  return (id: number) => {
    const character = order[id];
    if (!character) {
      throw new Error(`The roll wall needs a character for card ${id}`);
    }
    return character;
  };
}

function createRolls(): Array<RollColumn> {
  const next = random(20_190_401);
  const characterAt = cast();
  const columns: Array<RollColumn> = [];
  for (let column = 0; column < ROLL_COLUMNS; column++) {
    const rolls: Array<Roll> = [];
    for (let row = 0; row < ROLL_ROWS; row++) {
      const id = column * ROLL_ROWS + row;
      const character = characterAt(id);
      // Rolls ripple outwards from the logo in the middle of the wall.
      const fromCenter = Math.hypot(
        column - (ROLL_COLUMNS - 1) / 2,
        (row - (ROLL_ROWS - 1) / 2) * 1.4,
      );
      rolls.push({
        id,
        name: character.name,
        series: character.series,
        image: character.image,
        color: character.color,
        kakera: 40 + Math.round(next() ** 2 * 1400),
        wave: Math.min(WAVES - 1, Math.floor(fromCenter * 0.95 + next() * 0.8)),
        owner: next() < 0.3 ? (OWNERS[Math.floor(next() * OWNERS.length)] ?? null) : null,
      });
    }
    columns.push({ id: column, rolls });
  }
  return columns;
}

export const ROLL_WALL = createRolls();
