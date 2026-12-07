import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { formatKakera, kakeraAge } from "../collection/kakera.ts";
import { placeholderCover } from "../collection/placeholder-cover.ts";
import { useCardTilt } from "../collection/use-card-tilt.ts";
import { characterHue } from "../guilds.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";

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

const updatedDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

// Keeps the flat tip under the badge as the card tilts it, in the overlay's unscaled pixels.
function followBadge(badge: HTMLElement, overlay: HTMLElement, tip: HTMLElement) {
  let frame = 0;
  function place() {
    const anchor = badge.getBoundingClientRect();
    const box = overlay.getBoundingClientRect();
    const scale = overlay.offsetWidth > 0 ? box.width / overlay.offsetWidth : 1;
    tip.style.setProperty("--tip-top", `${(anchor.bottom - box.top) / scale}px`);
    tip.style.setProperty("--tip-right", `${(box.right - anchor.right) / scale}px`);
    frame = requestAnimationFrame(place);
  }
  place();
  return () => {
    cancelAnimationFrame(frame);
  };
}

export function CharacterCard({ character, wave, entranceRef }: CharacterCardProps) {
  const tilt = useCardTilt();
  const cardRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const stopFollowing = useRef<(() => void) | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const cover = character.imageUrl ?? placeholderCover(character);
  const { kakera, kakeraUpdatedAt } = character;

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !entranceRef.current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timing: KeyframeAnimationOptions = {
      duration: 560,
      delay: ENTRANCE_DELAY_MS + wave * WAVE_STEP_MS,
      easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      fill: "both",
    };
    card.animate(ENTRANCE, timing);
    overlayRef.current?.animate(ENTRANCE, timing);
  }, [entranceRef, wave]);

  useEffect(
    () => () => {
      stopFollowing.current?.();
    },
    [],
  );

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
        {kakera === null ? null : (
          // The age is worked out as the pointer arrives, so it is never stale.
          <span
            className="character-card__kakera"
            onPointerEnter={(event) => {
              setNow(Date.now());
              const overlay = overlayRef.current;
              const tip = tipRef.current;
              stopFollowing.current?.();
              stopFollowing.current =
                overlay && tip ? followBadge(event.currentTarget, overlay, tip) : null;
            }}
            onPointerLeave={() => {
              stopFollowing.current?.();
              stopFollowing.current = null;
            }}
          >
            <KakeraIcon />
            {formatKakera(kakera)}
            <span className="visually-hidden"> kakera</span>
          </span>
        )}
        <span className="character-card__info">
          <span className="character-card__name">{character.name}</span>
          <span className="character-card__series">{character.series}</span>
        </span>
      </div>
      {kakera === null || kakeraUpdatedAt === null ? null : (
        // Over the card but outside it, so the tip faces the screen while the card tilts.
        <div className="character-card-overlay" ref={overlayRef}>
          <span className="character-card__kakera-tip" ref={tipRef}>
            <span>{now === null ? "Updated" : `Updated ${kakeraAge(kakeraUpdatedAt, now)}`}</span>
            <time className="character-card__kakera-date" dateTime={kakeraUpdatedAt}>
              {updatedDate.format(Date.parse(kakeraUpdatedAt))}
            </time>
          </span>
        </div>
      )}
    </li>
  );
}
