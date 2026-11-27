import { Injectable } from '@angular/core';
import { digiDb } from '../cache/digi-db';
import { removeWhiteBackground } from './flood-fill';

const SPRITE_VERSION = 2;
const MAX_PARALLEL = 3;
/** Above this, the fill probably ate the Digimon itself (e.g. an all-white design). */
const MAX_REMOVED = 0.9;
/** Below this, the art is full-bleed (manga panels etc.) — show it framed instead. */
const MIN_REMOVED = 0.02;

/**
 * Turns DAPI artwork into transparent sprites (see {@link removeWhiteBackground}). Results are
 * persisted as blobs in IndexedDB and memoised as object URLs. Falls back to `null` (callers then
 * show the original image) when processing is impossible.
 */
@Injectable({ providedIn: 'root' })
export class SpriteService {
  private readonly memo = new Map<number, Promise<string | null>>();
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  /** Transparent sprite object URL for `id`, or null when unavailable. Never rejects. */
  sprite(id: number, sourceUrl: string): Promise<string | null> {
    let entry = this.memo.get(id);
    if (!entry) {
      entry = this.resolve(id, sourceUrl).catch(() => null);
      this.memo.set(id, entry);
    }
    return entry;
  }

  /** Warm the cache for a batch of sprites without awaiting. */
  prefetch(items: { id: number; image: string }[]): void {
    for (const item of items) void this.sprite(item.id, item.image);
  }

  async clear(): Promise<void> {
    this.memo.clear();
    await digiDb.sprites.clear().catch(() => undefined);
  }

  private async resolve(id: number, sourceUrl: string): Promise<string | null> {
    const cached = await digiDb.sprites.get(id).catch(() => undefined);
    if (cached && cached.v === SPRITE_VERSION) {
      return cached.blob ? URL.createObjectURL(cached.blob) : null;
    }
    await this.acquire();
    try {
      const blob = await this.process(sourceUrl);
      await digiDb.sprites.put({ id, v: SPRITE_VERSION, blob }).catch(() => undefined);
      return blob ? URL.createObjectURL(blob) : null;
    } finally {
      this.release();
    }
  }

  private async process(url: string): Promise<Blob | null> {
    if (typeof createImageBitmap !== 'function') return null;
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    const { width, height } = bitmap;
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const image = ctx.getImageData(0, 0, width, height);
    const { removedRatio } = removeWhiteBackground(image.data, width, height);
    if (removedRatio > MAX_REMOVED || removedRatio < MIN_REMOVED) return null;
    ctx.putImageData(image, 0, 0);
    return toBlob(canvas);
  }

  private acquire(): Promise<void> {
    if (this.active < MAX_PARALLEL) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push(() => (this.active++, resolve())));
  }

  private release(): void {
    this.active--;
    this.waiting.shift()?.();
  }
}

function makeCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toBlob(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
}
