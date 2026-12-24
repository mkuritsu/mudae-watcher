import { Link } from "@tanstack/react-router";

import { MagnifierFrame } from "../landing/magnifier.tsx";
import { EnvelopeBack, EnvelopeFront } from "./envelope.tsx";

export function TradeNotFound({ guildId }: { guildId: string }) {
  return (
    <section className="trade-missing">
      <title>Trade not found · Mudae Watcher</title>
      <div className="trade-missing__scene" aria-hidden="true">
        <EnvelopeBack />
        <span className="trade-missing__slot" />
        <EnvelopeFront />
        <span className="trade-missing__search">
          <span className="trade-missing__glass">
            <span className="trade-missing__lens">
              <span className="trade-missing__mark">?</span>
            </span>
            <MagnifierFrame className="trade-missing__frame" />
          </span>
        </span>
      </div>
      <h1 className="trade-missing__title">Trade not found</h1>
      <p className="trade-missing__text">
        This envelope is empty. The trade may have expired or been cancelled, or it’s between other
        people.
      </p>
      <Link
        className="button button--primary trade-missing__back"
        to="/servers/$guildId/trading"
        params={{ guildId }}
      >
        Back to trades
      </Link>
    </section>
  );
}
