import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STAT_LABELS, type CombatStats } from '../../game/model/stats';

const KEYS: (keyof CombatStats)[] = ['hp', 'atk', 'def', 'spd', 'spi'];
const R = 80;

/** Animated SVG pentagon radar for combat stats, with an optional comparison overlay. */
@Component({
  selector: 'digi-stat-radar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-120 -110 240 225" role="img" [attr.aria-label]="label()">
      @for (ring of rings; track ring) {
        <polygon class="ring" [attr.points]="ringPoints(ring)" />
      }
      @for (axis of axes(); track axis.key) {
        <line class="axis" x1="0" y1="0" [attr.x2]="axis.x" [attr.y2]="axis.y" />
        <text class="lbl" [attr.x]="axis.lx" [attr.y]="axis.ly" text-anchor="middle" dominant-baseline="middle">
          {{ axis.label }}
        </text>
        <text class="val" [attr.x]="axis.lx" [attr.y]="axis.ly + 12" text-anchor="middle" dominant-baseline="middle">
          {{ axis.value }}
        </text>
      }
      @if (compare(); as c) {
        <polygon class="shape shape--compare" [attr.points]="shape(c)" />
      }
      <polygon class="shape" [attr.points]="shape(stats())" />
      @for (p of dots(); track $index) {
        <circle class="dot" [attr.cx]="p[0]" [attr.cy]="p[1]" r="3" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 300px;
      --radar: var(--color-primary-500);
      --radar-compare: var(--color-accent-500);
    }
    svg {
      width: 100%;
      overflow: visible;
    }
    .ring {
      fill: none;
      stroke: var(--border-soft);
    }
    .axis {
      stroke: var(--border-soft);
    }
    .lbl {
      fill: var(--text-muted);
      font-family: var(--font-pixel);
      font-size: 8px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .val {
      fill: var(--text-main);
      font-family: var(--font-display);
      font-size: 10px;
      font-weight: 700;
    }
    .shape {
      fill: color-mix(in srgb, var(--radar) 28%, transparent);
      stroke: var(--radar);
      stroke-width: 2;
      stroke-linejoin: round;
      filter: drop-shadow(0 0 8px var(--radar));
      transform-origin: 0 0;
      animation: radar-in 700ms var(--ease-spring) both;
    }
    .shape--compare {
      fill: color-mix(in srgb, var(--radar-compare) 18%, transparent);
      stroke: var(--radar-compare);
      stroke-dasharray: 4 3;
      filter: none;
    }
    .dot {
      fill: #fff;
    }
    @keyframes radar-in {
      from {
        transform: scale(0.2);
        opacity: 0;
      }
    }
  `,
})
export class DigiStatRadar {
  readonly stats = input.required<CombatStats>();
  readonly compare = input<CombatStats | null>(null);
  /** Value mapped to the outer ring. */
  readonly max = input(0);

  protected readonly rings = [0.25, 0.5, 0.75, 1];

  private readonly scaleMax = computed(() => {
    if (this.max()) return this.max();
    const all = [this.stats(), this.compare()].filter((s): s is CombatStats => !!s);
    return Math.max(60, ...all.flatMap((s) => KEYS.map((k) => norm(s, k)))) * 1.05;
  });

  protected readonly axes = computed(() =>
    KEYS.map((key, i) => {
      const [x, y] = polar(i, R);
      const [lx, ly] = polar(i, R + 22);
      return { key, x, y, lx, ly, label: STAT_LABELS[key], value: this.stats()[key] };
    }),
  );

  protected readonly dots = computed(() => this.points(this.stats()));
  protected readonly label = computed(() =>
    KEYS.map((k) => `${STAT_LABELS[k]} ${this.stats()[k]}`).join(', '),
  );

  protected ringPoints(f: number): string {
    return KEYS.map((_, i) => polar(i, R * f).join(',')).join(' ');
  }

  protected shape(stats: CombatStats): string {
    return this.points(stats)
      .map((p) => p.join(','))
      .join(' ');
  }

  private points(stats: CombatStats): [number, number][] {
    const max = this.scaleMax();
    return KEYS.map((k, i) => polar(i, Math.max(0.06, Math.min(1, norm(stats, k) / max)) * R));
  }
}

/** HP is on a larger scale — normalise so all axes compare fairly. */
function norm(stats: CombatStats, key: keyof CombatStats): number {
  return key === 'hp' ? stats.hp / 2.6 : stats[key];
}

function polar(i: number, r: number): [number, number] {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / KEYS.length;
  return [Math.round(Math.cos(a) * r * 10) / 10, Math.round(Math.sin(a) * r * 10) / 10];
}
