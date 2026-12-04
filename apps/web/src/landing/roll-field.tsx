import { memo } from "react";

import type { RevealKind } from "./intro.ts";
import { ClaimIcon, KakeraIcon, WishIcon } from "./mudae-icons.tsx";
import type { Roll } from "./rolls.ts";
import { ROLL_WALL } from "./rolls.ts";

type RollFieldProps = {
  detailed: boolean;
  reveals: ReadonlyMap<number, RevealKind>;
};

export const RollField = memo(function RollField({ detailed, reveals }: RollFieldProps) {
  return (
    <div
      className={detailed ? "roll-field roll-field--detailed" : "roll-field roll-field--ghost"}
      aria-hidden="true"
    >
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
  const classes = ["roll-card", `roll-card--hue-${roll.hue}`, `roll-card--wave-${roll.wave}`];
  if (roll.owner) {
    classes.push("roll-card--claimed");
  }
  if (reveal) {
    classes.push(`roll-card--reveal-${reveal}`);
  }
  return (
    <div className="roll-field__slot" data-roll={roll.id}>
      <div className={classes.join(" ")} data-wave={roll.wave}>
        <span className="roll-card__name">{roll.name}</span>
        <span className="roll-card__series">{roll.series}</span>
        <span className="roll-card__value">
          {roll.kakera}
          <KakeraIcon />
        </span>
        <span className="roll-card__portrait">
          <span className="roll-card__reel" />
          <svg className="roll-card__art" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet">
            <use href={`#portrait-${roll.look}`} width="100" height="100" />
          </svg>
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
