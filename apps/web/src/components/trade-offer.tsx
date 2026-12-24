import type { TradePerson } from "@mudae-watcher/api-contract";
import { useId, useRef } from "react";

import { formatKakera, totalKakera } from "../collection/kakera.ts";
import { useFlip } from "../collection/use-flip.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";
import { plural } from "../sync/progress.ts";
import type { OfferedCharacter } from "../trading/offers.ts";
import { emptySlots, isFull } from "../trading/offers.ts";
import { TradeCard } from "./trade-card.tsx";

export type OfferBrowse = {
  label: string;
  adds: boolean;
  onOpen: () => void;
};

type TradeOfferProps = {
  title: string;
  person: Pick<TradePerson, "displayName" | "avatarUrl">;
  characters: ReadonlyArray<OfferedCharacter>;
  online?: boolean | undefined;
  accepted?: boolean;
  onRemove?: ((character: OfferedCharacter) => void) | undefined;
  browse?: OfferBrowse | undefined;
};

export function TradeOffer({
  title,
  person,
  characters,
  online,
  accepted = false,
  onRemove,
  browse,
}: TradeOfferProps) {
  const titleId = useId();
  const gridRef = useRef<HTMLUListElement>(null);
  useFlip(gridRef, characters);
  const opener = browse?.adds && isFull(characters) ? undefined : browse;

  return (
    <section
      className="trade-offer"
      data-accepted={accepted ? "" : undefined}
      aria-labelledby={titleId}
    >
      <header className="trade-offer__header">
        <span
          className="trade-offer__avatar"
          data-online={online === undefined ? undefined : String(online)}
        >
          <img src={person.avatarUrl} alt="" draggable={false} />
        </span>
        <div className="trade-offer__who">
          <h2 className="trade-offer__title" id={titleId}>
            {title}
          </h2>
          <p className="trade-offer__count">
            {plural(characters.length, "character")}
            {onRemove && isFull(characters) ? " · full" : ""}
            {online === undefined ? null : (
              <span role="status">
                {" · "}
                {online ? "Online" : "Offline"}
              </span>
            )}
          </p>
        </div>
        {accepted ? <span className="trade-offer__accepted">Accepted</span> : null}
        <p className="trade-offer__kakera">
          <KakeraIcon />
          {formatKakera(totalKakera(characters))}
          <span className="visually-hidden"> kakera</span>
        </p>
      </header>
      <ul className="trade-offer__slots" ref={gridRef}>
        {characters.map((character) => (
          <TradeCard
            key={character.id}
            character={character}
            action={`Remove ${character.name}`}
            onPick={
              onRemove &&
              (() => {
                onRemove(character);
              })
            }
          />
        ))}
        {Array.from({ length: emptySlots(characters.length, opener ? 1 : 0) }, (_, index) =>
          opener && index === 0 ? (
            <li key="browse" className="trade-offer__empty">
              <BrowseButton {...opener} />
            </li>
          ) : (
            <li key={`empty-${index}`} className="trade-offer__empty" aria-hidden="true" />
          ),
        )}
      </ul>
    </section>
  );
}

function BrowseButton({ label, adds, onOpen }: OfferBrowse) {
  return (
    <button
      className={`trade-offer__browse${adds ? " trade-offer__browse--adds" : ""}`}
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {adds ? (
          <path d="M12 5v14M5 12h14" />
        ) : (
          <>
            <path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" />
            <circle cx="12" cy="12" r="3" />
          </>
        )}
      </svg>
    </button>
  );
}
