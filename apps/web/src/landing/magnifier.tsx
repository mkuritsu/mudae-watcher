import type { ReactNode, Ref } from "react";

type MagnifierProps = {
  children: ReactNode;
  ref: Ref<HTMLDivElement>;
  zoomRef: Ref<HTMLDivElement>;
  trackRef: Ref<HTMLDivElement>;
  frameRef: Ref<SVGSVGElement>;
};

// The track cancels the magnifier's movement so the magnified copy stays aligned with the page.
export function Magnifier({ children, ref, zoomRef, trackRef, frameRef }: MagnifierProps) {
  return (
    <div className="magnifier" ref={ref} aria-hidden="true" inert>
      <div className="magnifier__glass">
        <div className="magnifier__zoom" ref={zoomRef}>
          <div className="magnifier__place">
            <div className="magnifier__track" ref={trackRef}>
              {children}
            </div>
          </div>
        </div>
      </div>
      <svg className="magnifier__frame" ref={frameRef} viewBox="-60 -60 160 160" focusable="false">
        <defs>
          <linearGradient id="magnifier-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe8ad" />
            <stop offset="0.45" stopColor="#f3b94d" />
            <stop offset="1" stopColor="#a5651a" />
          </linearGradient>
          <linearGradient id="magnifier-grip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd98a" />
            <stop offset="0.5" stopColor="#d8922e" />
            <stop offset="1" stopColor="#7d4a10" />
          </linearGradient>
        </defs>
        <g transform="rotate(45)">
          <rect x="52" y="-5.5" width="13" height="11" rx="2" fill="url(#magnifier-brass)" />
          <rect x="63" y="-8" width="40" height="16" rx="8" fill="url(#magnifier-grip)" />
        </g>
        <circle r="50" fill="none" stroke="url(#magnifier-brass)" strokeWidth="8" />
        <circle r="45.6" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" />
        <circle r="54.3" fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="0.8" />
      </svg>
    </div>
  );
}
