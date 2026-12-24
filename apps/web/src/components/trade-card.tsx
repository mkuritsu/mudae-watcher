import { formatKakera } from "../collection/kakera.ts";
import { placeholderCover } from "../collection/placeholder-cover.ts";
import { useCardTilt } from "../collection/use-card-tilt.ts";
import { characterHue } from "../guilds.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";
import type { OfferedCharacter } from "../trading/offers.ts";

type TradeCardProps = {
  character: OfferedCharacter;
  offered?: boolean;
  disabled?: boolean;
  action?: string;
  onPick?: (() => void) | undefined;
};

export function TradeCard({
  character,
  offered = false,
  disabled = false,
  action = "",
  onPick,
}: TradeCardProps) {
  const tilt = useCardTilt();
  const cover = character.imageUrl ?? placeholderCover(character);
  const className = `character-card trade-card hue-${characterHue(character.id)}`;
  const face = (
    <>
      {cover ? (
        <img
          className="character-card__art"
          src={cover}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      ) : null}
      {character.kakera === null ? null : (
        <span className="character-card__kakera">
          <KakeraIcon />
          {formatKakera(character.kakera)}
          <span className="visually-hidden"> kakera</span>
        </span>
      )}
      <span className="character-card__info">
        <span className="character-card__name-text trade-card__name">{character.name}</span>
        <span className="character-card__series">{character.series}</span>
      </span>
    </>
  );

  return (
    <li
      className="collection-slot trade-slot"
      data-id={character.id}
      data-offered={offered ? "" : undefined}
      title={`${character.name} · ${character.series}`}
      ref={tilt}
    >
      {onPick ? (
        <button
          className={className}
          type="button"
          aria-label={action}
          aria-pressed={offered}
          disabled={disabled}
          onClick={onPick}
        >
          {face}
        </button>
      ) : (
        <div className={className}>{face}</div>
      )}
    </li>
  );
}
