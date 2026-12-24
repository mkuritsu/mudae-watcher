import type { TradeChannel } from "@mudae-watcher/api-contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { setTradeChannel } from "../api.ts";
import { tradeChannelQuery, tradeChannelsQuery, tradesQuery } from "../queries.ts";
import { channelTree } from "../trading/channels.ts";
import { usePopover } from "./use-popover.ts";

type TradeChannelPickerProps = {
  guildId: string;
  channel: TradeChannel | null;
};

function channelName({ name, parentName }: TradeChannel) {
  return parentName === undefined ? `#${name}` : name;
}

export function TradeChannelPicker({ guildId, channel }: TradeChannelPickerProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const queryClient = useQueryClient();
  const channels = useQuery({ ...tradeChannelsQuery(guildId), enabled: open });
  const choose = useMutation({
    mutationFn: (channelId: string | null) => setTradeChannel(guildId, channelId),
    onSuccess: async (chosen) => {
      queryClient.setQueryData(tradeChannelQuery(guildId).queryKey, chosen);
      toggle();
      await queryClient.invalidateQueries(tradesQuery(guildId));
    },
  });
  const label = channel
    ? channelName(channel) + (channel.parentName === undefined ? "" : ` in #${channel.parentName}`)
    : "None";
  const optionFor = (channelId: string | null) => ({
    chosen: channelId === (channel?.id ?? null),
    disabled: choose.isPending,
    onChoose: () => {
      choose.mutate(channelId);
    },
  });

  return (
    <div className="toolbar-popover trade-channel" ref={rootRef}>
      <button
        className="toolbar-button trade-channel__trigger"
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Trade channel: ${label}`}
        onClick={toggle}
      >
        {channel?.parentName === undefined ? null : (
          <span className="trade-channel__parent">#{channel.parentName}</span>
        )}
        <span className="member-picker__name">
          {channel ? channelName(channel) : "Choose a channel or thread"}
        </span>
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel trade-channel__panel"
          id={panelId}
          role="dialog"
          aria-label="Trade channel"
        >
          {channels.isPending ? <p className="series-filter__empty">Loading channels…</p> : null}
          {channels.isError || choose.isError ? (
            <p className="series-filter__empty" role="alert">
              {(channels.error ?? choose.error)?.message}
            </p>
          ) : null}
          {channels.data ? (
            <ul className="member-picker__list">
              <li>
                <ChannelOption {...optionFor(null)}>None</ChannelOption>
              </li>
              {channelTree(channels.data).map((branch) => (
                <li key={branch.channel?.id ?? `threads-${branch.name}`}>
                  {branch.channel ? (
                    <ChannelOption {...optionFor(branch.channel.id)}>#{branch.name}</ChannelOption>
                  ) : (
                    <span className="trade-channel__heading">#{branch.name}</span>
                  )}
                  {branch.threads.length > 0 ? (
                    <ul className="trade-channel__threads">
                      {branch.threads.map((thread) => (
                        <li className="trade-channel__thread" key={thread.id}>
                          <ChannelOption {...optionFor(thread.id)}>
                            {thread.name}
                            <span className="visually-hidden"> in #{branch.name}</span>
                          </ChannelOption>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type ChannelOptionProps = {
  chosen: boolean;
  disabled: boolean;
  onChoose: () => void;
  children: ReactNode;
};

function ChannelOption({ chosen, disabled, onChoose, children }: ChannelOptionProps) {
  return (
    <button
      className="member-option trade-channel__option"
      type="button"
      aria-pressed={chosen}
      disabled={disabled}
      onClick={onChoose}
    >
      <span className="member-option__name">{children}</span>
    </button>
  );
}
