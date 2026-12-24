import type { APIEmbed } from "discord.js";

import type { CharacterClaim, CharacterRoll } from "./mudae/roll.ts";
import { parseCharacterClaim, parseCharacterRoll } from "./mudae/roll.ts";

export const MAX_OPEN_ROLLS = 1000;

// A roll is claimed when Mudae edits an unclaimed roll to say who it belongs to. A roll of a
// character someone already has carries that footer from the start, and later edits (its kakera
// button) must not count as a claim.
export class RollTracker {
  readonly #open = new Set<string>();

  noteRoll(messageId: string, embeds: ReadonlyArray<APIEmbed>): CharacterRoll | null {
    const roll = parseCharacterRoll(embeds);
    if (roll?.claimedBy !== null) {
      return roll;
    }
    this.#open.add(messageId);
    if (this.#open.size > MAX_OPEN_ROLLS) {
      const [oldest] = this.#open;
      if (oldest) {
        this.#open.delete(oldest);
      }
    }
    return roll;
  }

  claim(messageId: string, embeds: ReadonlyArray<APIEmbed>): CharacterClaim | null {
    if (!this.#open.has(messageId)) {
      return null;
    }
    const claim = parseCharacterClaim(embeds);
    if (claim) {
      this.#open.delete(messageId);
    }
    return claim;
  }
}
