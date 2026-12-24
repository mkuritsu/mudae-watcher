import type { TradePerson } from "@mudae-watcher/api-contract";
import type { ReactNode } from "react";
import { useState } from "react";

import { possessive } from "../sync/progress.ts";
import { useMediaQuery } from "../use-media-query.ts";
import { TradeOffer } from "./trade-offer.tsx";
import type { PickerSide } from "./trade-picker.tsx";
import { INITIAL_VIEW, TradePicker } from "./trade-picker.tsx";
import { TradeSheet } from "./trade-sheet.tsx";

const COMPACT_DESK = "(max-width: 1080px)";

type DeskSide = PickerSide & {
  title: string;
  person: Pick<TradePerson, "displayName" | "avatarUrl">;
  online?: boolean;
  accepted?: boolean;
};

type TradeDeskProps = {
  guildId: string;
  sides: readonly [DeskSide, DeskSide];
  closing?: boolean;
  children: ReactNode;
};

export function TradeDesk({ guildId, sides, closing = false, children }: TradeDeskProps) {
  const compact = useMediaQuery(COMPACT_DESK);
  const [shown, setShown] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState(INITIAL_VIEW);
  const picker = { guildId, sides, shown, view, onViewChange: setView };

  function show(index: number) {
    if (index !== shown) {
      setShown(index);
      setView((previous) => ({ ...previous, query: "" }));
    }
  }

  return (
    <div className="trade-desk">
      {compact ? null : <TradePicker {...picker} onShow={show} />}
      <div className="trade-desk__offers">
        {sides.map((side, index) => (
          <TradeOffer
            key={side.userId}
            title={side.title}
            person={side.person}
            characters={side.offer}
            online={side.online}
            accepted={side.accepted ?? false}
            onRemove={side.onToggle}
            browse={
              compact
                ? {
                    label: browseLabel(side),
                    adds: side.locked === undefined,
                    onOpen: () => {
                      show(index);
                      setSheetOpen(true);
                    },
                  }
                : undefined
            }
          />
        ))}
        {children}
      </div>
      {compact ? (
        <TradeSheet
          {...picker}
          open={sheetOpen && !closing}
          onClose={() => {
            setSheetOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function browseLabel({ name, locked }: PickerSide): string {
  const collection = `${possessive(name)} collection`;
  return locked === undefined ? `Add from ${collection}` : `See ${collection}`;
}
