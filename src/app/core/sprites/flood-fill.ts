/**
 * Background removal for DAPI artwork (RGB PNGs on white). Flood-fills near-white pixels that are
 * connected to the image border, so white *inside* a Digimon (eyes, claws enclosed by black
 * outlines) survives. A second pass feathers the light anti-aliasing fringe next to removed
 * pixels so sprites sit cleanly on dark backgrounds.
 */

export interface FloodFillResult {
  /** Fraction (0..1) of pixels made transparent. */
  removedRatio: number;
}

export interface FloodFillOptions {
  /** Max distance from pure white (per channel) that still counts as background. */
  tolerance?: number;
  /** Lightness threshold for fringe feathering (0..255). */
  fringe?: number;
}

export function removeWhiteBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: FloodFillOptions = {},
): FloodFillResult {
  const tolerance = options.tolerance ?? 22;
  const fringe = options.fringe ?? 170;
  const threshold = 255 - tolerance;
  const total = width * height;
  const removed = new Uint8Array(total);
  const stack = new Int32Array(total);
  let sp = 0;

  const isBackground = (p: number): boolean => {
    const o = p * 4;
    return data[o + 3] < 16 || (data[o] >= threshold && data[o + 1] >= threshold && data[o + 2] >= threshold);
  };
  const seed = (p: number): void => {
    if (!removed[p] && isBackground(p)) {
      removed[p] = 1;
      stack[sp++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }

  while (sp > 0) {
    const p = stack[--sp];
    const x = p % width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (p >= width) seed(p - width);
    if (p < total - width) seed(p + width);
  }

  let count = 0;
  for (let p = 0; p < total; p++) {
    if (removed[p]) {
      data[p * 4 + 3] = 0;
      count++;
    }
  }

  // Feather: light pixels touching the removed region become partially transparent.
  for (let p = 0; p < total; p++) {
    if (removed[p]) continue;
    const x = p % width;
    const touches =
      (x > 0 && removed[p - 1]) ||
      (x < width - 1 && removed[p + 1]) ||
      (p >= width && removed[p - width]) ||
      (p < total - width && removed[p + width]);
    if (!touches) continue;
    const o = p * 4;
    const light = Math.min(data[o], data[o + 1], data[o + 2]);
    if (light > fringe) {
      const alpha = 1 - (light - fringe) / (255 - fringe);
      data[o + 3] = Math.round(data[o + 3] * Math.max(0.15, alpha));
    }
  }

  return { removedRatio: count / total };
}
