import type { Trade } from "@mudae-watcher/api-contract";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { cancelTrade } from "../../../api.ts";
import { kakeraAge } from "../../../collection/kakera.ts";
import { CancelTrade } from "../../../components/cancel-trade.tsx";
import { ServerPage } from "../../../components/server-page.tsx";
import { TradeAnnouncement } from "../../../components/trade-announcement.tsx";
import { TradeNotFound } from "../../../components/trade-not-found.tsx";
import { TradeOffers } from "../../../components/trade-offers.tsx";
import { TradeHead } from "../../../components/trade-page.tsx";
import { tradeQuery, tradesQuery } from "../../../queries.ts";
import { loadGuild, loadTrade } from "../../../session.ts";
import { isOpen, timeUntil, tradeTitle, viewSides } from "../../../trading/offers.ts";
import { useNow } from "../../../use-now.ts";

export const Route = createFileRoute("/_authenticated/servers/$guildId_/trading_/$tradeId")({
  loader: async ({ context: { queryClient }, params: { guildId, tradeId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (guild.registered) {
      await loadTrade(queryClient, guildId, tradeId);
    }
  },
  component: TradePage,
  notFoundComponent: NotFound,
});

function NotFound() {
  const { guildId } = Route.useParams();
  return <TradeNotFound guildId={guildId} />;
}

function TradePage() {
  const { guildId, tradeId } = Route.useParams();
  return (
    <ServerPage guildId={guildId}>
      {() => <TradeDetails guildId={guildId} tradeId={tradeId} />}
    </ServerPage>
  );
}

function TradeDetails({ guildId, tradeId }: { guildId: string; tradeId: string }) {
  const { user } = Route.useRouteContext();
  const { data: trade } = useSuspenseQuery(tradeQuery(guildId, tradeId));
  const now = useNow(false);
  const { proposer, partner } = trade;
  const open = isOpen(trade);

  return (
    <>
      <TradeHead
        guildId={guildId}
        title={tradeTitle(trade, user.id)}
        action={
          open && viewSides(trade, user.id).involved ? (
            <CancelOpenTrade guildId={guildId} tradeId={tradeId} />
          ) : null
        }
      >
        <div className="trade-head__status">
          <TradeStatus trade={trade} viewerId={user.id} now={now} />
          {proposer.person.id === user.id && open ? (
            <TradeAnnouncement
              announcement={trade.announcement}
              partnerName={partner.person.displayName}
            />
          ) : null}
          <span className="trade-head__deletion">Deleted {timeUntil(trade.expiresAt, now)}</span>
        </div>
      </TradeHead>
      <TradeOffers trade={trade} viewerId={user.id} />
    </>
  );
}

function TradeStatus({ trade, viewerId, now }: { trade: Trade; viewerId: string; now: number }) {
  const { completedAt, cancelled, proposer, partner } = trade;
  if (completedAt !== null) {
    return <span className="trade-head__done">Completed {kakeraAge(completedAt, now)}</span>;
  }
  if (cancelled) {
    const { person } = cancelled.userId === proposer.person.id ? proposer : partner;
    return (
      <span className="trade-head__cancelled">
        {person.id === viewerId ? "You" : person.displayName} cancelled it{" "}
        {kakeraAge(cancelled.at, now)}
      </span>
    );
  }
  return null;
}

function CancelOpenTrade({ guildId, tradeId }: { guildId: string; tradeId: string }) {
  const queryClient = useQueryClient();
  const { mutate, isPending, error } = useMutation({
    mutationFn: () => cancelTrade(guildId, tradeId),
    onSuccess: async (trade) => {
      queryClient.setQueryData(tradeQuery(guildId, tradeId).queryKey, trade);
      await queryClient.invalidateQueries(tradesQuery(guildId));
    },
    onError: () => queryClient.invalidateQueries(tradeQuery(guildId, tradeId)),
  });
  return (
    <CancelTrade
      pending={isPending}
      error={error?.message ?? null}
      onConfirm={() => {
        mutate();
      }}
    >
      It’s cancelled for both of you, and deleted after 7 days.
    </CancelTrade>
  );
}
