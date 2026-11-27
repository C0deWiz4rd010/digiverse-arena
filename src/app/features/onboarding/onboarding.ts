import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { byTier, type DexEntry } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { PlayerService } from '../../core/player/player.service';
import { SettingsService } from '../../core/settings/settings.service';
import { SoundService } from '../../core/feedback/sound.service';
import { HapticsService } from '../../core/feedback/haptics.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { mulberry32 } from '../../core/utils/seed';

const NAME_IDEAS = ['Nova', 'Rhea', 'Kaze', 'Orion', 'Vela', 'Juno', 'Zephyr', 'Echo', 'Riko', 'Sol', 'Takumi', 'Mira'];
const SIGNAL_TEXT = 'A signal from the Digital World… A Digi-Egg is calling for a tamer. Will you answer?';
const EGG_STYLES = [
  { color: '#ffc23d', pattern: 'Sunburst' },
  { color: '#4cc9ff', pattern: 'Tidal' },
  { color: '#ff5fd2', pattern: 'Nebula' },
  { color: '#3dffa8', pattern: 'Verdant' },
  { color: '#b57bff', pattern: 'Arcane' },
  { color: '#ff7a45', pattern: 'Ember' },
];

interface EggOption {
  baby: DexEntry;
  color: string;
  pattern: string;
}

type Scene = 'signal' | 'name' | 'egg';

/** First run: a cinematic "signal", tamer name, Digi-Egg choice and hatching. */
@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ob">
      <div class="ob__stars" aria-hidden="true"></div>

      <div class="ob__device">
        <div class="ob__screen lcd-panel">
          @switch (scene()) {
            @case ('signal') {
              <div class="ob__signal">
                <div class="ob__radar" aria-hidden="true"><i></i><i></i><i></i></div>
                <p class="ob__type" aria-live="polite">{{ typed() }}<span class="ob__caret">_</span></p>
              </div>
            }
            @case ('name') {
              <p class="ob__lcd-line">TAMER ID</p>
              <p class="ob__lcd-name">{{ name() || '______' }}</p>
            }
            @case ('egg') {
              <p class="ob__lcd-line">{{ chosen() === null ? 'CHOOSE AN EGG' : 'INCUBATING…' }}</p>
              <div class="ob__lcd-eggs" aria-hidden="true">
                @for (egg of eggs(); track egg.baby.id; let i = $index) {
                  <span class="ob__px-egg" [class.ob__px-egg--on]="chosen() === i"></span>
                }
              </div>
            }
          }
        </div>
        <div class="ob__buttons" aria-hidden="true"><i></i><i></i><i></i></div>
      </div>

      <section class="ob__panel">
        @switch (scene()) {
          @case ('signal') {
            <p class="eyebrow">Incoming transmission</p>
            <h1 class="ob__title">Become a Tamer</h1>
            <p class="ob__lead">
              Hatch a partner, raise it, and digivolve it along real evolution lines. Explore 1,488 Digimon, fight
              in the Digital Gates and master the arcade.
            </p>
            <div class="ob__actions">
              <button class="btn btn--primary btn--lg" type="button" (click)="toName()">Answer the call</button>
              <button class="btn btn--ghost" type="button" (click)="skip()">Skip setup</button>
            </div>
          }
          @case ('name') {
            <p class="eyebrow">Step 1 / 2</p>
            <h1 class="ob__title">What should we call you?</h1>
            <label class="ob__field">
              <span class="sr-only">Tamer name</span>
              <input
                class="input ob__input"
                type="text"
                maxlength="16"
                placeholder="Tamer name"
                autocomplete="off"
                [value]="name()"
                (input)="name.set($any($event.target).value)"
                (keydown.enter)="toEggs()"
              />
            </label>
            <div class="ob__actions">
              <button class="btn btn--ghost" type="button" (click)="rollName()">🎲 Suggest</button>
              <button class="btn btn--primary btn--lg" type="button" [disabled]="!name().trim()" (click)="toEggs()">
                Continue
              </button>
            </div>
          }
          @case ('egg') {
            <p class="eyebrow">Step 2 / 2</p>
            <h1 class="ob__title">Choose your Digi-Egg</h1>
            <p class="ob__lead">Each egg holds a different Fresh Digimon. Its future digivolutions are up to you.</p>
            <div class="ob__eggs" role="radiogroup" aria-label="Digi-Eggs">
              @for (egg of eggs(); track egg.baby.id; let i = $index) {
                <button
                  type="button"
                  class="egg-card"
                  role="radio"
                  [attr.aria-checked]="chosen() === i"
                  [class.egg-card--on]="chosen() === i"
                  [style.--egg]="egg.color"
                  (click)="choose(i)"
                >
                  <span class="egg-card__egg" aria-hidden="true"></span>
                  <span class="egg-card__name">{{ egg.pattern }} Egg</span>
                  <span class="egg-card__hint">{{ egg.baby.next.length }} evolution path{{ egg.baby.next.length === 1 ? '' : 's' }}</span>
                </button>
              }
            </div>
            <div class="ob__actions">
              <button class="btn btn--ghost" type="button" (click)="scene.set('name')">Back</button>
              <button class="btn btn--gold btn--lg" type="button" [disabled]="chosen() === null || hatching()" (click)="hatch()">
                🥚 Hatch!
              </button>
            </div>
          }
        }
      </section>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .ob {
      position: relative;
      min-height: 100dvh;
      display: grid;
      align-content: center;
      justify-items: center;
      gap: var(--space-8);
      padding: max(var(--space-8), env(safe-area-inset-top)) var(--space-4) var(--space-10);
      overflow: hidden;
    }
    @media (min-width: 900px) {
      .ob {
        grid-template-columns: auto minmax(0, 460px);
        justify-content: center;
        gap: var(--space-16);
      }
    }
    .ob__stars {
      position: absolute;
      inset: 0;
      z-index: -1;
      background:
        radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--color-primary-500) 20%, transparent), transparent 50%),
        radial-gradient(1px 1px at 20% 30%, #fff, transparent),
        radial-gradient(1px 1px at 70% 20%, #fff, transparent),
        radial-gradient(1.5px 1.5px at 85% 70%, #9ff6ff, transparent),
        radial-gradient(1px 1px at 35% 80%, #fff, transparent);
      background-size: 100% 100%, 300px 300px, 260px 260px, 380px 380px, 220px 220px;
      animation: drift-stars 60s linear infinite;
    }
    @keyframes drift-stars {
      to { background-position: 0 0, 0 -300px, 0 -260px, 0 -380px, 0 -220px; }
    }
    /* Digivice device */
    .ob__device {
      position: relative;
      width: min(78vw, 300px);
      padding: 30px 24px 74px;
      border-radius: 58px 58px 80px 80px / 52px 52px 72px 72px;
      background:
        radial-gradient(120% 80% at 30% 10%, rgba(255, 255, 255, 0.18), transparent 50%),
        linear-gradient(160deg, var(--shell-a), var(--shell-b));
      box-shadow:
        0 30px 60px -20px rgba(0, 0, 0, 0.9),
        inset 0 2px 0 rgba(255, 255, 255, 0.2),
        inset 0 -6px 18px rgba(0, 0, 0, 0.5),
        0 0 0 3px color-mix(in srgb, var(--shell-accent) 40%, transparent),
        0 0 60px -10px var(--color-primary-glow);
      animation: float-bob 5s ease-in-out infinite;
    }
    .ob__screen {
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      padding: var(--space-4);
      text-align: center;
    }
    .ob__buttons {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 22px;
      display: flex;
      justify-content: center;
      gap: 18px;
    }
    .ob__buttons i {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff8, transparent 40%), var(--shell-accent);
      box-shadow: 0 4px 0 rgba(0, 0, 0, 0.4), 0 0 14px var(--color-primary-glow);
    }
    .ob__signal {
      display: grid;
      gap: var(--space-3);
      justify-items: center;
    }
    .ob__radar {
      position: relative;
      width: 64px;
      height: 64px;
    }
    .ob__radar i {
      position: absolute;
      inset: 0;
      border: 3px solid var(--lcd-ink);
      border-radius: 50%;
      animation: radar 1.8s ease-out infinite;
      opacity: 0;
    }
    .ob__radar i:nth-child(2) { animation-delay: 0.6s; }
    .ob__radar i:nth-child(3) { animation-delay: 1.2s; }
    @keyframes radar {
      from { transform: scale(0.2); opacity: 1; }
      to { transform: scale(1.3); opacity: 0; }
    }
    .ob__type {
      margin: 0;
      font-size: 0.72rem;
      line-height: 1.6;
      min-height: 7.5em;
    }
    .ob__caret {
      animation: blink 0.8s steps(1) infinite;
    }
    @keyframes blink {
      50% { opacity: 0; }
    }
    .ob__lcd-line {
      margin: 0;
      font-size: 0.75rem;
      letter-spacing: 0.1em;
    }
    .ob__lcd-name {
      margin: var(--space-2) 0 0;
      font-size: 1.4rem;
      font-weight: 700;
      word-break: break-all;
    }
    .ob__lcd-eggs {
      display: flex;
      gap: 14px;
      margin-top: var(--space-4);
    }
    .ob__px-egg {
      width: 28px;
      height: 36px;
      border-radius: 50% 50% 45% 45% / 60% 60% 40% 40%;
      background: var(--lcd-ink-soft);
    }
    .ob__px-egg--on {
      background: var(--lcd-ink);
      animation: egg-wobble 0.4s ease-in-out infinite;
    }
    @keyframes egg-wobble {
      25% { transform: rotate(-10deg); }
      75% { transform: rotate(10deg); }
    }
    /* Panel */
    .ob__panel {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      width: 100%;
      max-width: 460px;
      animation: page-in var(--dur-slow) var(--ease-out) both;
    }
    .ob__title {
      margin: 0;
      font-size: var(--text-3xl);
      background: linear-gradient(180deg, #fff, var(--color-primary-400));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .ob__lead {
      margin: 0;
      color: var(--text-muted);
    }
    .ob__input {
      min-height: 56px;
      font-size: var(--text-lg);
      font-family: var(--font-display);
      text-align: center;
      letter-spacing: 0.06em;
    }
    .ob__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      margin-top: var(--space-2);
    }
    .ob__actions .btn--lg {
      flex: 1;
    }
    .ob__eggs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: var(--space-3);
    }
    .egg-card {
      --egg: #ffc23d;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-4) var(--space-2);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-soft);
      background: var(--color-surface-800);
      cursor: pointer;
      transition: transform var(--dur-med) var(--ease-spring), border-color var(--dur-fast) ease, box-shadow var(--dur-med) ease;
    }
    .egg-card:hover {
      transform: translateY(-4px);
    }
    .egg-card--on {
      border-color: var(--egg);
      box-shadow: 0 0 0 1px var(--egg), 0 16px 40px -16px var(--egg);
      background: color-mix(in srgb, var(--egg) 10%, var(--color-surface-800));
    }
    .egg-card__egg {
      width: 62px;
      aspect-ratio: 0.78;
      border-radius: 50% 50% 46% 46% / 60% 60% 40% 40%;
      background:
        radial-gradient(circle at 35% 28%, rgba(255, 255, 255, 0.75), transparent 24%),
        repeating-radial-gradient(circle at 50% 120%, transparent 0 7px, rgba(255, 255, 255, 0.18) 7px 11px),
        radial-gradient(circle at 70% 75%, color-mix(in srgb, var(--egg) 55%, black), transparent 60%),
        var(--egg);
      box-shadow: 0 10px 24px -8px var(--egg);
    }
    .egg-card--on .egg-card__egg {
      animation: egg-wobble 0.6s ease-in-out infinite;
    }
    .egg-card__name {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: var(--text-sm);
    }
    .egg-card__hint {
      font-size: var(--text-2xs);
      color: var(--text-soft);
    }
  `,
})
export class OnboardingPage implements OnDestroy {
  private readonly router = inject(Router);
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly player = inject(PlayerService);
  private readonly settings = inject(SettingsService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);
  private readonly cinematic = inject(CinematicService);
  private typer: ReturnType<typeof setInterval> | null = null;

  protected readonly scene = signal<Scene>('signal');
  protected readonly typed = signal('');
  protected readonly name = signal(this.player.profile().tamerName === 'Guest Tamer' ? '' : this.player.profile().tamerName);
  protected readonly chosen = signal<number | null>(null);
  protected readonly hatching = signal(false);

  protected readonly eggs = computed<EggOption[]>(() => {
    const index = this.dex.index();
    if (!index) return [];
    const rng = mulberry32(this.player.profile().avatarSeed || 1);
    const all = byTier(index, 0).filter((b) => b.next.length > 0);
    const rich = all.filter((b) => b.next.length >= 2);
    const babies = rich.length >= 3 ? rich : all;
    const picks: DexEntry[] = [];
    const pool = [...babies];
    while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const styles = [...EGG_STYLES].sort(() => rng() - 0.5);
    return picks.map((baby, i) => ({ baby, ...styles[i] }));
  });

  constructor() {
    let i = 0;
    const instant = this.settings.motion() === 'off';
    if (instant) {
      this.typed.set(SIGNAL_TEXT);
    } else {
      this.typer = setInterval(() => {
        i++;
        this.typed.set(SIGNAL_TEXT.slice(0, i));
        if (i % 3 === 0) this.sound.play('tick');
        if (i >= SIGNAL_TEXT.length && this.typer) clearInterval(this.typer);
      }, 38);
    }
  }

  ngOnDestroy(): void {
    if (this.typer) clearInterval(this.typer);
  }

  protected toName(): void {
    this.sound.play('select');
    this.scene.set('name');
  }

  protected rollName(): void {
    this.name.set(NAME_IDEAS[Math.floor(Math.random() * NAME_IDEAS.length)]);
    this.sound.play('tap');
  }

  protected toEggs(): void {
    if (!this.name().trim()) return;
    this.sound.play('select');
    this.scene.set('egg');
  }

  protected choose(i: number): void {
    this.chosen.set(i);
    this.sound.play('select');
    this.haptics.tap();
  }

  protected async hatch(): Promise<void> {
    const i = this.chosen();
    const egg = i === null ? null : this.eggs()[i];
    if (!egg) return;
    this.hatching.set(true);
    await this.player.createProfile({
      tamerName: this.name(),
      partnerId: egg.baby.id,
      partnerName: egg.baby.name,
      theme: this.settings.theme(),
    });
    this.game.addDigimon(egg.baby.id, 'hatch');
    await this.game.flush();
    await this.cinematic.play({ kind: 'hatch', to: egg.baby, egg: egg.color });
    void this.router.navigate(['/']);
  }

  protected async skip(): Promise<void> {
    await this.dex.load().catch(() => null);
    const egg = this.eggs()[0];
    await this.player.createProfile({
      tamerName: this.name() || 'Tamer',
      partnerId: egg?.baby.id ?? null,
      partnerName: egg?.baby.name ?? '',
      theme: this.settings.theme(),
    });
    if (egg) this.game.addDigimon(egg.baby.id, 'hatch');
    await this.game.flush();
    void this.router.navigate(['/']);
  }
}
