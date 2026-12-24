import type { TradePerson } from "@mudae-watcher/api-contract";
import type { ReactNode } from "react";
import { useId, useRef } from "react";

import { formatKakera, totalKakera } from "../collection/kakera.ts";
import { useFlip } from "../collection/use-flip.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";
import { plural } from "../sync/progress.ts";
import type { OfferedCharacter } from "../trading/offers.ts";
import { emptySlots, isFull } from "../trading/offers.ts";
import { TradeCard } from "./trade-card.tsx";

type TradeOfferProps = {
  title: string;
  person: Pick<TradePerson, "displayName" | "avatarUrl">;
  characters: ReadonlyArray<OfferedCharacter>;
  online?: boolean | undefined;
  accepted?: boolean;
  onRemove?: ((character: OfferedCharacter) => void) | undefined;
  children?: ReactNode;
};

export function TradeOffer({
  title,
  person,
  characters,
  online,
  accepted = false,
  onRemove,
  children,
}: TradeOfferProps) {
  const titleId = useId();
  const gridRef = useRef<HTMLUListElement>(null);
  useFlip(gridRef, characters);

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
        {Array.from({ length: emptySlots(characters.length) }, (_, index) => (
          <li key={`empty-${index}`} className="trade-offer__empty" aria-hidden="true" />
        ))}
      </ul>
      {children}
    </section>
  );
}
