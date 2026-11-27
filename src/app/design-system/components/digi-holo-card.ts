import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import type { AttributeName, Rarity } from '../../core/dex/dex-index';

export type HoloState = 'owned' | 'seen' | 'unknown';

/**
 * Premium trading-card surface: pointer/touch tilt, attribute-tinted holographic foil, glare and
 * a rarity frame. Project any content inside. Tilt and foil respect motion/fx settings via CSS.
 */
@Component({
  selector: 'digi-holo-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="holo" [attr.data-rarity]="rarity()" [attr.data-state]="state()" [attr.data-attr]="attribute()">
      <div class="holo__frame"></div>
      <div class="holo__content"><ng-content /></div>
      @if (state() === 'owned') {
        <div class="holo__foil" aria-hidden="true"></div>
      }
      <div class="holo__glare" aria-hidden="true"></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      perspective: 900px;
      --rx: 0deg;
      --ry: 0deg;
      --mx: 50%;
      --my: 50%;
      --hover: 0;
    }
    .holo {
      --rc: var(--rarity-common);
      --ac: var(--color-unknown);
      position: relative;
      height: 100%;
      border-radius: var(--radius-lg);
      transform: rotateX(var(--rx)) rotateY(var(--ry)) translateZ(0);
      transform-style: preserve-3d;
      transition:
        transform 420ms var(--ease-out),
        box-shadow 420ms var(--ease-out);
      background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--ac) 22%, transparent), transparent 60%),
        linear-gradient(170deg, var(--color-bg-700), var(--color-bg-900) 70%);
      box-shadow:
        var(--shadow-card),
        0 0 0 1px color-mix(in srgb, var(--rc) 30%, transparent);
      overflow: hidden;
      isolation: isolate;
    }
    :host(:hover) .holo {
      transition-duration: 120ms;
      box-shadow:
        var(--shadow-pop),
        0 0 0 1px color-mix(in srgb, var(--rc) 60%, transparent),
        0 0 36px -10px var(--rc);
    }
    .holo__frame {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      padding: 1.5px;
      background: linear-gradient(140deg, var(--rc), transparent 35%, transparent 65%, var(--rc));
      -webkit-mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
      opacity: 0.8;
      pointer-events: none;
      z-index: 2;
    }
    .holo__content {
      position: relative;
      height: 100%;
      z-index: 1;
    }
    .holo__foil {
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      mix-blend-mode: color-dodge;
      opacity: calc(0.18 + var(--hover) * 0.35);
      background:
        repeating-linear-gradient(
          115deg,
          transparent 0 6%,
          color-mix(in srgb, var(--ac) 70%, white) 10%,
          #ff7ad9 14%,
          #7af7ff 18%,
          transparent 24% 30%
        );
      background-size: 220% 220%;
      background-position: var(--mx) var(--my);
      transition: opacity 300ms ease;
    }
    .holo__glare {
      position: absolute;
      inset: 0;
      z-index: 4;
      pointer-events: none;
      border-radius: inherit;
      background: radial-gradient(
        circle at var(--mx) var(--my),
        rgba(255, 255, 255, calc(var(--hover) * 0.28)),
        transparent 55%
      );
    }
    .holo[data-state='seen'] {
      filter: saturate(0.55);
    }
    .holo[data-state='unknown'] {
      background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.025) 0 8px, transparent 8px 16px),
        var(--color-bg-900);
      box-shadow: inset 0 0 0 1px var(--border-soft);
    }
    .holo[data-state='unknown'] .holo__frame {
      opacity: 0.25;
    }
    .holo[data-rarity='uncommon'] { --rc: var(--rarity-uncommon); }
    .holo[data-rarity='rare'] { --rc: var(--rarity-rare); }
    .holo[data-rarity='epic'] { --rc: var(--rarity-epic); }
    .holo[data-rarity='legendary'] { --rc: var(--rarity-legendary); }
    .holo[data-rarity='mythic'] { --rc: var(--rarity-mythic); }
    .holo[data-attr='Vaccine'] { --ac: var(--color-vaccine); }
    .holo[data-attr='Virus'] { --ac: var(--color-virus); }
    .holo[data-attr='Data'] { --ac: var(--color-data); }
    .holo[data-attr='Free'] { --ac: var(--color-free); }
    .holo[data-attr='Variable'] { --ac: var(--color-variable); }
    :host-context([data-motion='off']) .holo,
    :host-context([data-fx='lite']) .holo {
      transform: none !important;
    }
    :host-context([data-fx='lite']) .holo__foil {
      display: none;
    }
  `,
  host: {
    '(pointermove)': 'onMove($event)',
    '(pointerleave)': 'reset()',
    '(pointercancel)': 'reset()',
  },
})
export class DigiHoloCard {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly rarity = input<Rarity>('common');
  readonly attribute = input<AttributeName>('Unknown');
  readonly state = input<HoloState>('owned');
  /** Max tilt in degrees. 0 disables tilt. */
  readonly tilt = input(10);

  protected onMove(event: PointerEvent): void {
    const max = this.tilt();
    if (!max) return;
    const el = this.host.nativeElement;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    el.style.setProperty('--ry', `${(px - 0.5) * max * 2}deg`);
    el.style.setProperty('--rx', `${(0.5 - py) * max * 2}deg`);
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
    el.style.setProperty('--hover', '1');
  }

  protected reset(): void {
    const el = this.host.nativeElement;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--hover', '0');
  }
}
