import { PORTRAIT_LOOKS } from "./portraits.tsx";

export type Roll = {
  id: number;
  name: string;
  series: string;
  kakera: number;
  hue: number;
  look: number;
  wave: number;
  owner: string | null;
};

export type RollColumn = { id: number; rolls: Array<Roll> };

const CHARACTERS: ReadonlyArray<readonly [name: string, series: string]> = [
  ["Frieren", "Sousou no Frieren"],
  ["Megumin", "KonoSuba"],
  ["Rem", "Re:Zero"],
  ["Makima", "Chainsaw Man"],
  ["Marin Kitagawa", "Sono Bisque Doll"],
  ["Yor Forger", "Spy x Family"],
  ["Mikasa Ackerman", "Shingeki no Kyojin"],
  ["Zero Two", "DARLING in the FRANXX"],
  ["Nezuko Kamado", "Kimetsu no Yaiba"],
  ["Kurisu Makise", "Steins;Gate"],
  ["Violet Evergarden", "Violet Evergarden"],
  ["Satoru Gojou", "Jujutsu Kaisen"],
  ["Levi", "Shingeki no Kyojin"],
  ["Holo", "Ookami to Koushinryou"],
  ["Yuki Nagato", "Suzumiya Haruhi"],
  ["Power", "Chainsaw Man"],
  ["Anya Forger", "Spy x Family"],
  ["Hinata Hyuuga", "Naruto"],
  ["Asuna Yuuki", "Sword Art Online"],
  ["Kaguya Shinomiya", "Kaguya-sama"],
  ["Mai Sakurajima", "Seishun Buta Yarou"],
  ["Fern", "Sousou no Frieren"],
  ["Killua Zoldyck", "Hunter x Hunter"],
  ["Hitori Gotou", "Bocchi the Rock!"],
];

const OWNERS: ReadonlyArray<string> = ["nelly", "aki", "ren", "momo", "sora", "kei"];

export const ROLL_COLUMNS = 12;
export const ROLL_ROWS = 6;
export const PORTRAIT_HUES = 8;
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

function createRolls(): Array<RollColumn> {
  const next = random(20_190_401);
  const columns: Array<RollColumn> = [];
  for (let column = 0; column < ROLL_COLUMNS; column++) {
    const rolls: Array<Roll> = [];
    for (let row = 0; row < ROLL_ROWS; row++) {
      const id = column * ROLL_ROWS + row;
      const character = CHARACTERS[(id * 7 + column) % CHARACTERS.length] ?? ["Mudae", "Mudae"];
      // Rolls ripple outwards from the logo in the middle of the wall.
      const fromCenter = Math.hypot(
        column - (ROLL_COLUMNS - 1) / 2,
        (row - (ROLL_ROWS - 1) / 2) * 1.4,
      );
      rolls.push({
        id,
        name: character[0],
        series: character[1],
        kakera: 40 + Math.round(next() ** 2 * 1400),
        hue: Math.floor(next() * PORTRAIT_HUES),
        look: Math.floor(next() * PORTRAIT_LOOKS),
        wave: Math.min(WAVES - 1, Math.floor(fromCenter * 0.95 + next() * 0.8)),
        owner: next() < 0.3 ? (OWNERS[Math.floor(next() * OWNERS.length)] ?? null) : null,
      });
    }
    columns.push({ id: column, rolls });
  }
  return columns;
}

export const ROLL_WALL = createRolls();
