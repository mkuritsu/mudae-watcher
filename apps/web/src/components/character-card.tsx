import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { useEffect, useRef, useState } from "react";

import type { CopyMode } from "../collection/copy-names.ts";
import { formatKakera, kakeraAge } from "../collection/kakera.ts";
import { placeholderCover } from "../collection/placeholder-cover.ts";
import { useCardTilt } from "../collection/use-card-tilt.ts";
import { characterHue } from "../guilds.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";

type CharacterCardProps = {
  character: CollectionCharacter;
  // Whether the character's unique name is among the names copied last.
  copied: boolean;
  onCopyName: (uniqueName: string, mode: CopyMode) => void;
  copyHintId: string;
};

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

// A short dip as the name is pressed, whichever way it was clicked.
function press(name: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  name.animate([{ scale: "1" }, { scale: "0.93", offset: 0.35 }, { scale: "1" }], {
    duration: 320,
    easing: "cubic-bezier(0.34, 1.4, 0.64, 1)",
  });
}

export function CharacterCard({ character, copied, onCopyName, copyHintId }: CharacterCardProps) {
  const tilt = useCardTilt();
  const overlayRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const stopFollowing = useRef<(() => void) | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const cover = character.imageUrl ?? placeholderCover(character);
  const { kakera, kakeraUpdatedAt } = character;

  useEffect(
    () => () => {
      stopFollowing.current?.();
    },
    [],
  );

  return (
    <li className="collection-slot" data-id={character.id} ref={tilt}>
      <div className={`character-card hue-${characterHue(character.id)}`}>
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
          <button
            className="character-card__name"
            type="button"
            data-copied={copied ? "" : undefined}
            aria-describedby={copyHintId}
            onClick={(event) => {
              press(event.currentTarget);
              onCopyName(character.uniqueName, event.shiftKey ? "toggle" : "replace");
            }}
          >
            <span className="character-card__name-text">{character.name}</span>
          </button>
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
