import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { EmptyState } from "./empty-state.tsx";

function BackToTrading({ guildId }: { guildId: string }) {
  return (
    <Link className="trade-back" to="/servers/$guildId/trading" params={{ guildId }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M14.500 6 8.500 12l6 6" />
      </svg>
      All trades
    </Link>
  );
}

type TradeHeadProps = {
  guildId: string;
  title: string;
  action?: ReactNode;
  children?: ReactNode;
};

export function TradeHead({ guildId, title, action, children }: TradeHeadProps) {
  return (
    <header className="trade-head">
      <BackToTrading guildId={guildId} />
      <div className="trade-head__row">
        <h1 className="page-title">{title}</h1>
        {action}
      </div>
      {children}
    </header>
  );
}

export function TradeNotFound({ guildId }: { guildId: string }) {
  return (
    <section className="server">
      <title>Trade not found · Mudae Watcher</title>
      <BackToTrading guildId={guildId} />
      <EmptyState title="Trade not found">
        <p>It may have expired or been cancelled, or it’s between other people.</p>
      </EmptyState>
    </section>
  );
}
