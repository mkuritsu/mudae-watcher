// One canvas pixel is about a CSS pixel, but always a whole number of screen pixels, or the
// dither would show a moiré pattern.
export function canvasGrid(width: number, height: number, devicePixelRatio: number) {
  const pixel = Math.max(1, Math.round(devicePixelRatio)) / devicePixelRatio;
  return {
    pixel,
    columns: Math.max(1, Math.ceil(width / pixel)),
    rows: Math.max(1, Math.ceil(height / pixel)),
  };
}
