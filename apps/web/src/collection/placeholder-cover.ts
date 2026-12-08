import { COVERS, slug } from "../covers.ts";
import { stableHash } from "../guilds.ts";

const COVER_BY_NAME: ReadonlyMap<string, string> = new Map(
  COVERS.map((cover) => [slug(cover.name), cover.image]),
);

// Stand-in art while a character's image is not stored yet: its own cover when the landing page
// has one, otherwise one picked from the character ID, so it stays put while browsing.
export function placeholderCover(character: { id: string; name: string }): string | undefined {
  return (
    COVER_BY_NAME.get(slug(character.name)) ??
    COVERS[stableHash(character.id) % COVERS.length]?.image
  );
}
