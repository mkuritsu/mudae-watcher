import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import type { RefObject } from "react";
import { useLayoutEffect, useRef } from "react";

import { placeholderCover } from "../collection/placeholder-cover.ts";
import { useCardTilt } from "../collection/use-card-tilt.ts";
import { characterHue } from "../guilds.ts";

type CharacterCardProps = {
  character: CollectionCharacter;
  wave: number;
  // True only while the collection first renders on a first visit: those cards enter in waves.
  // Cards shown later (a filter let them back in) just slide into place.
  entranceRef: RefObject<boolean>;
};

const ENTRANCE: Array<Keyframe> = [
  { opacity: 0, translate: "0 14px" },
  { opacity: 1, translate: "0 0" },
];
const ENTRANCE_DELAY_MS = 200;
const WAVE_STEP_MS = 60;

export function CharacterCard({ character, wave, entranceRef }: CharacterCardProps) {
  const tilt = useCardTilt();
  const cardRef = useRef<HTMLDivElement>(null);
  const cover = character.imageUrl ?? placeholderCover(character);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !entranceRef.current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    card.animate(ENTRANCE, {
      duration: 560,
      delay: ENTRANCE_DELAY_MS + wave * WAVE_STEP_MS,
      easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      fill: "both",
    });
  }, [entranceRef, wave]);

  return (
    <li className="collection-slot" data-id={character.id} ref={tilt}>
      <div className={`character-card hue-${characterHue(character.id)}`} ref={cardRef}>
        {cover ? (
          <img
            className="character-card__art"
            src={cover}
            alt=""
            loading="lazy"
            decoding="async"
            // mudae.net refuses images requested with another site's referrer.
            referrerPolicy="no-referrer"
            draggable={false}
          />
        ) : null}
        <span className="character-card__info">
          <span className="character-card__name">{character.name}</span>
          <span className="character-card__series">{character.series}</span>
        </span>
      </div>
    </li>
  );
}
