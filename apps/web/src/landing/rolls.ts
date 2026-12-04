import anyaForger from "../assets/characters/anya-forger.avif";
import asunaYuuki from "../assets/characters/asuna-yuuki.avif";
import fern from "../assets/characters/fern.avif";
import frieren from "../assets/characters/frieren.avif";
import hinataHyuuga from "../assets/characters/hinata-hyuuga.avif";
import hitoriGotou from "../assets/characters/hitori-gotou.avif";
import holo from "../assets/characters/holo.avif";
import kaguyaShinomiya from "../assets/characters/kaguya-shinomiya.avif";
import killuaZoldyck from "../assets/characters/killua-zoldyck.avif";
import kurisuMakise from "../assets/characters/kurisu-makise.avif";
import levi from "../assets/characters/levi.avif";
import maiSakurajima from "../assets/characters/mai-sakurajima.avif";
import makima from "../assets/characters/makima.avif";
import marinKitagawa from "../assets/characters/marin-kitagawa.avif";
import megumin from "../assets/characters/megumin.avif";
import mikasaAckerman from "../assets/characters/mikasa-ackerman.avif";
import nezukoKamado from "../assets/characters/nezuko-kamado.avif";
import power from "../assets/characters/power.avif";
import rem from "../assets/characters/rem.avif";
import satoruGojou from "../assets/characters/satoru-gojou.avif";
import violetEvergarden from "../assets/characters/violet-evergarden.avif";
import yorForger from "../assets/characters/yor-forger.avif";
import yukiNagato from "../assets/characters/yuki-nagato.avif";
import zeroTwo from "../assets/characters/zero-two.avif";

export type Roll = {
  id: number;
  name: string;
  series: string;
  kakera: number;
  image: string;
  wave: number;
  owner: string | null;
};

export type RollColumn = { id: number; rolls: Array<Roll> };

type Character = { name: string; series: string; image: string };

// Covers from mudae.net.
const CHARACTERS: ReadonlyArray<Character> = [
  { name: "Frieren", series: "Sousou no Frieren", image: frieren },
  { name: "Megumin", series: "KonoSuba", image: megumin },
  { name: "Rem", series: "Re:Zero", image: rem },
  { name: "Makima", series: "Chainsaw Man", image: makima },
  { name: "Marin Kitagawa", series: "Sono Bisque Doll", image: marinKitagawa },
  { name: "Yor Forger", series: "Spy x Family", image: yorForger },
  { name: "Mikasa Ackerman", series: "Shingeki no Kyojin", image: mikasaAckerman },
  { name: "Zero Two", series: "DARLING in the FRANXX", image: zeroTwo },
  { name: "Nezuko Kamado", series: "Kimetsu no Yaiba", image: nezukoKamado },
  { name: "Kurisu Makise", series: "Steins;Gate", image: kurisuMakise },
  { name: "Violet Evergarden", series: "Violet Evergarden", image: violetEvergarden },
  { name: "Satoru Gojou", series: "Jujutsu Kaisen", image: satoruGojou },
  { name: "Levi", series: "Shingeki no Kyojin", image: levi },
  { name: "Holo", series: "Ookami to Koushinryou", image: holo },
  { name: "Yuki Nagato", series: "Suzumiya Haruhi", image: yukiNagato },
  { name: "Power", series: "Chainsaw Man", image: power },
  { name: "Anya Forger", series: "Spy x Family", image: anyaForger },
  { name: "Hinata Hyuuga", series: "Naruto", image: hinataHyuuga },
  { name: "Asuna Yuuki", series: "Sword Art Online", image: asunaYuuki },
  { name: "Kaguya Shinomiya", series: "Kaguya-sama", image: kaguyaShinomiya },
  { name: "Mai Sakurajima", series: "Seishun Buta Yarou", image: maiSakurajima },
  { name: "Fern", series: "Sousou no Frieren", image: fern },
  { name: "Killua Zoldyck", series: "Hunter x Hunter", image: killuaZoldyck },
  { name: "Hitori Gotou", series: "Bocchi the Rock!", image: hitoriGotou },
];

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

function characterAt(index: number) {
  const character = CHARACTERS[index % CHARACTERS.length];
  if (!character) {
    throw new Error("The roll wall needs at least one character");
  }
  return character;
}

function createRolls(): Array<RollColumn> {
  const next = random(20_190_401);
  const columns: Array<RollColumn> = [];
  for (let column = 0; column < ROLL_COLUMNS; column++) {
    const rolls: Array<Roll> = [];
    for (let row = 0; row < ROLL_ROWS; row++) {
      const id = column * ROLL_ROWS + row;
      const character = characterAt(id * 7 + column);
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
