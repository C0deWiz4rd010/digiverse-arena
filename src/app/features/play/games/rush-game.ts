import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import type { AttributeName } from '../../../core/dex/dex-index';
import { SoundService } from '../../../core/feedback/sound.service';
import { HapticsService } from '../../../core/feedback/haptics.service';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import { rushQueue } from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

const ATTRS: AttributeName[] = ['Vaccine', 'Data', 'Virus'];

/** Attribute Rush: sort Digimon into Vaccine / Data / Virus before the bar runs out. */
@Component({
  selector: 'app-rush-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="cab-hud">
      <span class="cab-lives" aria-label="Lives">{{ hearts() }}</span>
      <span>STREAK <strong>{{ streak() }}</strong></span>
      <span>SCORE <strong>{{ score() }}</strong></span>
    </div>
    <div class="cab-timer"><span [style.width.%]="timePct()"></span></div>

    <div class="cab-stage">
      @if (current(); as c) {
        @for (k of [key()]; track k) {
          <div class="fly">
            <digi-sprite [dexId]="c.id" [image]="c.image" [alt]="c.name" size="min(52vw, 210px)" />
          </div>
        }
        <span class="cab-name">{{ c.name }}</span>
      }
      @if (feedback(); as f) {
        <span class="cab-feedback" [class.cab-feedback--good]="f.good" [class.cab-feedback--bad]="!f.good">{{ f.text }}</span>
      }
    </div>

    <div class="attrs">
      @for (a of attrs; track a; let i = $index) {
        <button class="attr-btn" type="button" [attr.data-attr]="a" (click)="answer(a)">
          <span class="attr-btn__key">{{ i + 1 }}</span>
          {{ a }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .fly {
      animation: fly-in 0.3s var(--ease-out);
    }
    @keyframes fly-in {
      from { transform: translateX(60%) scale(0.6) rotate(12deg); opacity: 0; }
    }
    .attrs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: var(--space-2);
    }
    .attr-btn {
      --a: var(--color-unknown);
      position: relative;
      min-height: 64px;
      border-radius: var(--radius-md);
      border: 2px solid color-mix(in srgb, var(--a) 60%, transparent);
      background: color-mix(in srgb, var(--a) 18%, #0b1224);
      color: color-mix(in srgb, var(--a) 70%, white);
      font-family: var(--font-display);
      font-weight: 700;
      font-size: var(--text-lg);
      cursor: pointer;
    }
    .attr-btn:active {
      transform: scale(0.95);
    }
    .attr-btn[data-attr='Vaccine'] { --a: var(--color-vaccine); }
    .attr-btn[data-attr='Data'] { --a: var(--color-data); }
    .attr-btn[data-attr='Virus'] { --a: var(--color-virus); }
    .attr-btn__key {
      position: absolute;
      top: 4px;
      left: 8px;
      font-family: var(--font-pixel);
      font-size: 0.55rem;
      opacity: 0.6;
    }
  `,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class RushGame implements OnDestroy {
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);

  readonly seed = input.required<number>();
  readonly finished = output<GameResult>();

  protected readonly attrs = ATTRS;
  protected readonly key = signal(0);
  protected readonly lives = signal(3);
  protected readonly score = signal(0);
  protected readonly streak = signal(0);
  protected readonly hits = signal(0);
  protected readonly elapsed = signal(0);
  protected readonly feedback = signal<{ text: string; good: boolean } | null>(null);
  private itemStart = performance.now();
  private over = false;
  private readonly featured: number[] = [];
  private readonly timer = setInterval(() => this.tick(), 50);

  protected readonly queue = computed(() => {
    const index = this.dex.index();
    return index ? rushQueue(index, this.seed()) : [];
  });
  protected readonly current = computed(() => this.queue()[this.key() % Math.max(1, this.queue().length)] ?? null);
  /** Time per item shrinks every 5 hits: 3.2s → 1.1s. */
  protected readonly limit = computed(() => Math.max(1100, 3200 - Math.floor(this.hits() / 5) * 300));
  protected readonly timePct = computed(() => Math.max(0, 100 - (this.elapsed() / this.limit()) * 100));
  protected readonly hearts = computed(() => '♥'.repeat(this.lives()) + '♡'.repeat(3 - this.lives()));

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  protected onKey(e: KeyboardEvent): void {
    const n = Number(e.key);
    if (n >= 1 && n <= 3) this.answer(ATTRS[n - 1]);
  }

  protected answer(attr: AttributeName): void {
    const c = this.current();
    if (!c || this.over) return;
    if (c.attribute === attr) {
      this.hits.update((h) => h + 1);
      this.streak.update((s) => s + 1);
      const gain = 20 + Math.min(40, this.streak() * 2);
      this.score.update((s) => s + gain);
      this.feedback.set({ text: `+${gain}`, good: true });
      this.sound.play('tick');
      if (this.featured.length < 6 && !this.featured.includes(c.id)) this.featured.push(c.id);
    } else {
      this.miss(`It's ${c.attribute}!`);
    }
    this.advance();
  }

  private tick(): void {
    if (this.over) return;
    this.elapsed.set(performance.now() - this.itemStart);
    if (this.elapsed() >= this.limit()) {
      this.miss('Too slow!');
      this.advance();
    }
  }

  private miss(text: string): void {
    this.lives.update((l) => l - 1);
    this.streak.set(0);
    this.feedback.set({ text, good: false });
    this.sound.play('error');
    this.haptics.vibrate('error');
    if (this.lives() <= 0) this.end();
  }

  private advance(): void {
    if (this.over) return;
    this.key.update((k) => k + 1);
    this.itemStart = performance.now();
    this.elapsed.set(0);
    setTimeout(() => this.feedback.set(null), 450);
  }

  private end(): void {
    this.over = true;
    clearInterval(this.timer);
    setTimeout(
      () =>
        this.finished.emit({
          score: this.score(),
          won: this.hits() >= 15,
          featured: this.featured,
          summary: `${this.hits()} Digimon sorted`,
        }),
      600,
    );
  }
}
