import type { TradeKind } from "@mudae-watcher/api-contract";
import { useState } from "react";

import type { Cover } from "../covers.ts";
import { COVERS } from "../covers.ts";
import { sample } from "../trading/partners.ts";
import { EnvelopeBack, EnvelopeFront } from "./envelope.tsx";

export function TradeKindPicker({ onPick }: { onPick: (kind: TradeKind) => void }) {
  const [covers] = useState(() => sample(COVERS, 5));
  return (
    <div className="trade-kinds">
      <button
        className="trade-kind trade-kind--offline"
        type="button"
        onClick={() => {
          onPick("offline");
        }}
      >
        <span className="trade-kind__scene" aria-hidden="true">
          <EnvelopeBack />
          <Covers covers={covers.slice(0, 3)} />
          <EnvelopeFront />
        </span>
        <span className="trade-kind__label">Trade offer</span>
        <span className="trade-kind__detail">
          Put the whole offer together. They look at it whenever they can.
        </span>
      </button>
      <button
        className="trade-kind trade-kind--online"
        type="button"
        onClick={() => {
          onPick("online");
        }}
      >
        <span className="trade-kind__scene" aria-hidden="true">
          <Covers covers={covers.slice(3, 5)} />
          <span className="trade-bubble trade-bubble--first">
            <span className="trade-bubble__dot" />
            <span className="trade-bubble__dot" />
            <span className="trade-bubble__dot" />
          </span>
          <span className="trade-bubble trade-bubble--second">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="m6 12.500 4 4 8-9" />
            </svg>
          </span>
        </span>
        <span className="trade-kind__label">Live trading</span>
        <span className="trade-kind__detail">Meet in a trading room, chat and trade together.</span>
      </button>
    </div>
  );
}

function Covers({ covers }: { covers: ReadonlyArray<Cover> }) {
  return covers.map((cover) => (
    <span className="trade-kind__card" key={cover.image}>
      <img
        src={cover.image}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={false}
      />
    </span>
  ));
}
