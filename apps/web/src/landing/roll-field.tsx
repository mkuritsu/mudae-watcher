import { memo, useState } from "react";

import type { RevealKind } from "./intro.ts";
import { ClaimIcon, KakeraIcon, WishIcon } from "./mudae-icons.tsx";
import type { Roll } from "./rolls.ts";
import { ROLL_WALL } from "./rolls.ts";

// Ghost is the page itself, detailed is under the glass and spotlight follows the mouse.
export type RollFieldVariant = "ghost" | "detailed" | "spotlight";

type RollFieldProps = {
  variant: RollFieldVariant;
  reveals: ReadonlyMap<number, RevealKind>;
};

const VARIANT_CLASSES: Record<RollFieldVariant, string> = {
  ghost: "roll-field roll-field--ghost",
  detailed: "roll-field roll-field--detailed",
  spotlight: "roll-field roll-field--spotlight",
};

export const RollField = memo(function RollField({ variant, reveals }: RollFieldProps) {
  const detailed = variant === "detailed";
  return (
    <div className={VARIANT_CLASSES[variant]} aria-hidden="true">
      <div className="roll-field__wall">
        {ROLL_WALL.map((column) => (
          <div className="roll-field__column" key={column.id}>
            {column.rolls.map((roll) => (
              <RollCard
                key={roll.id}
                roll={roll}
                reveal={detailed ? reveals.get(roll.id) : undefined}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
});

// The slot is what gets measured: unlike the card, it never moves while the intro plays.
function RollCard({ roll, reveal }: { roll: Roll; reveal: RevealKind | undefined }) {
  const [loaded, setLoaded] = useState(false);
  const classes = ["roll-card", `roll-card--wave-${roll.wave}`];
  if (reveal) {
    classes.push(`roll-card--reveal-${reveal}`);
  }
  return (
    <div className="roll-field__slot" data-roll={roll.id}>
      <div
        className={classes.join(" ")}
        data-wave={roll.wave}
        ref={(card) => {
          card?.style.setProperty("--stripe", roll.color);
        }}
      >
        <span className="roll-card__name">{roll.name}</span>
        <span className="roll-card__series">{roll.series}</span>
        <span className="roll-card__value">
          {roll.kakera}
          <KakeraIcon />
        </span>
        <span className="roll-card__portrait">
          <span className="roll-card__reel" />
          <span
            className={loaded ? "roll-card__cover" : "roll-card__cover roll-card__cover--loading"}
          >
            <img
              className="roll-card__art"
              src={roll.image}
              alt=""
              // mudae.net refuses images requested with another site's referrer.
              referrerPolicy="no-referrer"
              draggable={false}
              onLoad={() => {
                setLoaded(true);
              }}
            />
          </span>
        </span>
        {roll.owner ? <span className="roll-card__owner">Belongs to {roll.owner}</span> : null}
        {reveal ? <Reveal kind={reveal} roll={roll} /> : null}
      </div>
    </div>
  );
}

function Reveal({ kind, roll }: { kind: RevealKind; roll: Roll }) {
  return (
    <>
      <span className={`reveal-frame reveal-frame--${kind}`} />
      <span className={`reveal reveal--${kind}`}>
        <span className="reveal__burst" />
        <RevealContent kind={kind} roll={roll} />
      </span>
    </>
  );
}

function RevealContent({ kind, roll }: { kind: RevealKind; roll: Roll }) {
  switch (kind) {
    case "claim":
      return (
        <>
          <ClaimIcon />
          <span className="reveal__label">Claimed</span>
        </>
      );
    case "wish":
      return (
        <>
          <WishIcon />
          <span className="reveal__label">Wished</span>
        </>
      );
    case "kakera":
      return (
        <>
          <KakeraIcon />
          <span className="reveal__label">+{roll.kakera}</span>
        </>
      );
  }
}
