import type { RoomProblem, TradingRoom } from "@mudae-watcher/api-contract";
import { createFileRoute, isNotFound, Navigate, redirect } from "@tanstack/react-router";

import { CancelTrade } from "../../../components/cancel-trade.tsx";
import { EmptyState } from "../../../components/empty-state.tsx";
import { ServerPage } from "../../../components/server-page.tsx";
import { TradeAnnouncement } from "../../../components/trade-announcement.tsx";
import { TradeChat } from "../../../components/trade-chat.tsx";
import { TradeCountdown } from "../../../components/trade-countdown.tsx";
import { TradeNotFound } from "../../../components/trade-not-found.tsx";
import { TradeOffer } from "../../../components/trade-offer.tsx";
import { TradeHead } from "../../../components/trade-page.tsx";
import { TradePicker } from "../../../components/trade-picker.tsx";
import { loadCollection, loadGuild, loadTradingRoom } from "../../../session.ts";
import { formatCountdown } from "../../../sync/progress.ts";
import { viewSides } from "../../../trading/offers.ts";
import type { RoomFeed } from "../../../trading/use-trading-room.ts";
import { useTradingRoom } from "../../../trading/use-trading-room.ts";
import { useNow } from "../../../use-now.ts";

const problemMessages: Record<RoomProblem, string> = {
  "not-yours": "That character isn’t in your collection anymore.",
  "offer-full": "Your offer is full.",
  "characters-gone":
    "Some characters left their owner’s collection, so they were taken out of the trade.",
  error: "Something went wrong. Please try again.",
};

export const Route = createFileRoute("/_authenticated/servers/$guildId_/trading_/rooms/$roomId")({
  loader: async ({ context: { queryClient }, params: { guildId, roomId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (!guild.registered) {
      return null;
    }
    const room = await loadTradingRoom(queryClient, guildId, roomId).catch((error: unknown) => {
      throw isNotFound(error)
        ? redirect({
            to: "/servers/$guildId/trading/$tradeId",
            params: { guildId, tradeId: roomId },
            replace: true,
          })
        : error;
    });
    await Promise.all(
      [room.proposer, room.partner].map(({ person }) =>
        loadCollection(queryClient, guildId, person.id),
      ),
    );
    return room;
  },
  component: RoomPage,
  notFoundComponent: NotFound,
});

function NotFound() {
  const { guildId } = Route.useParams();
  return <TradeNotFound guildId={guildId} />;
}

function RoomPage() {
  const { guildId } = Route.useParams();
  const room = Route.useLoaderData();
  return (
    <ServerPage guildId={guildId}>
      {() => (room ? <Room key={room.id} guildId={guildId} initial={room} /> : null)}
    </ServerPage>
  );
}

function Room({ guildId, initial }: { guildId: string; initial: TradingRoom }) {
  const { user } = Route.useRouteContext();
  const feed = useTradingRoom(guildId, initial);
  const { room, closed, tradeId, connected, send } = feed;
  const proposed = room.proposer.person.id === user.id;
  const { second: other } = viewSides(room, user.id);
  const title = `Trading with ${other.person.displayName}`;

  if (tradeId !== null) {
    return (
      <Navigate
        to="/servers/$guildId/trading/$tradeId"
        params={{ guildId, tradeId }}
        replace={true}
      />
    );
  }
  if (closed === "cancelled" && proposed) {
    return <Navigate to="/servers/$guildId/trading" params={{ guildId }} replace={true} />;
  }
  if (closed !== null) {
    return (
      <>
        <TradeHead guildId={guildId} title={title} />
        <ClosedRoom reason={closed} proposerName={room.proposer.person.displayName} />
      </>
    );
  }
  return (
    <>
      <TradeHead
        guildId={guildId}
        title={title}
        action={
          proposed ? (
            <CancelTrade
              disabled={!connected}
              onConfirm={() => {
                send({ type: "cancel" });
              }}
            >
              The room closes for both of you, and its offers and chat are deleted.
            </CancelTrade>
          ) : null
        }
      >
        <RoomStatus feed={feed} />
        {proposed ? (
          <TradeAnnouncement
            announcement={room.announcement}
            partnerName={room.partner.person.displayName}
          />
        ) : null}
      </TradeHead>
      <OpenRoom guildId={guildId} feed={feed} viewerId={user.id} />
    </>
  );
}

function ClosedRoom({
  reason,
  proposerName,
}: {
  reason: NonNullable<RoomFeed["closed"]>;
  proposerName: string;
}) {
  switch (reason) {
    case "cancelled":
      return (
        <EmptyState title={`${proposerName} cancelled this trade`}>
          <p>The room and its chat are gone. You can open another one.</p>
        </EmptyState>
      );
    case "expired":
      return (
        <EmptyState title="This room has closed">
          <p>Rooms close after an hour without a trade. You can open another one.</p>
        </EmptyState>
      );
    case "gone":
      return (
        <EmptyState title="This room has closed">
          <p>It was cancelled, or an hour went by without a trade. You can open another one.</p>
        </EmptyState>
      );
  }
}

function RoomStatus({ feed: { room, connected } }: { feed: RoomFeed }) {
  const now = useNow(true);
  return (
    <p className="trade-head__status">
      <span>Closes in {formatCountdown(Date.parse(room.expiresAt) - now)}</span>
      {connected ? null : <span role="status">Connecting…</span>}
    </p>
  );
}

type RoomViewProps = {
  guildId: string;
  feed: RoomFeed;
  viewerId: string;
};

function OpenRoom({ guildId, feed, viewerId }: RoomViewProps) {
  const { room, connected, tradeAt, messages, problem, send } = feed;
  const { first: own, second: other } = viewSides(room, viewerId);
  const { displayName } = other.person;
  const ready = own.characters.length > 0 && other.characters.length > 0;
  const toggle = ({ id }: { id: string }) => {
    const offered = own.characters.some((character) => character.id === id);
    send({ type: offered ? "remove" : "add", characterId: id });
  };
  const takeBack = () => {
    send({ type: "withdraw" });
  };

  return (
    <div className="trade-desk">
      <TradePicker
        guildId={guildId}
        sides={[
          {
            name: null,
            userId: viewerId,
            offer: own.characters,
            onToggle: connected ? toggle : undefined,
          },
          {
            name: displayName,
            userId: other.person.id,
            offer: other.characters,
            locked: `Only ${displayName} can add these. Ask for the ones you want in the chat.`,
          },
        ]}
      />
      <div className="trade-desk__offers">
        <TradeOffer
          title="You give"
          person={own.person}
          characters={own.characters}
          online={connected}
          accepted={own.accepted}
          onRemove={connected ? toggle : undefined}
        />
        <TradeOffer
          title="You get"
          person={other.person}
          characters={other.characters}
          online={other.online}
          accepted={other.accepted}
        />
        <div className="trade-confirm">
          {problem ? (
            <p className="notice notice--error" role="alert" key={problem.id}>
              {problemMessages[problem.problem]}
            </p>
          ) : null}
          {tradeAt === null ? null : (
            <TradeCountdown tradeAt={tradeAt} connected={connected} onTakeBack={takeBack} />
          )}
          <p className="trade-confirm__hint" role="status">
            {acceptHint({ ready, accepted: own.accepted, theirs: other.accepted, displayName })}
          </p>
          {own.accepted ? (
            <button
              className="button button--ghost"
              type="button"
              disabled={!connected}
              onClick={takeBack}
            >
              Take back
            </button>
          ) : (
            <button
              className="button button--primary"
              type="button"
              disabled={!ready || !connected}
              onClick={() => {
                send({ type: "accept", revision: room.revision });
              }}
            >
              Accept trade
            </button>
          )}
        </div>
        <TradeChat
          messages={messages}
          own={own.person}
          other={other.person}
          connected={connected}
          onSend={(text) => {
            send({ type: "say", text });
          }}
        />
      </div>
    </div>
  );
}

function acceptHint({
  ready,
  accepted,
  theirs,
  displayName,
}: {
  ready: boolean;
  accepted: boolean;
  theirs: boolean;
  displayName: string;
}): string {
  if (!ready) {
    return "Each of you adds at least one character.";
  }
  if (accepted && theirs) {
    return "You both accepted.";
  }
  if (accepted) {
    return `Waiting for ${displayName} to accept.`;
  }
  return theirs
    ? `${displayName} accepted. Changing your offer asks them again.`
    : "Any change to either offer asks both of you to accept again.";
}
