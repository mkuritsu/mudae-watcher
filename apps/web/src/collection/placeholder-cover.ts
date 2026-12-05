import { COVERS, slug } from "../covers.ts";
import { stableHash } from "../guilds.ts";

const COVER_URLS = [...COVERS.values()];

// Stand-in art until character images are stored: the character's own cover when the landing page
// has one, otherwise one picked from the character ID, so it stays put while browsing.
export function placeholderCover(character: { id: string; name: string }): string | undefined {
  return (
    COVERS.get(slug(character.name)) ?? COVER_URLS[stableHash(character.id) % COVER_URLS.length]
  );
}
