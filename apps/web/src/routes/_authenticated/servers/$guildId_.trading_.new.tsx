import type { CollectionCharacter, Member } from "@mudae-watcher/api-contract";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { z } from "zod";

import { createTrade } from "../../../api.ts";
import { ServerNotFound, ServerPage } from "../../../components/server-page.tsx";
import { TradeOffer } from "../../../components/trade-offer.tsx";
import { TradeHead } from "../../../components/trade-page.tsx";
import { TradePicker } from "../../../components/trade-picker.tsx";
import { collectionQuery, membersQuery, tradeQuery, tradesQuery } from "../../../queries.ts";
import { loadCollection, loadGuild, loadMembers } from "../../../session.ts";
import { stillOwned, toggleOffered } from "../../../trading/offers.ts";

const NewTradeSearch = z.object({
  partner: z.string().regex(/^\d+$/).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/servers/$guildId_/trading_/new")({
  validateSearch: NewTradeSearch,
  loaderDeps: ({ search }) => ({ partner: search.partner }),
  loader: async ({ context: { queryClient, user }, deps: { partner }, params: { guildId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    const members = guild.registered ? await loadMembers(queryClient, guildId) : [];
    if (partner === undefined || partner === user.id || !members.some(({ id }) => id === partner)) {
      throw redirect({ to: "/servers/$guildId/trading", params: { guildId }, replace: true });
    }
    await Promise.all([
      loadCollection(queryClient, guildId, user.id),
      loadCollection(queryClient, guildId, partner),
    ]);
  },
  component: NewTradePage,
  notFoundComponent: ServerNotFound,
});

function NewTradePage() {
  const { guildId } = Route.useParams();
  const { partner: partnerId } = Route.useSearch();
  const { data: partner } = useSuspenseQuery({
    ...membersQuery(guildId),
    select: (members) => members.find(({ id }) => id === partnerId),
  });
  return (
    <ServerPage guildId={guildId}>
      {() => (partner ? <NewTrade key={partner.id} guildId={guildId} partner={partner} /> : null)}
    </ServerPage>
  );
}

function NewTrade({ guildId, partner }: { guildId: string; partner: Member }) {
  const { user } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: own } = useSuspenseQuery(collectionQuery(guildId, user.id));
  const { data: theirs } = useSuspenseQuery(collectionQuery(guildId, partner.id));
  const [given, setGiven] = useState<ReadonlyArray<CollectionCharacter>>([]);
  const [wanted, setWanted] = useState<ReadonlyArray<CollectionCharacter>>([]);
  const gives = useMemo(() => stillOwned(given, own), [given, own]);
  const wants = useMemo(() => stillOwned(wanted, theirs), [wanted, theirs]);
  const create = useMutation({
    mutationFn: () =>
      createTrade(guildId, {
        partnerId: partner.id,
        gives: gives.map(({ id }) => id),
        wants: wants.map(({ id }) => id),
      }),
    onSuccess: async (trade) => {
      queryClient.setQueryData(tradeQuery(guildId, trade.id).queryKey, trade);
      await Promise.all([
        queryClient.invalidateQueries(tradesQuery(guildId)),
        navigate({
          to: "/servers/$guildId/trading/$tradeId",
          params: { guildId, tradeId: trade.id },
          replace: true,
        }),
      ]);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ["collection", guildId] }),
  });
  const toggleGiven = (character: CollectionCharacter) => {
    setGiven(toggleOffered(gives, character));
  };
  const toggleWanted = (character: CollectionCharacter) => {
    setWanted(toggleOffered(wants, character));
  };
  const ready = gives.length > 0 && wants.length > 0;

  return (
    <>
      <TradeHead guildId={guildId} title={`New trade with ${partner.displayName}`} />
      <div className="trade-desk">
        <TradePicker
          guildId={guildId}
          sides={[
            { name: null, userId: user.id, offer: gives, onToggle: toggleGiven },
            {
              name: partner.displayName,
              userId: partner.id,
              offer: wants,
              onToggle: toggleWanted,
            },
          ]}
        />
        <div className="trade-desk__offers">
          <TradeOffer
            title="You give"
            person={user}
            characters={gives}
            onRemove={({ id }) => {
              setGiven(gives.filter((character) => character.id !== id));
            }}
          />
          <TradeOffer
            title="You get"
            person={partner}
            characters={wants}
            onRemove={({ id }) => {
              setWanted(wants.filter((character) => character.id !== id));
            }}
          />
          <div className="trade-confirm">
            {create.isError ? (
              <p className="notice notice--error" role="alert">
                {create.error.message}
              </p>
            ) : null}
            <p className="trade-confirm__hint">
              {ready
                ? `${partner.displayName} gets pinged on Discord with the commands to make it.`
                : "Pick at least one character for each side."}
            </p>
            <button
              className="button button--primary"
              type="button"
              disabled={!ready || create.isPending}
              aria-busy={create.isPending}
              onClick={() => {
                create.mutate();
              }}
            >
              {create.isPending ? "Creating…" : "Create trade"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
