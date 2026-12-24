import type { Guild } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useId, useMemo, useState } from "react";

import { EmptyState } from "../../../components/empty-state.tsx";
import { NewTradeDialog } from "../../../components/new-trade-dialog.tsx";
import { ServerNotFound, ServerPage } from "../../../components/server-page.tsx";
import { RoomRow, TradeRow } from "../../../components/trade-row.tsx";
import { membersQuery, tradesQuery } from "../../../queries.ts";
import { loadGuild, loadMembers, loadTrades } from "../../../session.ts";
import { isOpen } from "../../../trading/offers.ts";
import { useNow } from "../../../use-now.ts";

export const Route = createFileRoute("/_authenticated/servers/$guildId_/trading")({
  loader: async ({ context: { queryClient }, params: { guildId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (guild.registered) {
      await Promise.all([loadMembers(queryClient, guildId), loadTrades(queryClient, guildId)]);
    }
  },
  component: TradingPage,
  notFoundComponent: ServerNotFound,
});

function TradingPage() {
  const { guildId } = Route.useParams();
  return (
    <ServerPage guildId={guildId}>{(guild) => <Trading key={guildId} guild={guild} />}</ServerPage>
  );
}

function Trading({ guild }: { guild: Guild }) {
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(tradesQuery(guild.id));
  const { data: members } = useSuspenseQuery(membersQuery(guild.id));
  const others = useMemo(() => members.filter(({ id }) => id !== user.id), [members, user.id]);
  const [creating, setCreating] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const { trades, rooms, channel } = data;
  const now = useNow(rooms.length > 0);
  const sections = [
    { title: "Open trades", trades: trades.filter(isOpen) },
    { title: "Completed", trades: trades.filter(({ completedAt }) => completedAt !== null) },
    { title: "Cancelled", trades: trades.filter(({ cancelled }) => cancelled !== null) },
  ];

  return (
    <>
      <div className="collection-head trading-head">
        <h1 className="page-title">Trading</h1>
        <div className="collection-head__actions">
          <button
            className="button button--primary button--small"
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setDialogKey((key) => key + 1);
              setCreating(true);
            }}
          >
            New trade
          </button>
        </div>
        {channel === null ? <NoTradeChannel guild={guild} /> : null}
      </div>
      {trades.length === 0 && rooms.length === 0 ? (
        <EmptyState title="No trades yet">
          <p>
            Put a trade together here, and Mudae Watcher tells the other person on Discord with the
            commands to make it.
          </p>
        </EmptyState>
      ) : null}
      {rooms.length > 0 ? (
        <TradeSection title="Happening now">
          {rooms.map((room) => (
            <RoomRow key={room.id} guildId={guild.id} room={room} viewerId={user.id} now={now} />
          ))}
        </TradeSection>
      ) : null}
      {sections.map(({ title, trades: listed }) =>
        listed.length > 0 ? (
          <TradeSection key={title} title={title}>
            {listed.map((trade) => (
              <TradeRow
                key={trade.id}
                guildId={guild.id}
                trade={trade}
                viewerId={user.id}
                now={now}
              />
            ))}
          </TradeSection>
        ) : null,
      )}
      <NewTradeDialog
        key={dialogKey}
        guildId={guild.id}
        members={others}
        open={creating}
        onClose={() => {
          setCreating(false);
        }}
      />
    </>
  );
}

function NoTradeChannel({ guild }: { guild: Guild }) {
  return (
    <p className="trading-head__note">
      This server has no trade channel yet, so the bot can’t ping anyone.{" "}
      {guild.canManage ? (
        <Link
          className="trading-head__link"
          to="/servers/$guildId/config"
          params={{ guildId: guild.id }}
        >
          Choose one in Server Config
        </Link>
      ) : (
        "An admin can choose one."
      )}
    </p>
  );
}

function TradeSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section className="trade-section" aria-labelledby={titleId}>
      <h2 className="trade-section__title" id={titleId}>
        {title}
      </h2>
      <ul className="trade-section__list">{children}</ul>
    </section>
  );
}
