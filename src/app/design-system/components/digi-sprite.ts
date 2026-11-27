import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { SpriteService } from '../../core/sprites/sprite.service';

export type SpriteMode = 'full' | 'silhouette' | 'pixel';

/**
 * Renders a Digimon as a transparent sprite (background removed client-side). Modes:
 * `full` (color), `silhouette` (black shape, for guessing games), `pixel` (blocky reveal, `pixels`
 * controls resolution). While processing, a soft shimmer orb is shown — never a white box.
 */
@Component({
  selector: 'digi-sprite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mode() === 'pixel') {
      <canvas #canvas class="sprite__img sprite__canvas" [attr.aria-label]="alt()" role="img"></canvas>
    } @else if (src(); as url) {
      <img
        class="sprite__img"
        [class.sprite__img--silhouette]="mode() === 'silhouette'"
        [class.sprite__img--card]="fallback()"
        [src]="url"
        [alt]="alt()"
        draggable="false"
        decoding="async"
        (error)="onError()"
      />
    } @else if (failed()) {
      <span class="sprite__unknown" aria-hidden="true">?</span>
    } @else {
      <span class="sprite__loading" aria-hidden="true"></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      place-items: center;
      width: var(--sprite-size, 96px);
      aspect-ratio: 1;
      flex-shrink: 0;
    }
    .sprite__img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      user-select: none;
      filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45));
      animation: sprite-in 320ms var(--ease-out) both;
    }
    .sprite__img--silhouette {
      filter: brightness(0) drop-shadow(0 0 12px var(--silhouette-glow, rgba(0, 229, 255, 0.55)));
    }
    .sprite__img--card {
      width: 86%;
      height: 86%;
      object-fit: cover;
      border-radius: 16%;
      background: #fff;
      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.18), 0 8px 20px rgba(0, 0, 0, 0.5);
      filter: none;
    }
    .sprite__canvas {
      image-rendering: pixelated;
      animation: none;
    }
    .sprite__loading {
      width: 55%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.25), transparent 60%),
        radial-gradient(circle, color-mix(in srgb, var(--color-primary-500) 30%, transparent), transparent 70%);
      animation: pulse-glow 1.1s ease-in-out infinite;
    }
    .sprite__unknown {
      font-family: var(--font-pixel);
      font-size: calc(var(--sprite-size, 96px) * 0.45);
      color: var(--text-soft);
    }
    @keyframes sprite-in {
      from {
        opacity: 0;
        transform: scale(0.92);
      }
    }
  `,
  host: {
    '[style.--sprite-size]': 'sizeCss()',
  },
})
export class DigiSprite {
  private readonly sprites = inject(SpriteService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  /** Dex id (cache key). */
  readonly dexId = input.required<number>();
  /** Original artwork URL. */
  readonly image = input.required<string>();
  readonly alt = input('');
  readonly mode = input<SpriteMode>('full');
  /** Rendered size: number → px, string → any CSS length. */
  readonly size = input<number | string>(96);
  /** Resolution for `pixel` mode (pixels per side). */
  readonly pixels = input(12);

  protected readonly processed = signal<string | null | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly sizeCss = computed(() => {
    const s = this.size();
    return typeof s === 'number' ? `${s}px` : s;
  });
  /** Original image used as a framed card because background removal was impossible. */
  protected readonly fallback = computed(() => this.processed() === null && this.mode() === 'full');
  protected readonly src = computed(() => {
    if (this.failed()) return null;
    const p = this.processed();
    if (p) return p;
    if (p === null && this.mode() === 'full') return this.image();
    return null;
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.dexId();
      const url = this.image();
      let alive = true;
      this.processed.set(undefined);
      this.failed.set(false);
      void this.sprites.sprite(id, url).then((result) => {
        if (!alive) return;
        this.processed.set(result);
        if (result === null && this.mode() !== 'full') this.failed.set(true);
      });
      onCleanup(() => (alive = false));
    });

    effect(() => {
      const el = this.canvas()?.nativeElement;
      const src = this.processed() ?? (this.processed() === null ? this.image() : null);
      const pixels = Math.max(2, Math.round(this.pixels()));
      if (!el || !src) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        el.width = pixels;
        el.height = pixels;
        const ctx = el.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.clearRect(0, 0, pixels, pixels);
        ctx.drawImage(img, 0, 0, pixels, pixels);
      };
      img.src = src;
    });
  }

  protected onError(): void {
    if (this.processed()) {
      this.processed.set(null);
    } else {
      this.failed.set(true);
    }
  }
}
