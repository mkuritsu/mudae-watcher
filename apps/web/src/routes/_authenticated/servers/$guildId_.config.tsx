import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { ServerNotFound, ServerPage } from "../../../components/server-page.tsx";
import { TradeChannelPicker } from "../../../components/trade-channel-picker.tsx";
import { tradeChannelQuery } from "../../../queries.ts";
import { loadGuild, loadTradeChannel } from "../../../session.ts";

export const Route = createFileRoute("/_authenticated/servers/$guildId_/config")({
  loader: async ({ context: { queryClient }, params: { guildId } }) => {
    const guild = await loadGuild(queryClient, guildId);
    if (!guild.registered) {
      return;
    }
    if (!guild.canManage) {
      throw redirect({ to: "/servers/$guildId/collection", params: { guildId }, replace: true });
    }
    await loadTradeChannel(queryClient, guildId);
  },
  component: ConfigPage,
  notFoundComponent: ServerNotFound,
});

function ConfigPage() {
  const { guildId } = Route.useParams();
  return (
    <ServerPage guildId={guildId}>
      {() => <ServerConfig key={guildId} guildId={guildId} />}
    </ServerPage>
  );
}

function ServerConfig({ guildId }: { guildId: string }) {
  const { data: channel } = useSuspenseQuery(tradeChannelQuery(guildId));
  return (
    <>
      <header className="server-config__head">
        <h1 className="page-title">Server Config</h1>
        <p className="server-config__lead">
          For the whole server. Only its admins can see and change this.
        </p>
      </header>
      <div className="server-config">
        <div className="setting">
          <div className="setting__text">
            <h2 className="setting__label">Trade channel</h2>
            <p className="setting__description">
              The channel or thread where the bot pings people about trades, with the commands to
              make them. Only active threads, and places it can post embeds in, are listed.
            </p>
          </div>
          <TradeChannelPicker guildId={guildId} channel={channel} />
        </div>
      </div>
    </>
  );
}
