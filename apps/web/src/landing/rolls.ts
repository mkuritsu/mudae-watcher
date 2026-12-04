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

// Covers from mudae.net, named after the character (see `slug`).
const COVERS = new Map(
  Object.entries(
    import.meta.glob<string>("../assets/characters/*.avif", { eager: true, import: "default" }),
  ).map(([path, url]) => [path.replaceAll(/^.*\/|\.avif$/g, ""), url]),
);

// One per card, so the wall never shows the same character twice.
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
  ["Asuka Langley Soryu", "Evangelion"],
  ["Rei Ayanami", "Evangelion"],
  ["Lelouch Lamperouge", "Code Geass"],
  ["C.C.", "Code Geass"],
  ["Edward Elric", "Fullmetal Alchemist"],
  ["Light Yagami", "Death Note"],
  ["L", "Death Note"],
  ["Spike Spiegel", "Cowboy Bebop"],
  ["Faye Valentine", "Cowboy Bebop"],
  ["Rin Tohsaka", "Fate/stay night"],
  ["Taiga Aisaka", "Toradora!"],
  ["Hatsune Miku", "VOCALOID"],
  ["Chika Fujiwara", "Kaguya-sama"],
  ["Mitsuri Kanroji", "Kimetsu no Yaiba"],
  ["Shinobu Kochou", "Kimetsu no Yaiba"],
  ["Tanjirou Kamado", "Kimetsu no Yaiba"],
  ["Emilia", "Re:Zero"],
  ["Yukino Yukinoshita", "Oregairu"],
  ["Chitoge Kirisaki", "Nisekoi"],
  ["Raphtalia", "Tate no Yuusha"],
  ["Shiro", "No Game No Life"],
  ["Nami", "One Piece"],
  ["Nico Robin", "One Piece"],
  ["Monkey D. Luffy", "One Piece"],
  ["Roronoa Zoro", "One Piece"],
  ["Erza Scarlet", "Fairy Tail"],
  ["Kirito", "Sword Art Online"],
  ["Akame", "Akame ga Kill!"],
  ["Ryuuko Matoi", "Kill la Kill"],
  ["Nobara Kugisaki", "Jujutsu Kaisen"],
  ["Megumi Fushiguro", "Jujutsu Kaisen"],
  ["Yuji Itadori", "Jujutsu Kaisen"],
  ["Denji", "Chainsaw Man"],
  ["Loid Forger", "Spy x Family"],
  ["Ai Hoshino", "Oshi no Ko"],
  ["Kaori Miyazono", "Shigatsu wa Kimi no Uso"],
  ["Mitsuha Miyamizu", "Kimi no Na wa."],
  ["Kanna Kamui", "Maid Dragon"],
  ["Ochako Uraraka", "Boku no Hero Academia"],
  ["Izuku Midoriya", "Boku no Hero Academia"],
  ["Shoto Todoroki", "Boku no Hero Academia"],
  ["Eren Jaeger", "Shingeki no Kyojin"],
  ["Ryou Yamada", "Bocchi the Rock!"],
  ["Nijika Ijichi", "Bocchi the Rock!"],
  ["Marcille Donato", "Dungeon Meshi"],
  ["Himmel", "Sousou no Frieren"],
  ["Chisato Nishikigi", "Lycoris Recoil"],
  ["Miku Nakano", "5-toubun no Hanayome"],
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
    const [name, series] = character;
    const image = COVERS.get(slug(name));
    if (!image) {
      throw new Error(`Missing the cover of ${name}`);
    }
    return { name, series, image };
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
