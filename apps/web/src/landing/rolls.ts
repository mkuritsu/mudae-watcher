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

// Covers from mudae.net, named after the character (see `slug`).
const COVERS = new Map(
  Object.entries(
    import.meta.glob<string>("../assets/characters/*.avif", { eager: true, import: "default" }),
  ).map(([path, url]) => [path.replaceAll(/^.*\/|\.avif$/g, ""), url]),
);

// One per card, so the wall never shows the same character twice. The colour, for the stripe on
// their card, comes from their cover through `scripts/cover-color.ts`.
const CHARACTERS: ReadonlyArray<readonly [name: string, series: string, color: string]> = [
  ["Frieren", "Sousou no Frieren", "#edc06c"],
  ["Megumin", "KonoSuba", "#ffb3b6"],
  ["Rem", "Re:Zero", "#e1b7f5"],
  ["Makima", "Chainsaw Man", "#ffb3b2"],
  ["Marin Kitagawa", "Sono Bisque Doll", "#f7b2df"],
  ["Yor Forger", "Spy x Family", "#81d5cd"],
  ["Mikasa Ackerman", "Shingeki no Kyojin", "#8fcff3"],
  ["Zero Two", "DARLING in the FRANXX", "#ffb4a6"],
  ["Nezuko Kamado", "Kimetsu no Yaiba", "#ffb2b7"],
  ["Kurisu Makise", "Steins;Gate", "#ffb778"],
  ["Violet Evergarden", "Violet Evergarden", "#feb876"],
  ["Satoru Gojou", "Jujutsu Kaisen", "#ffb2b8"],
  ["Levi", "Shingeki no Kyojin", "#ffb785"],
  ["Holo", "Ookami to Koushinryou", "#ffb4a4"],
  ["Yuki Nagato", "Suzumiya Haruhi", "#f1b3e6"],
  ["Power", "Chainsaw Man", "#ffb2b8"],
  ["Anya Forger", "Spy x Family", "#ffb3af"],
  ["Hinata Hyuuga", "Naruto", "#f3bd6e"],
  ["Asuna Yuuki", "Sword Art Online", "#f0bf6d"],
  ["Kaguya Shinomiya", "Kaguya-sama", "#ffb2b7"],
  ["Mai Sakurajima", "Seishun Buta Yarou", "#ffb598"],
  ["Fern", "Sousou no Frieren", "#f0b3e7"],
  ["Killua Zoldyck", "Hunter x Hunter", "#bdc2ff"],
  ["Hitori Gotou", "Bocchi the Rock!", "#ffb2bf"],
  ["Asuka Langley Soryu", "Evangelion", "#ffb3af"],
  ["Rei Ayanami", "Evangelion", "#c9beff"],
  ["Lelouch Lamperouge", "Code Geass", "#c4c0ff"],
  ["C.C.", "Code Geass", "#c0ce7e"],
  ["Edward Elric", "Fullmetal Alchemist", "#9bcbfb"],
  ["Light Yagami", "Death Note", "#ffb780"],
  ["L", "Death Note", "#f2be6e"],
  ["Spike Spiegel", "Cowboy Bebop", "#e3c46d"],
  ["Faye Valentine", "Cowboy Bebop", "#ffb4ab"],
  ["Rin Tohsaka", "Fate/stay night", "#ffb4a9"],
  ["Taiga Aisaka", "Toradora!", "#ffb598"],
  ["Hatsune Miku", "VOCALOID", "#82d3e1"],
  ["Chika Fujiwara", "Kaguya-sama", "#cdca75"],
  ["Mitsuri Kanroji", "Kimetsu no Yaiba", "#ffb1c0"],
  ["Shinobu Kochou", "Kimetsu no Yaiba", "#feb0d2"],
  ["Tanjirou Kamado", "Kimetsu no Yaiba", "#ffb3b0"],
  ["Emilia", "Re:Zero", "#dbb9f9"],
  ["Yukino Yukinoshita", "Oregairu", "#ffb3b4"],
  ["Chitoge Kirisaki", "Nisekoi", "#cdca75"],
  ["Raphtalia", "Tate no Yuusha", "#ffb3b0"],
  ["Shiro", "No Game No Life", "#ffb4a8"],
  ["Nami", "One Piece", "#ffb77c"],
  ["Nico Robin", "One Piece", "#cabeff"],
  ["Monkey D. Luffy", "One Piece", "#ffb4a8"],
  ["Roronoa Zoro", "One Piece", "#ffb4ab"],
  ["Erza Scarlet", "Fairy Tail", "#ffb4a4"],
  ["Kirito", "Sword Art Online", "#86d1ea"],
  ["Akame", "Akame ga Kill!", "#c0c1ff"],
  ["Ryuuko Matoi", "Kill la Kill", "#ffb4a6"],
  ["Nobara Kugisaki", "Jujutsu Kaisen", "#ffb3ad"],
  ["Megumi Fushiguro", "Jujutsu Kaisen", "#dfc56d"],
  ["Yuji Itadori", "Jujutsu Kaisen", "#ffb4a3"],
  ["Denji", "Chainsaw Man", "#ffb784"],
  ["Loid Forger", "Spy x Family", "#98d4a3"],
  ["Ai Hoshino", "Oshi no Ko", "#ffb0ca"],
  ["Kaori Miyazono", "Shigatsu wa Kimi no Uso", "#ffb785"],
  ["Mitsuha Miyamizu", "Kimi no Na wa.", "#9dcbfb"],
  ["Kanna Kamui", "Maid Dragon", "#ffb4a5"],
  ["Ochako Uraraka", "Boku no Hero Academia", "#ffb4a8"],
  ["Izuku Midoriya", "Boku no Hero Academia", "#81d3dd"],
  ["Shoto Todoroki", "Boku no Hero Academia", "#ffb4a5"],
  ["Eren Jaeger", "Shingeki no Kyojin", "#ffb693"],
  ["Ryou Yamada", "Bocchi the Rock!", "#abc7ff"],
  ["Nijika Ijichi", "Bocchi the Rock!", "#fcb974"],
  ["Marcille Donato", "Dungeon Meshi", "#f9bb71"],
  ["Himmel", "Sousou no Frieren", "#f4bd6e"],
  ["Chisato Nishikigi", "Lycoris Recoil", "#ffb4aa"],
  ["Miku Nakano", "5-toubun no Hanayome", "#ffb4a2"],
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

export function slug(name: string) {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z\d]+/g, "-")
    .replaceAll(/^-|-$/g, "");
}

function shuffled<T>(items: ReadonlyArray<T>, next: () => number) {
  return items
    .map((item) => ({ item, key: next() }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

function cast() {
  // Built once per page load, so the cards move between visits but every copy of the wall agrees.
  const order = shuffled(CHARACTERS, Math.random);
  return (id: number) => {
    const character = order[id];
    if (!character) {
      throw new Error(`The roll wall needs a character for card ${id}`);
    }
    const [name, series, color] = character;
    const image = COVERS.get(slug(name));
    if (!image) {
      throw new Error(`Missing the cover of ${name}`);
    }
    return { name, series, image, color };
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
