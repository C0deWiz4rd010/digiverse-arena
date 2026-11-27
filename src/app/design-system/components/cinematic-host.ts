import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CinematicService, type Cinematic } from '../../core/feedback/cinematic.service';
import { FxService } from '../../core/feedback/fx.service';
import { HapticsService } from '../../core/feedback/haptics.service';
import { SoundService } from '../../core/feedback/sound.service';
import { SettingsService } from '../../core/settings/settings.service';
import { DigiSprite } from './digi-sprite';

type Phase = 'intro' | 'charge' | 'flash' | 'reveal';

/**
 * Full-screen cinematic overlay. Digivolution: the old form glows white inside rotating data
 * rings, a flash, then the new form springs in with rays, a name stamp and a fanfare.
 */
@Component({
  selector: 'digi-cinematic-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    @if (scene(); as c) {
      <div
        class="cine"
        [class]="'cine cine--' + c.kind + ' cine--' + phase()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="headline()"
        tabindex="-1"
        (click)="advance()"
        (keydown.enter)="advance()"
        (keydown.space)="advance()"
        (keydown.escape)="advance()"
      >
        <div class="cine__bg" aria-hidden="true"></div>
        <div class="cine__rays" aria-hidden="true"></div>
        <div class="cine__rings" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="cine__streams" aria-hidden="true">
          @for (s of streams; track s) {
            <i [style.left.%]="s * 7.5" [style.animation-delay.ms]="s * 90"></i>
          }
        </div>

        <p class="cine__kicker">{{ kicker() }}</p>

        <div class="cine__stage">
          @if (c.kind === 'hatch') {
            <div class="egg" [style.--egg]="c.egg" aria-hidden="true">
              <span class="egg__crack"></span>
            </div>
          } @else if (c.kind === 'digivolve' || c.kind === 'warp') {
            <div class="cine__from">
              <digi-sprite [dexId]="c.from.id" [image]="c.from.image" [alt]="c.from.name" size="min(56vw, 300px)" />
            </div>
          }
          <div class="cine__to">
            <digi-sprite [dexId]="c.to.id" [image]="c.to.image" [alt]="c.to.name" size="min(62vw, 340px)" />
          </div>
        </div>

        <div class="cine__flash" aria-hidden="true"></div>

        <div class="cine__caption">
          <h2 class="cine__name">{{ c.to.name }}</h2>
          <p class="cine__line">{{ headline() }}</p>
          <button class="btn btn--primary btn--lg" type="button" (click)="finish($event)">Continue</button>
        </div>
      </div>
    }
  `,
  styles: `
    .cine {
      position: fixed;
      inset: 0;
      z-index: var(--z-cinematic);
      display: grid;
      place-items: center;
      overflow: hidden;
      color: #fff;
      cursor: pointer;
      outline: none;
      animation: cine-in 400ms ease both;
    }
    @keyframes cine-in {
      from { opacity: 0; }
    }
    .cine__bg {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at 50% 45%, rgba(0, 229, 255, 0.25), transparent 45%),
        radial-gradient(circle at 50% 45%, #0b1630, #02040a 75%);
    }
    .cine--warp .cine__bg {
      background:
        radial-gradient(circle at 50% 45%, rgba(255, 140, 40, 0.35), transparent 50%),
        radial-gradient(circle at 50% 45%, #2a0f05, #050202 75%);
    }
    .cine__kicker {
      position: absolute;
      top: max(8vh, 3rem);
      margin: 0;
      font-family: var(--font-pixel);
      font-size: clamp(1rem, 4vw, 1.8rem);
      letter-spacing: 0.3em;
      text-shadow: 0 0 18px var(--color-primary-500), 0 0 4px #fff;
      animation: flicker 1.2s steps(2) infinite;
    }
    @keyframes flicker {
      50% { opacity: 0.6; }
    }
    .cine__stage {
      position: relative;
      display: grid;
      place-items: center;
      width: min(80vw, 420px);
      aspect-ratio: 1;
    }
    .cine__from,
    .cine__to,
    .egg {
      grid-area: 1 / 1;
    }
    .cine__from {
      transition: filter 900ms ease, transform 900ms var(--ease-in-out);
    }
    .cine--charge .cine__from {
      filter: brightness(0) invert(1) drop-shadow(0 0 30px #fff) drop-shadow(0 0 60px var(--color-primary-500));
      animation: shake 120ms linear infinite, swell 1.6s ease-in forwards;
    }
    .cine--flash .cine__from,
    .cine--reveal .cine__from {
      opacity: 0;
    }
    @keyframes shake {
      25% { transform: translate(2px, -1px) scale(var(--s, 1)); }
      75% { transform: translate(-2px, 1px) scale(var(--s, 1)); }
    }
    @keyframes swell {
      to { --s: 1.15; scale: 1.15; }
    }
    .cine__to {
      opacity: 0;
      transform: scale(0.4);
    }
    .cine--reveal .cine__to {
      opacity: 1;
      animation: reveal 900ms var(--ease-spring) both, float-bob 3s ease-in-out 900ms infinite;
    }
    @keyframes reveal {
      0% { opacity: 1; transform: scale(0.3); filter: brightness(0) invert(1); }
      60% { filter: brightness(0) invert(1) drop-shadow(0 0 40px #fff); }
      100% { opacity: 1; transform: scale(1); filter: none; }
    }
    .cine__rings {
      position: absolute;
      width: min(90vw, 520px);
      aspect-ratio: 1;
      opacity: 0;
      transition: opacity 600ms ease;
    }
    .cine--charge .cine__rings,
    .cine--reveal .cine__rings {
      opacity: 1;
    }
    .cine__rings i {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      border: 2px dashed rgba(95, 244, 255, 0.55);
      box-shadow: 0 0 30px rgba(0, 229, 255, 0.35), inset 0 0 30px rgba(0, 229, 255, 0.25);
      animation: spin 5s linear infinite;
    }
    .cine__rings i:nth-child(2) {
      inset: 12%;
      border-style: dotted;
      border-color: rgba(181, 123, 255, 0.6);
      animation-duration: 3.2s;
      animation-direction: reverse;
    }
    .cine__rings i:nth-child(3) {
      inset: 26%;
      border: 3px solid transparent;
      border-top-color: #fff;
      border-bottom-color: var(--color-accent-500);
      animation-duration: 1.4s;
    }
    .cine--charge .cine__rings i {
      animation-duration: 1.2s;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .cine__rays {
      position: absolute;
      width: 220vmax;
      aspect-ratio: 1;
      background: repeating-conic-gradient(from 0deg, rgba(255, 255, 255, 0.09) 0 6deg, transparent 6deg 18deg);
      mask: radial-gradient(circle, #000 0%, transparent 55%);
      opacity: 0;
      animation: spin 30s linear infinite;
    }
    .cine--reveal .cine__rays {
      opacity: 1;
      transition: opacity 600ms ease;
    }
    .cine__streams {
      position: absolute;
      inset: 0;
      opacity: 0;
    }
    .cine--charge .cine__streams {
      opacity: 1;
    }
    .cine__streams i {
      position: absolute;
      bottom: -20%;
      width: 2px;
      height: 40%;
      background: linear-gradient(to top, transparent, rgba(95, 244, 255, 0.9), transparent);
      animation: stream 1.1s linear infinite;
    }
    @keyframes stream {
      to { transform: translateY(-160vh); }
    }
    .cine__flash {
      position: absolute;
      inset: 0;
      background: #fff;
      opacity: 0;
      pointer-events: none;
    }
    .cine--flash .cine__flash {
      animation: flash 520ms ease-out both;
    }
    @keyframes flash {
      0% { opacity: 0; }
      30% { opacity: 1; }
      100% { opacity: 0; }
    }
    .cine__caption {
      position: absolute;
      bottom: max(7vh, 2rem);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-3);
      padding: 0 var(--space-4);
      text-align: center;
      opacity: 0;
      transform: translateY(20px);
      pointer-events: none;
    }
    .cine--reveal .cine__caption {
      opacity: 1;
      transform: none;
      transition: all 600ms var(--ease-out) 500ms;
      pointer-events: auto;
    }
    .cine__name {
      margin: 0;
      font-size: clamp(2rem, 9vw, 3.6rem);
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: linear-gradient(180deg, #fff, #9ff6ff 55%, var(--color-primary-500));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter: drop-shadow(0 0 18px rgba(0, 229, 255, 0.6));
    }
    .cine__line {
      margin: 0;
      color: rgba(255, 255, 255, 0.85);
      font-size: var(--text-base);
    }
    /* Hatching egg */
    .egg {
      --egg: #ffc23d;
      position: relative;
      width: min(42vw, 200px);
      aspect-ratio: 0.78;
      border-radius: 50% 50% 46% 46% / 60% 60% 40% 40%;
      background:
        radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.7), transparent 25%),
        radial-gradient(circle at 70% 70%, color-mix(in srgb, var(--egg) 60%, black), transparent 60%),
        repeating-radial-gradient(circle at 50% 120%, transparent 0 14px, rgba(255, 255, 255, 0.15) 14px 22px),
        var(--egg);
      box-shadow: 0 0 60px color-mix(in srgb, var(--egg) 60%, transparent);
      animation: wobble 0.5s ease-in-out infinite;
    }
    .cine--charge .egg {
      animation-duration: 0.18s;
      filter: brightness(1.4);
    }
    .cine--flash .egg,
    .cine--reveal .egg {
      opacity: 0;
      transform: scale(1.4);
      transition: all 300ms ease;
    }
    .egg__crack {
      position: absolute;
      inset: 30% 15% auto;
      height: 18%;
      background: linear-gradient(135deg, transparent 45%, #1b1200 46% 54%, transparent 55%) 0 0 / 25% 100% repeat-x;
      opacity: 0;
    }
    .cine--charge .egg__crack {
      opacity: 1;
      transition: opacity 600ms ease 400ms;
    }
    @keyframes wobble {
      25% { transform: rotate(-7deg); }
      75% { transform: rotate(7deg); }
    }
  `,
})
export class CinematicHost {
  private readonly service = inject(CinematicService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);
  private readonly fx = inject(FxService);
  private readonly settings = inject(SettingsService);
  private timers: ReturnType<typeof setTimeout>[] = [];

  protected readonly scene = computed<Cinematic | null>(() => this.service.current()?.cinematic ?? null);
  protected readonly phase = signal<Phase>('intro');
  protected readonly streams = Array.from({ length: 14 }, (_, i) => i);

  protected readonly kicker = computed(() => {
    switch (this.scene()?.kind) {
      case 'digivolve':
        return 'DIGIVOLUTION';
      case 'warp':
        return 'WARP DIGIVOLVE';
      case 'hatch':
        return 'HATCHING';
      case 'digitize':
        return 'DATA RECONSTRUCTED';
      default:
        return '';
    }
  });

  protected readonly headline = computed(() => {
    const c = this.scene();
    if (!c) return '';
    switch (c.kind) {
      case 'digivolve':
        return `${c.nickname || c.from.name} digivolved into ${c.to.name}!`;
      case 'warp':
        return `${c.from.name} warp-digivolved into ${c.to.name}!`;
      case 'hatch':
        return `Your Digi-Egg hatched into ${c.to.name}!`;
      case 'digitize':
        return `${c.to.name} joined your roster!`;
    }
  });

  constructor() {
    effect(() => {
      const c = this.scene();
      this.clear();
      if (!c) return;
      if (this.settings.motion() === 'off') {
        this.phase.set('reveal');
        return;
      }
      const fast = c.kind === 'warp' || c.kind === 'digitize';
      const charge = fast ? 300 : 700;
      const flash = fast ? 1300 : 2500;
      this.phase.set('intro');
      this.at(charge, () => {
        this.phase.set('charge');
        this.sound.play('charge');
        this.haptics.vibrate('select');
      });
      this.at(flash, () => {
        this.phase.set('flash');
        this.sound.play('flash');
      });
      this.at(flash + 260, () => {
        this.phase.set('reveal');
        this.sound.play(c.kind === 'hatch' ? 'hatch' : 'fanfare');
        this.haptics.vibrate('levelup');
        this.fx.burst({ x: innerWidth / 2, y: innerHeight * 0.45 }, 'sparks', 70);
        this.fx.burst({ x: innerWidth / 2, y: innerHeight * 0.45 }, 'confetti', 50);
      });
      if (c.kind === 'warp') this.at(flash + 2400, () => this.service.done());
    });
  }

  protected advance(): void {
    if (this.phase() === 'reveal') return;
    this.clear();
    this.phase.set('reveal');
    this.sound.play('fanfare');
  }

  protected finish(event: Event): void {
    event.stopPropagation();
    this.clear();
    this.service.done();
  }

  private at(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
