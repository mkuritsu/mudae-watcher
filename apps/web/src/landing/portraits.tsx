export const PORTRAIT_LOOKS = 4;

const JAGGED_BANGS =
  "M30 44C28 22 38 12 50 12s22 10 20 32l-4-11-4 8-4-12-5 10-3-12-3 12-5-10-4 12-4-8Z";

function Face() {
  return (
    <>
      <path className="portrait-skin" d="M44 58h12v20H44Z" />
      <path className="portrait-outfit" d="M10 100c2-16 18-25 40-25s38 9 40 25Z" />
      <path
        className="portrait-skin"
        d="M32 42c0-14 8-22 18-22s18 8 18 22c0 12-9 21-18 25-9-4-18-13-18-25Z"
      />
      <ellipse className="portrait-eye" cx="42.5" cy="46.5" rx="3.4" ry="4.6" />
      <ellipse className="portrait-eye" cx="57.5" cy="46.5" rx="3.4" ry="4.6" />
      <circle className="portrait-shine" cx="43.7" cy="44.6" r="1.3" />
      <circle className="portrait-shine" cx="58.7" cy="44.6" r="1.3" />
    </>
  );
}

export function PortraitDefs() {
  return (
    <svg className="portrait-defs" aria-hidden="true" focusable="false">
      <symbol id="portrait-0" viewBox="0 0 100 100">
        <path
          className="portrait-hair"
          d="M27 42C24 18 37 8 50 8s26 10 23 34l7 52c-16 5-44 5-60 0Z"
        />
        <Face />
        <path className="portrait-hair" d={JAGGED_BANGS} />
        <path className="portrait-hair" d="M31 38c-3 14-2 26-5 38l7-5c1-12 1-22 3-30Z" />
        <path className="portrait-hair" d="M69 38c3 14 2 26 5 38l-7-5c-1-12-1-22-3-30Z" />
      </symbol>
      <symbol id="portrait-1" viewBox="0 0 100 100">
        <path
          className="portrait-hair"
          d="M24 48C22 20 36 9 50 9s28 11 26 39c0 12-4 19-11 20H35c-7-1-11-8-11-20Z"
        />
        <Face />
        <path
          className="portrait-hair"
          d="M29 42c0-21 10-29 21-29s21 8 21 29c-5-5-12-7-21-7s-16 2-21 7Z"
        />
      </symbol>
      <symbol id="portrait-2" viewBox="0 0 100 100">
        <path
          className="portrait-hair"
          d="M30 26C14 26 7 46 10 72c2 14 8 22 14 26-3-16-2-36 6-54Z"
        />
        <path
          className="portrait-hair"
          d="M70 26c16 0 23 20 20 46-2 14-8 22-14 26 3-16 2-36-6-54Z"
        />
        <path className="portrait-hair" d="M27 44C25 20 37 10 50 10s25 10 23 34Z" />
        <Face />
        <path className="portrait-hair" d={JAGGED_BANGS} />
        <circle className="portrait-accent" cx="29" cy="27" r="3.5" />
        <circle className="portrait-accent" cx="71" cy="27" r="3.5" />
      </symbol>
      <symbol id="portrait-3" viewBox="0 0 100 100">
        <path
          className="portrait-hair"
          d="m29 46-10-12 10-4-8-14 15 3 2-14 11 9 8-11 5 14 15-6-5 16 11 3-12 16Z"
        />
        <Face />
        <path
          className="portrait-hair"
          d="m30 42 2-16 6 7 4-13 6 11 4-12 5 12 5-10 3 12 5-6v15c-6-8-13-11-20-11s-14 3-20 11Z"
        />
      </symbol>
    </svg>
  );
}
