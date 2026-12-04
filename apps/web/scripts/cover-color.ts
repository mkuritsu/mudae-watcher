// Prints the stripe colour of each roll card cover given as a PNG (as downloaded from mudae.net):
// the primary colour of a dark Material "tonal spot" scheme seeded from the cover.
// Usage: vpx apps/web/scripts/cover-color.ts <cover.png>...
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { inflateSync } from "node:zlib";

import {
  DynamicScheme,
  Hct,
  Variant,
  hexFromArgb,
  sourceColorFromImageBytes,
} from "@material/material-color-utilities";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = new Map([
  [2, 3],
  [6, 4],
]);

function paeth(left: number, up: number, corner: number) {
  const estimate = left + up - corner;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toCorner = Math.abs(estimate - corner);
  if (toLeft <= toUp && toLeft <= toCorner) {
    return left;
  }
  return toUp <= toCorner ? up : corner;
}

// Only the 8-bit RGB and RGBA, non-interlaced PNGs that mudae.net serves.
function decodePng(file: Buffer) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error("Not a PNG");
  }
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Array<Buffer> = [];
  for (let offset = 8; offset < file.length;) {
    const length = file.readUInt32BE(offset);
    const type = file.toString("latin1", offset + 4, offset + 8);
    const body = file.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = CHANNELS.get(body.readUInt8(9)) ?? 0;
      if (body.readUInt8(8) !== 8 || channels === 0 || body.readUInt8(12) !== 0) {
        throw new Error("Unsupported PNG: expected 8-bit, non-interlaced RGB or RGBA");
      }
    } else if (type === "IDAT") {
      data.push(body);
    }
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const rgba = new Uint8ClampedArray(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start] ?? 0;
    const line = Uint8Array.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? (line[i - channels] ?? 0) : 0;
      const up = previous[i] ?? 0;
      const corner = i >= channels ? (previous[i - channels] ?? 0) : 0;
      const predictors = [0, left, up, (left + up) >> 1, paeth(left, up, corner)];
      line[i] = ((line[i] ?? 0) + (predictors[filter] ?? 0)) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 4; channel++) {
        rgba[(y * width + x) * 4 + channel] =
          channel < channels ? (line[x * channels + channel] ?? 0) : 0xff;
      }
    }
    previous = line;
  }
  return rgba;
}

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function stripeColor(rgba: Uint8ClampedArray) {
  // The quantizer seeds its clusters with Math.random, which would change the colour between runs.
  Math.random = seededRandom(42);
  // What SchemeTonalSpot does, whose typings point at a module path that nodenext cannot resolve.
  const scheme = new DynamicScheme({
    sourceColorHct: Hct.fromInt(sourceColorFromImageBytes(rgba)),
    variant: Variant.TONAL_SPOT,
    contrastLevel: 0,
    isDark: true,
  });
  return hexFromArgb(scheme.primary);
}

for (const path of process.argv.slice(2)) {
  process.stdout.write(`${basename(path, ".png")} ${stripeColor(decodePng(readFileSync(path)))}\n`);
}
