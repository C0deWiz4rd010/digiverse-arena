import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import type { DexEntry } from '../../../core/dex/dex-index';
import { SoundService } from '../../../core/feedback/sound.service';
import { HapticsService } from '../../../core/feedback/haptics.service';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import { choiceRounds, detectiveRounds, type ChoiceRound, type DetectiveRound } from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

type Mode = 'silhouette' | 'pixel' | 'detective';

const ROUND_MS: Record<Mode, number> = { silhouette: 8000, pixel: 10000, detective: 12000 };

/** Shared 4-choice game: "Who's that Digimon?", Pixel Reveal and Evo Detective. */
@Component({
  selector: 'app-choice-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    @if (round(); as r) {
      <div class="cab-hud">
        <span>ROUND <strong>{{ index() + 1 }}</strong>/{{ rounds().length }}</span>
        <span>COMBO <strong>×{{ combo() }}</strong></span>
        <span>SCORE <strong>{{ score() }}</strong></span>
      </div>
      <div class="cab-timer"><span [style.width.%]="timeLeftPct()"></span></div>

      <div class="cab-stage">
        @if (mode() === 'detective' && subject(); as s) {
          <div class="det">
            <digi-sprite [dexId]="s.id" [image]="s.image" [alt]="s.name" [size]="150" />
            <p class="det__q">Who digivolves into <strong>{{ s.name }}</strong>?</p>
          </div>
        } @else if (mode() === 'pixel') {
          <digi-sprite
            [dexId]="r.target.id"
            [image]="r.target.image"
            alt="Mystery Digimon"
            [mode]="answered() ? 'full' : 'pixel'"
            [pixels]="pixels()"
            size="min(60vw, 240px)"
          />
        } @else {
          <digi-sprite
            [dexId]="r.target.id"
            [image]="r.target.image"
            [alt]="answered() ? r.target.name : 'Mystery silhouette'"
            [mode]="answered() ? 'full' : 'silhouette'"
            size="min(60vw, 240px)"
            [class.reveal]="answered()"
          />
        }
        @if (feedback(); as f) {
          <span class="cab-feedback" [class.cab-feedback--good]="f.good" [class.cab-feedback--bad]="!f.good">{{ f.text }}</span>
        }
        @if (answered() && mode() !== 'detective') {
          <span class="cab-name">{{ r.target.name }}</span>
        }
      </div>

      <div class="cab-choices">
        @for (c of r.choices; track c.id) {
          <button
            class="cab-choice"
            type="button"
            [disabled]="answered()"
            [class.cab-choice--right]="answered() && c.id === r.target.id"
            [class.cab-choice--wrong]="answered() && c.id === picked() && c.id !== r.target.id"
            (click)="answer(c)"
          >
            @if (mode() === 'detective') {
              <span class="det__choice">
                <digi-sprite [dexId]="c.id" [image]="c.image" [alt]="c.name" [size]="40" />
                {{ c.name }}
              </span>
            } @else {
              {{ c.name }}
            }
          </button>
        }
      </div>
    } @else {
      <div class="cab-stage">Loading…</div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .reveal {
      animation: reveal-flash 0.6s ease;
    }
    @keyframes reveal-flash {
      0% { filter: brightness(4); transform: scale(1.1); }
    }
    .det {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-3);
    }
    .det__q {
      margin: 0;
      text-align: center;
    }
    .det__choice {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      text-align: left;
    }
  `,
})
export class ChoiceGame implements OnDestroy {
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);

  readonly mode = input.required<Mode>();
  readonly seed = input.required<number>();
  readonly finished = output<GameResult>();

  protected readonly index = signal(0);
  protected readonly score = signal(0);
  protected readonly combo = signal(1);
  protected readonly correct = signal(0);
  protected readonly answered = signal(false);
  protected readonly picked = signal<number | null>(null);
  protected readonly feedback = signal<{ text: string; good: boolean } | null>(null);
  protected readonly elapsed = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;
  private roundStart = 0;
  private started = false;

  protected readonly rounds = computed<(ChoiceRound | DetectiveRound)[]>(() => {
    const index = this.dex.index();
    if (!index) return [];
    return this.mode() === 'detective' ? detectiveRounds(index, this.seed(), 10) : choiceRounds(index, this.seed(), this.mode() === 'pixel' ? 8 : 10);
  });
  protected readonly round = computed(() => this.rounds()[this.index()] ?? null);
  protected readonly subject = computed<DexEntry | null>(() => {
    const r = this.round() as DetectiveRound | null;
    return r?.subject ?? null;
  });
  protected readonly timeLeftPct = computed(() => Math.max(0, 100 - (this.elapsed() / ROUND_MS[this.mode()]) * 100));
  /** Pixel reveal resolution: 4 → 64 over the round. */
  protected readonly pixels = computed(() => Math.round(4 + (this.elapsed() / ROUND_MS.pixel) * 60));

  constructor() {
    effect(() => {
      if (this.rounds().length && !this.started) untracked(() => this.startRound());
    });
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  protected answer(choice: DexEntry): void {
    const r = this.round();
    if (!r || this.answered()) return;
    this.stopTimer();
    this.answered.set(true);
    this.picked.set(choice.id);
    const right = choice.id === r.target.id;
    if (right) {
      const left = Math.max(0, ROUND_MS[this.mode()] - this.elapsed());
      const gain = Math.round((60 + (left / ROUND_MS[this.mode()]) * 90) * this.combo());
      this.score.update((s) => s + gain);
      this.correct.update((c) => c + 1);
      this.combo.update((c) => Math.min(5, c + 1));
      this.feedback.set({ text: `+${gain}`, good: true });
      this.sound.play('success');
      this.haptics.vibrate('success');
    } else {
      this.combo.set(1);
      this.feedback.set({ text: 'MISS', good: false });
      this.sound.play('error');
      this.haptics.vibrate('error');
    }
    setTimeout(() => this.next(), 1300);
  }

  private next(): void {
    const total = this.rounds().length;
    if (this.index() + 1 >= total) {
      const featured = this.rounds().map((r) => r.target.id);
      const ratio = this.correct() / total;
      this.finished.emit({
        score: this.score(),
        won: ratio >= 0.5,
        featured: featured.filter((_, i) => i < 6),
        summary: `${this.correct()} / ${total} correct`,
      });
      return;
    }
    this.index.update((i) => i + 1);
    this.startRound();
  }

  private startRound(): void {
    this.started = true;
    this.answered.set(false);
    this.picked.set(null);
    this.feedback.set(null);
    this.elapsed.set(0);
    this.roundStart = performance.now();
    this.stopTimer();
    this.timer = setInterval(() => {
      this.elapsed.set(performance.now() - this.roundStart);
      if (this.elapsed() >= ROUND_MS[this.mode()]) {
        this.stopTimer();
        this.answered.set(true);
        this.combo.set(1);
        this.feedback.set({ text: "TIME'S UP", good: false });
        this.sound.play('error');
        setTimeout(() => this.next(), 1300);
      }
    }, 100);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
