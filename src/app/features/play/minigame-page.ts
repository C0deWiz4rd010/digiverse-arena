import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { FxService } from '../../core/feedback/fx.service';
import { SoundService } from '../../core/feedback/sound.service';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { minigameBits, minigameDef } from '../../game/minigames/minigames';
import { ChoiceGame } from './games/choice-game';
import { LineupGame } from './games/lineup-game';
import { RushGame } from './games/rush-game';
import { ClashGame } from './games/clash-game';
import { MemoryGame } from './games/memory-game';
import { DigidleGame } from './games/digidle-game';
import type { GameResult } from './games/game-result';

/** Arcade cabinet: intro → game → results with rewards. */
@Component({
  selector: 'app-minigame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite, ChoiceGame, LineupGame, RushGame, ClashGame, MemoryGame, DigidleGame],
  template: `
    @if (def(); as g) {
      <section class="page cab" [style.--cab]="g.color">
        <header class="cab-head">
          <a routerLink="/play" class="btn btn--ghost btn--sm">← Arcade</a>
          <div class="cab-head__title">
            <span class="cab-head__icon" aria-hidden="true">{{ g.icon }}</span>
            <div>
              <h2>{{ g.title }}</h2>
              <p class="soft">Best: {{ record().best }} · Played {{ record().plays }}×</p>
            </div>
          </div>
        </header>

        <div class="cabinet">
          @switch (phase()) {
            @case ('intro') {
              <div class="intro">
                <span class="intro__icon" aria-hidden="true">{{ g.icon }}</span>
                <p class="intro__tag">{{ g.tagline }}</p>
                <p class="muted">{{ g.howTo }}</p>
                <p class="soft">Rewards: bits + data fragments of the Digimon you meet.</p>
                <button class="btn btn--primary btn--lg" type="button" (click)="start()">▶ Start</button>
              </div>
            }
            @case ('play') {
              @switch (g.id) {
                @case ('digidle') {
                  <app-digidle-game (finished)="onFinish($event)" />
                }
                @case ('silhouette') {
                  <app-choice-game mode="silhouette" [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('pixel') {
                  <app-choice-game mode="pixel" [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('jogress') {
                  <app-choice-game mode="detective" [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('lineup') {
                  <app-lineup-game [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('rush') {
                  <app-rush-game [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('clash') {
                  <app-clash-game [seed]="seed()" (finished)="onFinish($event)" />
                }
                @case ('memory') {
                  <app-memory-game [seed]="seed()" (finished)="onFinish($event)" />
                }
              }
            }
            @case ('result') {
              @if (result(); as r) {
                <div class="result">
                  <p class="result__kicker">{{ r.won ? 'GREAT JOB!' : 'GAME OVER' }}</p>
                  <p class="result__score">{{ r.score }}</p>
                  @if (newBest()) {
                    <span class="chip chip--gold">★ New personal best</span>
                  }
                  <p class="muted">{{ r.summary }}</p>
                  <div class="result__rewards">
                    <span>💠 +{{ bits() }} bits</span>
                    <span>🧩 +{{ r.featured.length }} fragments</span>
                  </div>
                  <div class="result__frags">
                    @for (id of r.featured; track $index) {
                      @if (entry(id); as e) {
                        <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" [size]="46" />
                      }
                    }
                  </div>
                  <div class="row">
                    @if (g.id !== 'digidle') {
                      <button class="btn btn--primary" type="button" (click)="start()">↻ Play again</button>
                    }
                    <a class="btn btn--ghost" routerLink="/play">Arcade</a>
                  </div>
                </div>
              }
            }
          }
        </div>
      </section>
    } @else {
      <section class="page"><div class="empty-note">Unknown game. <a routerLink="/play">Back to the arcade</a></div></section>
    }
  `,
  styles: `
    .cab-head {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .cab-head__title {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .cab-head__title h2 {
      margin: 0;
      font-size: var(--text-xl);
    }
    .cab-head__title p {
      margin: 0;
      font-size: var(--text-xs);
    }
    .cab-head__icon {
      font-size: 2rem;
      filter: drop-shadow(0 0 12px var(--cab));
    }
    .cabinet {
      position: relative;
      padding: var(--space-4);
      border-radius: var(--radius-xl);
      border: 2px solid color-mix(in srgb, var(--cab) 45%, transparent);
      background:
        radial-gradient(100% 60% at 50% 0%, color-mix(in srgb, var(--cab) 16%, transparent), transparent 70%),
        linear-gradient(180deg, #0d1428, #070b16);
      box-shadow: var(--shadow-card), 0 0 60px -30px var(--cab), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      min-height: 420px;
    }
    .intro,
    .result {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-6) var(--space-2);
      text-align: center;
    }
    .intro p,
    .result p {
      margin: 0;
      max-width: 46ch;
    }
    .intro__icon {
      font-size: 4.5rem;
      filter: drop-shadow(0 0 30px var(--cab));
      animation: float-bob 3s ease-in-out infinite;
    }
    .intro__tag {
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: 700;
    }
    .result__kicker {
      font-family: var(--font-pixel);
      letter-spacing: 0.2em;
      color: var(--cab);
    }
    .result__score {
      font-family: var(--font-display);
      font-size: var(--text-4xl);
      font-weight: 700;
      line-height: 1;
      text-shadow: 0 0 30px var(--cab);
      animation: pop-in 0.5s var(--ease-spring);
    }
    .result__rewards {
      display: flex;
      gap: var(--space-4);
      font-weight: 700;
    }
    .result__frags {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--space-2);
    }
  `,
})
export class MinigamePage {
  private readonly store = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly dex = inject(DexIndexService);
  private readonly fx = inject(FxService);
  private readonly sound = inject(SoundService);

  /** Route param. */
  readonly game = input.required<string>();

  protected readonly phase = signal<'intro' | 'play' | 'result'>('intro');
  protected readonly seed = signal(0);
  protected readonly result = signal<GameResult | null>(null);
  protected readonly bits = signal(0);
  protected readonly newBest = signal(false);
  protected readonly def = computed(() => minigameDef(this.game()));
  protected readonly record = computed(() => this.store.minigame(this.game()));

  protected start(): void {
    this.seed.set((Date.now() & 0x7fffffff) ^ 0x1f2e);
    this.result.set(null);
    this.phase.set('play');
    this.sound.play('select');
  }

  protected entry(id: number) {
    return this.dex.get(id);
  }

  protected async onFinish(result: GameResult): Promise<void> {
    this.result.set(result);
    this.phase.set('result');
    const bits = minigameBits(result.score) * (this.game() === 'digidle' && result.won ? 2 : 1);
    this.bits.set(bits);
    this.newBest.set(this.store.recordMinigame(this.game(), result.score, result.won));
    this.store.markSeen(result.featured);
    if (result.won) {
      this.sound.play('fanfare');
      this.fx.celebrate();
    }
    await this.progress.grant({ bits, fragments: result.featured });
  }
}
