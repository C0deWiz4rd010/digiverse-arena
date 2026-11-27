import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import { SoundService } from '../../../core/feedback/sound.service';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import { memoryDeck, type MemoryCard } from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

/** Memory Digivolve: pair each Digimon with its direct evolution. */
@Component({
  selector: 'app-memory-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="cab-hud">
      <span>PAIRS <strong>{{ matched().length / 2 }}</strong>/{{ deck().length / 2 }}</span>
      <span>MOVES <strong>{{ moves() }}</strong></span>
      <span>TIME <strong>{{ seconds() }}s</strong></span>
    </div>
    <div class="board">
      @for (c of deck(); track c.uid) {
        <button
          class="card"
          type="button"
          [class.card--open]="isOpen(c)"
          [class.card--matched]="matched().includes(c.uid)"
          [disabled]="isOpen(c) || locked()"
          (click)="flip(c)"
          [attr.aria-label]="isOpen(c) ? c.entry.name : 'Hidden card'"
        >
          <span class="card__inner">
            <span class="card__back" aria-hidden="true">◈</span>
            <span class="card__front">
              <digi-sprite [dexId]="c.entry.id" [image]="c.entry.image" [alt]="c.entry.name" size="78%" />
              <small>{{ c.entry.name }}</small>
            </span>
          </span>
        </button>
      }
    </div>
    <p class="hint">A pair = a Digimon + the form it digivolves into.</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .board {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: var(--space-2);
      perspective: 800px;
    }
    @media (min-width: 640px) {
      .board {
        grid-template-columns: repeat(6, 1fr);
      }
    }
    .card {
      aspect-ratio: 0.8;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
    }
    .card__inner {
      position: relative;
      display: block;
      width: 100%;
      height: 100%;
      transform-style: preserve-3d;
      transition: transform 0.45s var(--ease-out);
    }
    .card--open .card__inner {
      transform: rotateY(180deg);
    }
    .card__back,
    .card__front {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      border-radius: var(--radius-md);
      backface-visibility: hidden;
    }
    .card__back {
      background:
        repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.05) 0 6px, transparent 6px 12px),
        linear-gradient(160deg, var(--cab), color-mix(in srgb, var(--cab) 30%, #0b1224));
      border: 2px solid rgba(255, 255, 255, 0.2);
      font-size: 1.8rem;
      color: rgba(255, 255, 255, 0.85);
    }
    .card__front {
      transform: rotateY(180deg);
      align-content: center;
      gap: 2px;
      padding: 4px;
      background: #0b1224;
      border: 2px solid var(--cab);
    }
    .card__front small {
      font-size: 0.55rem;
      line-height: 1.1;
      text-align: center;
    }
    .card--matched .card__front {
      border-color: var(--color-success-500);
      box-shadow: 0 0 16px -4px var(--color-success-500);
    }
    .hint {
      margin: 0;
      text-align: center;
      color: var(--text-soft);
      font-size: var(--text-xs);
    }
  `,
})
export class MemoryGame implements OnDestroy {
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);

  readonly seed = input.required<number>();
  readonly finished = output<GameResult>();

  protected readonly open = signal<number[]>([]);
  protected readonly matched = signal<number[]>([]);
  protected readonly moves = signal(0);
  protected readonly locked = signal(false);
  protected readonly seconds = signal(0);
  private readonly timer = setInterval(() => this.seconds.update((s) => s + 1), 1000);

  protected readonly deck = computed<MemoryCard[]>(() => {
    const index = this.dex.index();
    return index ? memoryDeck(index, this.seed(), 6) : [];
  });

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  protected isOpen(c: MemoryCard): boolean {
    return this.open().includes(c.uid) || this.matched().includes(c.uid);
  }

  protected flip(c: MemoryCard): void {
    if (this.locked() || this.isOpen(c)) return;
    this.sound.play('tick');
    const open = [...this.open(), c.uid];
    this.open.set(open);
    if (open.length < 2) return;
    this.moves.update((m) => m + 1);
    const [a, b] = open.map((uid) => this.deck().find((x) => x.uid === uid) as MemoryCard);
    if (a.pair === b.pair) {
      this.matched.update((m) => [...m, a.uid, b.uid]);
      this.open.set([]);
      this.sound.play('success');
      if (this.matched().length === this.deck().length) this.end();
    } else {
      this.locked.set(true);
      setTimeout(() => {
        this.open.set([]);
        this.locked.set(false);
      }, 850);
    }
  }

  private end(): void {
    clearInterval(this.timer);
    const score = Math.max(100, 1100 - this.moves() * 30 - this.seconds() * 6);
    setTimeout(
      () =>
        this.finished.emit({
          score,
          won: true,
          featured: this.deck()
            .filter((c) => c.uid % 2 === 1)
            .map((c) => c.entry.id),
          summary: `Solved in ${this.moves()} moves, ${this.seconds()}s`,
        }),
      700,
    );
  }
}
