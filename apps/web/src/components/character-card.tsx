import type { CatalogCharacter, CollectionCharacter } from "@mudae-watcher/api-contract";
import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";

import type { CopyMode } from "../collection/copy-names.ts";
import { formatKakera, kakeraAge } from "../collection/kakera.ts";
import { placeholderCover } from "../collection/placeholder-cover.ts";
import { useCardTilt } from "../collection/use-card-tilt.ts";
import { useHold } from "../collection/use-hold.ts";
import { characterHue } from "../guilds.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";

type CharacterCardProps = {
  character: Omit<CollectionCharacter, "claimedAt" | "gender">;
  owner?: CatalogCharacter["owner"];
  // Whether the character's unique name is among the names copied last.
  copied: boolean;
  onCopyName: (uniqueName: string, mode: CopyMode) => void;
  copyHintId: string;
};

const updatedDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

const SCREEN_MARGIN = 8;
const HOLD_BUZZ_MS = 12;

// Keeps a flat tip under its badge as the card tilts it, in the overlay's unscaled pixels.
function followBadge(badge: HTMLElement, overlay: HTMLElement, tip: HTMLElement) {
  let frame = 0;
  function place() {
    const anchor = badge.getBoundingClientRect();
    const box = overlay.getBoundingClientRect();
    const scale = overlay.offsetWidth > 0 ? box.width / overlay.offsetWidth : 1;
    tip.style.setProperty("--tip-top", `${(anchor.bottom - box.top) / scale}px`);
    const widest = document.documentElement.clientWidth - SCREEN_MARGIN - tip.offsetWidth * scale;
    const left = Math.min(anchor.left, widest);
    tip.style.setProperty("--tip-left", `${(left - box.left) / scale}px`);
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

export function CharacterCard({
  character,
  owner,
  copied,
  onCopyName,
  copyHintId,
}: CharacterCardProps) {
  const tilt = useCardTilt();
  const { held, handlers } = useHold({
    onStart: (name) => {
      press(name);
      if ("vibrate" in navigator) {
        navigator.vibrate(HOLD_BUZZ_MS);
      }
    },
    onRelease: () => {
      onCopyName(character.uniqueName, "toggle");
    },
  });
  const overlayRef = useRef<HTMLDivElement>(null);
  const kakeraTipRef = useRef<HTMLSpanElement>(null);
  const ownerTipRef = useRef<HTMLSpanElement>(null);
  const stopFollowing = useRef<(() => void) | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const cover = character.imageUrl ?? placeholderCover(character);
  const { kakera, kakeraUpdatedAt } = character;
  const unclaimed = owner === null;
  const hasKakeraTip = kakera !== null && kakeraUpdatedAt !== null;

  useEffect(
    () => () => {
      stopFollowing.current?.();
    },
    [],
  );

  function follow(badge: HTMLElement, tipRef: RefObject<HTMLElement | null>) {
    const overlay = overlayRef.current;
    const tip = tipRef.current;
    stopFollowing.current?.();
    stopFollowing.current = overlay && tip ? followBadge(badge, overlay, tip) : null;
  }

  function unfollow() {
    stopFollowing.current?.();
    stopFollowing.current = null;
  }

  return (
    <li className="collection-slot" data-id={character.id} ref={tilt}>
      <div
        className={`character-card ${unclaimed ? "character-card--unclaimed" : `hue-${characterHue(character.id)}`}`}
      >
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
        {owner ? (
          <span
            className="character-card__owner"
            onPointerEnter={(event) => {
              follow(event.currentTarget, ownerTipRef);
            }}
            onPointerLeave={unfollow}
          >
            <OwnerAvatar key={owner.avatarUrl} owner={owner} />
            <span className="visually-hidden">Owned by {owner.displayName}</span>
          </span>
        ) : null}
        {kakera === null ? null : (
          // The age is worked out as the pointer arrives, so it is never stale.
          <span
            className="character-card__kakera"
            onPointerEnter={(event) => {
              setNow(Date.now());
              follow(event.currentTarget, kakeraTipRef);
            }}
            onPointerLeave={unfollow}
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
            data-copied={copied !== held ? "" : undefined}
            aria-describedby={copyHintId}
            {...handlers}
            onClick={(event) => {
              press(event.currentTarget);
              onCopyName(character.uniqueName, event.shiftKey ? "toggle" : "replace");
            }}
          >
            <span className="character-card__name-text">{character.name}</span>
          </button>
          <span className="character-card__series">{character.series}</span>
          {unclaimed ? <span className="visually-hidden">Unclaimed</span> : null}
        </span>
      </div>
      {hasKakeraTip || owner ? (
        // Over the card but outside it, so the tips face the screen while the card tilts.
        <div className="character-card-overlay" ref={overlayRef}>
          {owner ? (
            <span className="character-card__owner-tip" ref={ownerTipRef} aria-hidden="true">
              {owner.displayName}
            </span>
          ) : null}
          {hasKakeraTip ? (
            <span className="character-card__kakera-tip" ref={kakeraTipRef}>
              <span>{now === null ? "Updated" : `Updated ${kakeraAge(kakeraUpdatedAt, now)}`}</span>
              <time className="character-card__kakera-date" dateTime={kakeraUpdatedAt}>
                {updatedDate.format(Date.parse(kakeraUpdatedAt))}
              </time>
            </span>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function OwnerAvatar({ owner }: { owner: NonNullable<CatalogCharacter["owner"]> }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <span aria-hidden="true">{Array.from(owner.displayName)[0]}</span>;
  }
  return (
    <img
      src={owner.avatarUrl}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => {
        setFailed(true);
      }}
    />
  );
}
