import type { ReactNode, Ref } from "react";

type MagnifierProps = {
  children: ReactNode;
  ref: Ref<HTMLDivElement>;
  zoomRef: Ref<HTMLDivElement>;
  trackRef: Ref<HTMLDivElement>;
  frameRef: Ref<SVGSVGElement>;
};

// Colours of the magnifying glass in the logo.
const GOLD = "#ecb854";
const GOLD_LIGHT = "#f8cf7d";
const GOLD_OUTLINE = "#3d2706";
const HANDLE = "#221e39";
const HANDLE_SHINE = "#4b4374";
const HANDLE_OUTLINE = "#0f0c1e";

// The track cancels the magnifier's movement so the magnified copy stays aligned with the page.
export function Magnifier({ children, ref, zoomRef, trackRef, frameRef }: MagnifierProps) {
  return (
    <div className="magnifier" ref={ref} aria-hidden="true" inert>
      <span className="magnifier__ripple" />
      <div className="magnifier__glass">
        <div className="magnifier__zoom" ref={zoomRef}>
          <div className="magnifier__place">
            <div className="magnifier__track" ref={trackRef}>
              {children}
            </div>
          </div>
        </div>
      </div>
      <MagnifierFrame className="magnifier__frame" ref={frameRef} />
    </div>
  );
}

export function MagnifierFrame({
  className,
  ref,
}: {
  className: string;
  ref?: Ref<SVGSVGElement> | undefined;
}) {
  return (
    <svg className={className} ref={ref} viewBox="-60 -60 160 160" focusable="false">
      <g transform="rotate(45)" strokeWidth="1.4" strokeLinejoin="round">
        <rect
          x="66"
          y="-6.6"
          width="56"
          height="13.2"
          rx="6.6"
          fill={HANDLE}
          stroke={HANDLE_OUTLINE}
        />
        <rect x="73" y="-4.4" width="42" height="2.6" rx="1.3" fill={HANDLE_SHINE} stroke="none" />
        <rect
          x="52.5"
          y="-7.2"
          width="17"
          height="14.4"
          rx="1.6"
          fill={GOLD}
          stroke={GOLD_OUTLINE}
        />
      </g>
      <g fill="none">
        <circle r="50" stroke={GOLD} strokeWidth="7.4" />
        <circle r="46.9" stroke={GOLD_LIGHT} strokeWidth="1.1" />
        <circle r="54.3" stroke={GOLD_OUTLINE} strokeWidth="1.4" />
        <circle r="45.8" stroke={GOLD_OUTLINE} strokeWidth="1.3" />
        <path
          d="M-40.6-10.9A42 42 0 0 1-14.4-39.5"
          stroke="#fff"
          strokeOpacity="0.8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
