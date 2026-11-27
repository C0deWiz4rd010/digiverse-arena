import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TIER_LABELS, rarityOf, type DexEntry } from '../../core/dex/dex-index';
import { DigiHoloCard, type HoloState } from './digi-holo-card';
import { DigiSprite } from './digi-sprite';

/** Collectible Digimon card: holo surface, sprite, number, name, stage and attribute. */
@Component({
  selector: 'digi-dex-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiHoloCard, DigiSprite],
  template: `
    <digi-holo-card [rarity]="rarity()" [attribute]="entry().attribute" [state]="state()" [tilt]="tilt()">
      <div class="card" [class.card--compact]="compact()">
        <div class="card__top">
          <span class="card__no">#{{ entry().id.toString().padStart(4, '0') }}</span>
          @if (badge()) {
            <span class="card__badge">{{ badge() }}</span>
          }
        </div>
        <div class="card__art">
          <span class="card__halo" aria-hidden="true"></span>
          <digi-sprite
            [dexId]="entry().id"
            [image]="entry().image"
            [alt]="revealed() ? entry().name : 'Unknown Digimon'"
            [mode]="revealed() ? 'full' : 'silhouette'"
            [size]="compact() ? '72%' : '78%'"
          />
        </div>
        <div class="card__info">
          <strong class="card__name">{{ revealed() ? entry().name : '???' }}</strong>
          @if (!compact()) {
            <span class="card__meta">
              <span class="card__stage">{{ stage() }}</span>
              @if (revealed()) {
                <span class="card__attr" [attr.data-attr]="entry().attribute">{{ entry().attribute }}</span>
              }
            </span>
          }
          <ng-content />
        </div>
      </div>
    </digi-holo-card>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: var(--space-2) var(--space-3) var(--space-3);
    }
    .card__top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: var(--font-pixel);
      font-size: 0.6rem;
      color: var(--text-soft);
      letter-spacing: 0.08em;
    }
    .card__badge {
      padding: 1px 6px;
      border-radius: var(--radius-pill);
      background: var(--color-accent-500);
      color: #1b1200;
      font-weight: 700;
    }
    .card__art {
      position: relative;
      display: grid;
      place-items: center;
      aspect-ratio: 1;
    }
    .card__halo {
      position: absolute;
      inset: 14%;
      border-radius: 50%;
      background: radial-gradient(circle, color-mix(in srgb, var(--ac, #fff) 26%, transparent), transparent 70%);
    }
    .card__art digi-sprite {
      position: relative;
      transition: transform var(--dur-med) var(--ease-spring);
    }
    :host(:hover) .card__art digi-sprite {
      transform: translateY(-4px) scale(1.04);
    }
    .card__info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .card__name {
      font-family: var(--font-display);
      font-size: var(--text-sm);
      line-height: 1.2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .card--compact .card__name {
      font-size: var(--text-xs);
      text-align: center;
    }
    .card__meta {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
    .card__attr {
      font-weight: 700;
      color: var(--color-unknown);
    }
    .card__attr[data-attr='Vaccine'] { color: var(--color-vaccine); }
    .card__attr[data-attr='Virus'] { color: var(--color-virus); }
    .card__attr[data-attr='Data'] { color: var(--color-data); }
    .card__attr[data-attr='Free'] { color: var(--color-free); }
    .card__attr[data-attr='Variable'] { color: var(--color-variable); }
  `,
})
export class DexCard {
  readonly entry = input.required<DexEntry>();
  readonly state = input<HoloState>('owned');
  readonly spoilers = input(false);
  readonly compact = input(false);
  readonly badge = input('');
  readonly tilt = input(10);

  protected readonly rarity = computed(() => rarityOf(this.entry()));
  protected readonly revealed = computed(() => this.state() !== 'unknown' || this.spoilers());
  protected readonly stage = computed(() =>
    this.entry().level ? `${this.entry().level} · ${TIER_LABELS[this.entry().tier]}` : 'Unknown stage',
  );
}
