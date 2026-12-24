# Website design guide (`apps/web`)

The design direction for every screen of the website: how it should look, move and feel, and why.
It is distilled from the landing page, which was designed and refined with the project owner. Its
components are not meant to be reused elsewhere, but the choices behind them are. Mechanics (the CSP,
routing, the intro's internals, tests) are in the root `AGENTS.md`.

When something you want to do conflicts with this guide, follow the guide or ask first. When a screen
needs something the guide does not cover, extend these choices instead of inventing a new style.

## What matters

These came up again and again while reviewing the landing page. Weigh every UI decision against them.

- **Animation that means something.** Every animation has a job: it explains, guides attention or
  gives feedback ("use tasteful animations that make sense"). Nothing moves just to be busy, and
  nothing loops for decoration (the app's backdrop aside).
- **Authenticity.** This is a Mudae site, so use the real thing: Mudae's own claim, wish and kakera
  icons, real character covers from mudae.net, real character and series names. Generic or drawn
  stand-ins were replaced as soon as the real assets were available.
- **No glitches, however small.** Sub-pixel shifts when an animation ends, jagged edges on rotated
  content, images or colours that change slightly, elements popping in instead of easing: all were
  noticed and had to be fixed. Polish is part of the design, not an afterthought.
- **Smoothness.** A lag spike when the user acts is a bug. Interactions stay at frame rate on an
  ordinary laptop.
- **Variety and life.** Avoid visible repetition (the same character twice on screen) and let
  decorative content change between visits.
- **Rewarding, optional interaction.** The page responds to the mouse (colour around the cursor,
  cards lifting on hover), but nothing depends on it and touch users miss nothing essential.
- **Keep what was approved.** When extending a feature, do not change its size, colour, opacity or
  timing as a side effect. If a change must alter something already visible, say so explicitly.
- **Derived, not hand-tuned.** Values that depend on content (such as a colour taken from an image)
  come from a reproducible algorithm rather than a hand-picked table, so new content gets them for
  free and consistently.
- **Restraint.** Few elements, one clear action, generous space. The landing page shows only a logo,
  a title, one line of description and one button over a decorative background.

## Visual identity

The palette, the snow and the brass come from the logo (`src/assets/logo-large.jpg`): a midnight-blue
scene with a magnifying glass. Mudae's own emoji supply the only other colours.

### Colour

Every colour is a token on `:root` in `src/styles.css`. Use the tokens, and add a new token rather than
a one-off value in a component.

- **Dark and light**, following the system unless Settings says otherwise. Every colour token is
  `light-dark(light, dark)`: change both sides and look at both. Dark is a deep midnight blue (`--bg`), light a pale
  morning blue, each lit by large, soft, blurred glows (blue and violet), never by hard shapes or flat panels.
  The landing page is always dark, and so is what sits on character art (`color-scheme: dark` on the card).
- **`--tint` and `--shade`**, mixed with `transparent`, make overlays and shadows that suit both themes. Never write white or
  black ones for the interface.
- **Surfaces are a translucent `--tint`** over the background (`--surface` 3.5%, `--surface-hover` 6.5%),
  so they pick up the glow behind them. Borders are hairlines of the same, at 7–20%.
  Not on logged-in pages: `.app__page` makes `--surface` and `--surface-hover` nearly solid, so the magic circle
  never shows through what is read, and text straight on the backdrop gets a halo of `--bg`.
- **Three text levels:** `--text` for content, `--text-muted` for descriptions and secondary text,
  `--text-faint` for metadata. Do not invent more greys.
- **One accent: brass** (`--accent`, from the magnifying glass; `--accent-ink` for text and icons, since brass is too pale to
  read on light). Use it for emphasis, focus rings and
  highlights, sparingly. Do not introduce a second accent colour.
- **Gameplay colours carry meaning:** `--claim` (red-pink, matching the 💖 icon), `--wish` (orange,
  matching ⭐) and `--kakera` (periwinkle, matching the crystal). Use them only for those concepts,
  next to (or instead of) the matching icon, and colour the related text, borders and glow to match.
- **Brand colours stay with their brand:** Discord blurple is only for Discord actions.
- **Glows take the element's own colour:** a Discord button casts a blurple glow, a wish highlight an
  orange one.
- **Colour is a reveal.** Desaturate what is in the background or not yet in focus, and let colour
  mark what matters or what the user is looking at. On the landing page the decorative wall is
  grayscale and faded, and colour shows only under the magnifying glass and around the cursor.
- **Content colours come from the content.** A colour tied to an image is derived from it with
  Material's tonal-spot scheme (the dark scheme's primary: light and moderately saturated), so many
  of them sit together without clashing. `scripts/cover-color.ts` does this for character covers.

### Typography

Both fonts are self-hosted (`@fontsource/*`, imported in `src/main.tsx`).

- **Dela Gothic One** (`--font-display`) for the brand, headlines and page titles: chunky, playful,
  unmistakable. It has a single weight, so always `font-weight: 400`. Use tight leading for large
  sizes (about 1.05–1.15) and a hair of negative tracking.
- **M PLUS Rounded 1c** (`--font`) for everything else; its rounded shapes match the friendly tone.
  500 for body copy that needs presence, 600 for UI labels and buttons, 800 for names, numbers and
  short emphatic labels.
- **Fluid sizes:** use `clamp()` so type scales with the viewport (the landing headline goes from
  2.25rem to 4.75rem). Body text is 15px with a 1.5 line height.
- **Short measures:** `text-wrap: balance` on headings and short paragraphs; descriptions around
  `30ch`.
- **Numbers that matter** (kakera, counts) are bold and sit next to their icon.
- **Typographic apostrophes** (`’`) in all text.

### Shape, depth and texture

- **Rounded and soft.** Radii come from tokens (`--radius-sm` 8px, `--radius` 14px, `--radius-lg`
  22px); buttons, chips and labels are full pills.
- **Depth through light.** Long, soft, negatively spread shadows (`--shadow`), coloured glows and inset
  1px white hairlines; no hard drop shadows or thick borders.
- **Featured images get a frame:** the logo sits in a hairline ring with a soft brass halo and a glow
  beneath it.
- **Subtle texture:** the background carries a faint snowfall of 1–1.5px dots, as in the logo. Texture
  stays at the edge of perception.
- **The app's own backdrop:** logged-in pages sit over a pixel-art summoning circle, with a kakera crystal floating above it,
  ordered-dithered in 3px squares: violet on midnight blue, or on paper by day. It is the one decoration that loops, and slowly:
  light goes round the circle, the crystal bobs and a few motes rise. It dissolves in over the loading page's plain background,
  square by square in dither order, and so does a change of theme. Only the backdrop dithers; the interface eases its colours.
  The sidebar blurs it slightly (`backdrop-filter`), so its text stays easy to read.
- **Scale as a unit.** A component shown at many sizes is sized in `em` from a single size variable,
  so it scales as a whole instead of having each property tuned per breakpoint.

## Layout and composition

- **One idea per screen**, centred or in a single clear column, with generous spacing.
- **One primary action per view**, visually dominant. Secondary actions are quiet (ghost buttons).
- **Backgrounds can be content.** The landing page's background is a tilted, offset wall of Mudae
  rolls: it says what the product is about without words. Decoration of this kind must never compete
  with the foreground: mask or fade it where the text sits, keep it desaturated and keep it behind.
- **Avoid rigid grids for decoration.** A slight rotation, offset columns and waves read as texture;
  a straight grid reads as layout.
- **Responsive by construction:** fluid sizes with `clamp()`. On small screens remove decoration
  rather than shrinking everything. Keep 16px side gutters and never scroll horizontally.

## Motion

### Principles

- **Tell a story in order.** Elements enter in reading and narrative order. The landing intro is the
  example: the logo arrives, Mudae rolls fill the screen, the title comes into focus, a magnifying
  glass (the product: watching) explores and reveals a claim, a wish and kakera, then the description
  and the call to action arrive.
- **Choreograph groups.** Many items enter in waves rippling out from the focal point, not all at
  once and not randomly.
- **Physical, not mechanical.** Moving things follow arcs, lean into their motion, lift while
  travelling and press down when they act; a "click" is a short dip with a ripple and a reaction from
  what was clicked. Prefer weight and follow-through to linear tweens.
- **Personality from meaning.** When something represents a concept, its motion should too: on the
  landing page the claim heart pops with a bounce, the wish star spins in and the kakera crystal drops
  and squashes.
- **Text arrives gently:** coming into focus from a blur, wiping in with a soft mask, or rising a few
  pixels while fading in. A single sheen can draw the eye to the main action once; nothing loops.
- **Timing:** micro-interactions 150–220ms, entrances 300–900ms. A long intro (the landing page's is
  about 10 seconds) is acceptable only when it is skippable and tells the product's story.
- **Easing:** `--ease` (`cubic-bezier(0.2, 0.7, 0.2, 1)`) for almost everything; a gentle overshoot
  (`cubic-bezier(0.34, 1.4, 0.64, 1)`) for things that should feel springy, such as a button arriving.
- **The last frame is the page.** Every animation ends exactly on the settled styles, so finishing,
  skipping or fast-forwarding never makes anything jump.

### Respecting the visitor

- **Play once.** An intro plays once per page load, not again on client-side navigation.
- **`prefers-reduced-motion`** turns intros off and collapses transitions to an instant.
- **Skippable, but deliberately.** Skip on a click or Space only; other keys must not skip it
  (keyboard users may be tabbing to the button). Show a quiet "Skip" button while it plays.
- **Fast-forward, don't cut.** Skipping eases whatever is moving to its final state in about half a
  second, keeping the story's order in a compressed stagger, instead of jumping to the end.
- **Adapt, don't abort.** If the viewport changes mid-animation, re-plan from fresh measurements
  rather than skipping.

## Interaction

- **Mouse affordances enrich, never gate.** Effects that follow the cursor or react to hover are a
  bonus for mouse users; touch users get the same content without them.
- **Hover feedback is a small lift** (around a 6% scale over about 200ms), never a jump, and it must
  stay consistent everywhere the same item is drawn.
- **Decoration is not text.** Decorative surfaces are not selectable, keep the default cursor and
  their images cannot be dragged, so the cursor never turns into a text caret over decoration.
- **Buttons are pills** with 150ms transitions: hover deepens the background or the glow, `:active`
  nudges them down 1px. Disabled buttons fade and show a progress cursor.
- **Focus is always visible:** a 2px brass ring (`--accent-ring`) with a 2px offset on
  `:focus-visible`.

## Imagery and content

- **Real assets first:** Mudae's emoji for claim, wish and kakera, real covers from mudae.net, the
  real logo. If a real asset exists, do not draw a substitute.
- **Bespoke illustration matches the logo.** When something has to be drawn (the magnifying glass),
  take its shapes and colours from the logo.
- **Self-host images** as AVIF (or WebP), sized for their largest display size. Do not hotlink; the
  CSP only allows images from the site, `data:` and Discord's CDN.
- **Keep the voice Mudae's:** names and series as Mudae writes them (shortened when they are long),
  kakera values and owners as Mudae shows them.
- **Copy is short and plain:** a headline, at most one sentence of description, a clear action
  ("Continue with Discord").

## Craft: rendering quality and performance

- **Animate only compositor-friendly properties:** `transform`, `opacity`, the individual
  `translate`/`scale`/`rotate` properties, and registered custom properties (`@property`) when a value
  must interpolate. Never animate layout.
- **Keep compositing stable.** Chrome draws animating elements on GPU layers snapped to whole pixels.
  If those layers disappear when an animation ends, everything is redrawn a fraction of a pixel off and
  rotated edges turn jagged. Keep finished animations applied, and give rotated or hoverable content a
  layer of its own (`will-change`) so it looks identical before, during and after motion.
- **Duplicated drawings stay aligned.** When content is drawn more than once (a magnified or recoloured
  copy), move the copies only with `translate`, drive per-frame values through non-inheriting
  registered custom properties, and apply any state, such as hover, to every copy.
- **Respect the frame budget:** throttle pointer work to one `requestAnimationFrame`, read all styles
  before writing any, and keep expensive filters (blur) off large or moving areas.
- **CSS conventions:** all styles in `src/styles.css`, with design tokens on `:root` and BEM-like class
  names. No inline `style` attributes (blocked by the CSP); runtime values reach CSS as custom
  properties set with `element.style.setProperty`.

## Accessibility

- Decorative copies and layers are `aria-hidden`, and `inert` when they contain anything focusable.
- One `h1` per page. When a heading is split into styled pieces, give screen readers the whole text in
  a `.visually-hidden` element and hide the pieces.
- Errors are announced (`role="alert"`) and use `--danger` on `--danger-soft`.
- Text meets contrast on `--bg`: use `--text` or `--text-muted` for anything that must be read, and
  keep `--text-faint` for metadata.
- Motion respects `prefers-reduced-motion`; interactive elements show `:focus-visible`.

## Lessons from review

Tried on the landing page and rejected or corrected, so they are not tried again:

| Tried                                                     | What the owner wanted instead                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| Drawn placeholder portraits                               | The real covers from mudae.net.                                    |
| The same characters repeated across the screen            | Every character once, rearranged on every visit.                   |
| Hiding content behind blurry low-resolution images        | Grayscale for "hidden", colour for "revealed".                     |
| Hand-picked colours                                       | An algorithm (Material tonal spot) applied to the content.         |
| Changing an approved effect's look while adding a feature | The approved look kept exactly; only the new feature added.        |
| A skip that cuts to the end, triggered by any key         | A fast-forward, triggered only by a click or Space.                |
| Skipping the animation when the window is resized         | Re-planning it and continuing.                                     |
| Removing animations once they finish                      | Keeping them applied, so nothing shifts by a sub-pixel at the end. |
| A generic magnifying glass                                | One drawn to match the glass in the logo.                          |

## Checking a visual change

`vp run ready` proves the code, not the design. For visual work also:

- Look at it in a browser at laptop size (1280×800) and at phone width.
- Exercise every state: first paint, the whole animation, skipping early and late, resizing midway,
  the settled page, hover and any cursor effects.
- To prove an animation ends seamlessly, compare screenshots of its last frame and the settled page
  pixel by pixel; a sub-pixel shift is invisible in a single screenshot. Screenshots are too slow to
  catch short moments, so temporarily lengthen the timing (and revert it) or pause the animations on
  their last frame.
- Profile interactions; a frame over budget is a bug.
