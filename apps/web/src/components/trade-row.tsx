import type { Trade, TradeSide, TradingRoom } from "@mudae-watcher/api-contract";
import { Link } from "@tanstack/react-router";

import { formatKakera, kakeraAge, totalKakera } from "../collection/kakera.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";
import { formatCountdown, plural } from "../sync/progress.ts";
import { isOpen, viewSides } from "../trading/offers.ts";

const MAX_COVERS = 4;

export function TradeRow({
  guildId,
  trade,
  viewerId,
  now,
}: {
  guildId: string;
  trade: Trade;
  viewerId: string;
  now: number;
}) {
  const { first, second } = viewSides(trade, viewerId);
  return (
    <li className="trade-row-slot">
      <Link
        className="trade-row"
        data-closed={isOpen(trade) ? undefined : ""}
        to="/servers/$guildId/trading/$tradeId"
        params={{ guildId, tradeId: trade.id }}
      >
        <Partner
          side={second}
          details={[
            lastChange(trade, now),
            trade.kind === "online" ? "Live trading" : "Trade offer",
          ]}
        />
        <Offers first={first} second={second} />
      </Link>
    </li>
  );
}

function lastChange({ createdAt, completedAt, cancelled }: Trade, now: number): string {
  if (completedAt !== null) {
    return `Completed ${kakeraAge(completedAt, now)}`;
  }
  return cancelled
    ? `Cancelled ${kakeraAge(cancelled.at, now)}`
    : `Started ${kakeraAge(createdAt, now)}`;
}

export function RoomRow({
  guildId,
  room,
  viewerId,
  now,
}: {
  guildId: string;
  room: TradingRoom;
  viewerId: string;
  now: number;
}) {
  const { first, second } = viewSides(room, viewerId);
  const left = formatCountdown(Date.parse(room.expiresAt) - now);
  return (
    <li className="trade-row-slot">
      <Link
        className="trade-row trade-row--live"
        to="/servers/$guildId/trading/rooms/$roomId"
        params={{ guildId, roomId: room.id }}
      >
        <Partner
          side={second}
          details={[second.online ? "In the room" : "Not there yet", `Closes in ${left}`]}
          online={second.online}
        />
        <Offers first={first} second={second} />
        <span className="button button--primary button--small trade-row__join">Join</span>
      </Link>
    </li>
  );
}

function Partner({
  side: { person },
  details,
  online,
}: {
  side: Pick<TradeSide, "person">;
  details: readonly [string, string];
  online?: boolean;
}) {
  return (
    <span className="trade-row__partner">
      <span
        className="trade-offer__avatar"
        data-online={online === undefined ? undefined : String(online)}
      >
        <img src={person.avatarUrl} alt="" draggable={false} />
      </span>
      <span className="trade-row__who">
        <span className="trade-row__name">{person.displayName}</span>
        <span className="trade-row__detail">
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </span>
      </span>
    </span>
  );
}

type Offer = Pick<TradeSide, "characters">;

function Offers({ first, second }: { first: Offer; second: Offer }) {
  return (
    <>
      <OfferSummary
        label="You give"
        className="trade-row__offer--give"
        characters={first.characters}
      />
      <svg className="trade-row__swap" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 9h15l-4-4M20 15H5l4 4" />
      </svg>
      <OfferSummary label="You get" characters={second.characters} />
    </>
  );
}

function OfferSummary({
  label,
  characters,
  className = "",
}: { label: string; className?: string } & Offer) {
  const hidden = characters.length - MAX_COVERS;
  return (
    <span className={`trade-row__offer ${className}`}>
      <span className="trade-row__label">
        {label}
        <span className="visually-hidden"> {plural(characters.length, "character")}, </span>
        <span className="trade-row__kakera">
          <KakeraIcon />
          {formatKakera(totalKakera(characters))}
          <span className="visually-hidden"> kakera</span>
        </span>
      </span>
      <span className="trade-row__covers" aria-hidden="true">
        {characters.slice(0, MAX_COVERS).map((character) => (
          <img
            key={character.id}
            className="trade-row__cover"
            src={character.imageUrl}
            alt=""
            title={character.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
          />
        ))}
        {hidden > 0 ? <span className="trade-row__more">+{hidden}</span> : null}
        {characters.length === 0 ? <span className="trade-row__none">Nothing yet</span> : null}
      </span>
    </span>
  );
}
