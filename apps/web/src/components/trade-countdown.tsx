import { TRADE_COUNTDOWN_MS } from "@mudae-watcher/api-contract";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type TradeCountdownProps = {
  tradeAt: number;
  connected: boolean;
  onTakeBack: () => void;
};

const TICK_MS = 50;

export function TradeCountdown({ tradeAt, connected, onTakeBack }: TradeCountdownProps) {
  const [left, setLeft] = useState(() => tradeAt - Date.now());
  const ringRef = useRef<SVGCircleElement>(null);
  const making = left <= 0;

  useEffect(() => {
    const timer = setInterval(() => {
      setLeft(tradeAt - Date.now());
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [tradeAt]);

  useLayoutEffect(() => {
    const share = Math.min(1, Math.max(0, left / TRADE_COUNTDOWN_MS));
    ringRef.current?.style.setProperty("--left", share.toFixed(3));
  }, [left]);

  return createPortal(
    <div className="trade-countdown">
      <span className="trade-countdown__clock" aria-hidden="true">
        <svg viewBox="0 0 48 48" focusable="false">
          <circle className="trade-countdown__track" cx="24" cy="24" r="21" />
          <circle
            className="trade-countdown__ring"
            cx="24"
            cy="24"
            r="21"
            pathLength="1"
            ref={ringRef}
          />
        </svg>
        <span className="trade-countdown__seconds" key={Math.ceil(left / 1000)}>
          {making ? "…" : Math.ceil(left / 1000)}
        </span>
      </span>
      <p className="trade-countdown__text" role="alert">
        <strong>You both accepted</strong>
        <span>{making ? "Making the trade…" : "Last chance to change your mind"}</span>
      </p>
      <button
        className="button button--ghost button--small"
        type="button"
        disabled={making || !connected}
        onClick={onTakeBack}
      >
        Take back
      </button>
    </div>,
    document.body,
  );
}
