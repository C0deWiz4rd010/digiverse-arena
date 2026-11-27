import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import type { DexEntry } from '../../../core/dex/dex-index';
import { mulberry32 } from '../../../core/utils/seed';
import { SoundService } from '../../../core/feedback/sound.service';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import { lineupRounds } from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

const TOTAL_MS = 75_000;

/** Evolution Line-Up: tap Digimon from earliest to latest stage. */
@Component({
  selector: 'app-lineup-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="cab-hud">
      <span>LINE <strong>{{ index() + 1 }}</strong>/{{ lines().length }}</span>
      <span>SCORE <strong>{{ score() }}</strong></span>
    </div>
    <div class="cab-timer"><span [style.width.%]="timePct()"></span></div>

    <div class="slots">
      @for (slot of slotsView(); track $index) {
        <div class="slot" [class.slot--filled]="!!slot">
          @if (slot) {
            <digi-sprite [dexId]="slot.id" [image]="slot.image" [alt]="slot.name" [size]="64" />
            <small>{{ slot.name }}</small>
          } @else {
            <span>{{ $index + 1 }}</span>
          }
        </div>
        @if (!$last) {
          <span class="arrow" aria-hidden="true">→</span>
        }
      }
    </div>

    <div class="pool" [class.pool--shake]="wrong()">
      @for (e of shuffled(); track e.id) {
        <button class="pick" type="button" [disabled]="placed().includes(e.id)" (click)="pick(e)">
          <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" [size]="72" />
          <span>{{ e.name }}</span>
        </button>
      }
    </div>
    <p class="hint">Earliest stage first. Mistakes cost 3 seconds.</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .slots {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-1);
      flex-wrap: wrap;
      min-height: 110px;
      padding: var(--space-3);
      border-radius: var(--radius-lg);
      background: #070b17;
      border: 2px solid color-mix(in srgb, var(--cab) 35%, transparent);
    }
    .slot {
      display: grid;
      place-items: center;
      width: 78px;
      min-height: 92px;
      border-radius: var(--radius-md);
      border: 2px dashed rgba(255, 255, 255, 0.15);
      font-family: var(--font-pixel);
      color: var(--text-soft);
      text-align: center;
    }
    .slot small {
      font-family: var(--font-body);
      font-size: 0.6rem;
      color: var(--text-main);
    }
    .slot--filled {
      border-style: solid;
      border-color: var(--color-success-500);
      animation: pop-in 0.3s var(--ease-spring);
    }
    .arrow {
      color: var(--text-soft);
    }
    .pool {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
      gap: var(--space-2);
    }
    .pool--shake {
      animation: wrong-shake 0.3s linear;
    }
    .pick {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: var(--space-2);
      border-radius: var(--radius-md);
      border: 2px solid rgba(255, 255, 255, 0.14);
      background: linear-gradient(160deg, #18264a, #0e1730);
      color: #fff;
      font-size: var(--text-xs);
      font-weight: 600;
      cursor: pointer;
    }
    .pick:disabled {
      opacity: 0.25;
    }
    .hint {
      margin: 0;
      text-align: center;
      color: var(--text-soft);
      font-size: var(--text-xs);
    }
  `,
})
export class LineupGame implements OnDestroy {
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);

  readonly seed = input.required<number>();
  readonly finished = output<GameResult>();

  protected readonly index = signal(0);
  protected readonly placed = signal<number[]>([]);
  protected readonly score = signal(0);
  protected readonly wrong = signal(false);
  protected readonly penalty = signal(0);
  protected readonly now = signal(0);
  private readonly start = performance.now();
  private solved = 0;
  private readonly timer = setInterval(() => {
    this.now.set(performance.now() - this.start + this.penalty());
    if (this.now() >= TOTAL_MS) this.end();
  }, 200);

  protected readonly lines = computed(() => {
    const index = this.dex.index();
    return index ? lineupRounds(index, this.seed(), 6) : [];
  });
  protected readonly line = computed<DexEntry[]>(() => this.lines()[this.index()] ?? []);
  protected readonly shuffled = computed(() => {
    const rng = mulberry32(this.seed() + this.index() * 31);
    return [...this.line()].sort(() => rng() - 0.5);
  });
  protected readonly slotsView = computed(() => this.line().map((_, i) => this.line().find((e) => e.id === this.placed()[i]) ?? null));
  protected readonly timePct = computed(() => Math.max(0, 100 - (this.now() / TOTAL_MS) * 100));

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  protected pick(e: DexEntry): void {
    const expected = this.line()[this.placed().length];
    if (!expected) return;
    if (e.id === expected.id) {
      this.placed.update((p) => [...p, e.id]);
      this.sound.play('tick');
      if (this.placed().length === this.line().length) {
        this.solved++;
        this.score.update((s) => s + 100 + this.line().length * 25);
        this.sound.play('success');
        setTimeout(() => this.nextLine(), 600);
      }
    } else {
      this.penalty.update((p) => p + 3000);
      this.wrong.set(true);
      this.sound.play('error');
      setTimeout(() => this.wrong.set(false), 300);
    }
  }

  private nextLine(): void {
    if (this.index() + 1 >= this.lines().length) {
      this.end();
      return;
    }
    this.index.update((i) => i + 1);
    this.placed.set([]);
  }

  private end(): void {
    clearInterval(this.timer);
    const timeBonus = Math.round(Math.max(0, TOTAL_MS - this.now()) / 200);
    const featured = this.lines()
      .slice(0, this.index() + 1)
      .flat()
      .map((e) => e.id);
    this.finished.emit({
      score: this.score() + (this.solved === this.lines().length ? timeBonus : 0),
      won: this.solved >= Math.ceil(this.lines().length / 2),
      featured: featured.slice(0, 6),
      summary: `${this.solved} / ${this.lines().length} lines ordered`,
    });
  }
}
