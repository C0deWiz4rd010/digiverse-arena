import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import type { DexEntry } from '../../../core/dex/dex-index';
import { SoundService } from '../../../core/feedback/sound.service';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import { clashPairs } from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

/** Year Clash: pick the Digimon that debuted first. One mistake ends the run. */
@Component({
  selector: 'app-clash-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="cab-hud">
      <span>STREAK <strong>{{ streak() }}</strong></span>
      <span>Which debuted <strong>first</strong>?</span>
    </div>
    @if (pair(); as p) {
      <div class="duel">
        @for (e of p; track e.id; let i = $index) {
          <button
            class="side"
            type="button"
            [disabled]="revealed()"
            [class.side--win]="revealed() && e.id === earlier()?.id"
            [class.side--lose]="revealed() && e.id !== earlier()?.id"
            (click)="pick(e)"
          >
            <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" size="min(34vw, 170px)" />
            <strong>{{ e.name }}</strong>
            <span class="year">{{ revealed() ? e.year : '????' }}</span>
          </button>
          @if (i === 0) {
            <span class="vs" aria-hidden="true">VS</span>
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .duel {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: var(--space-2);
    }
    .vs {
      font-family: var(--font-pixel);
      font-size: 1.2rem;
      color: var(--color-accent-500);
      text-shadow: 0 0 14px var(--color-accent-500);
    }
    .side {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-4) var(--space-2);
      border-radius: var(--radius-lg);
      border: 2px solid rgba(255, 255, 255, 0.14);
      background: radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--cab) 22%, transparent), transparent 70%), #0b1224;
      color: #fff;
      cursor: pointer;
      transition: transform var(--dur-med) var(--ease-spring);
    }
    .side:hover:not(:disabled) {
      transform: translateY(-4px);
      border-color: var(--cab);
    }
    .side strong {
      font-family: var(--font-display);
      text-align: center;
    }
    .year {
      font-family: var(--font-pixel);
      font-size: 1.3rem;
      color: var(--text-muted);
    }
    .side--win {
      border-color: var(--color-success-500);
      box-shadow: 0 0 30px -10px var(--color-success-500);
    }
    .side--win .year {
      color: var(--color-success-500);
    }
    .side--lose {
      opacity: 0.55;
    }
  `,
})
export class ClashGame {
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);

  readonly seed = input.required<number>();
  readonly finished = output<GameResult>();

  protected readonly index = signal(0);
  protected readonly streak = signal(0);
  protected readonly revealed = signal(false);
  private readonly seen: number[] = [];

  protected readonly pairs = computed(() => {
    const index = this.dex.index();
    return index ? clashPairs(index, this.seed()) : [];
  });
  protected readonly pair = computed<[DexEntry, DexEntry] | null>(() => this.pairs()[this.index()] ?? null);
  protected readonly earlier = computed(() => {
    const p = this.pair();
    return p ? (p[0].year < p[1].year ? p[0] : p[1]) : null;
  });

  protected pick(e: DexEntry): void {
    const p = this.pair();
    if (!p || this.revealed()) return;
    this.revealed.set(true);
    for (const x of p) if (this.seen.length < 6 && !this.seen.includes(x.id)) this.seen.push(x.id);
    if (e.id === this.earlier()?.id) {
      this.streak.update((s) => s + 1);
      this.sound.play('success');
      setTimeout(() => {
        if (this.index() + 1 >= this.pairs().length) return this.end();
        this.index.update((i) => i + 1);
        this.revealed.set(false);
      }, 900);
    } else {
      this.sound.play('error');
      setTimeout(() => this.end(), 1300);
    }
  }

  private end(): void {
    this.finished.emit({
      score: this.streak() * 45,
      won: this.streak() >= 5,
      featured: this.seen,
      summary: `Streak of ${this.streak()}`,
    });
  }
}
