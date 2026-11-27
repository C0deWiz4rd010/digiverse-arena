import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { LowerCasePipe, UpperCasePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { TIER_LABELS } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { PlayerService } from '../../core/player/player.service';
import { FxService } from '../../core/feedback/fx.service';
import { SoundService } from '../../core/feedback/sound.service';
import { HapticsService } from '../../core/feedback/haptics.service';
import { ToastService } from '../../core/feedback/toast.service';
import { dayIndex, mulberry32 } from '../../core/utils/seed';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { CARE_LIMIT, xpToNext } from '../../game/model/save';
import { evolutionOptions } from '../../game/evolution/digivolve';
import { MINIGAMES, pool, DIGIDLE_TRIES } from '../../game/minigames/minigames';
import { combatPower } from '../../game/model/stats';

type Mood = 'idle' | 'happy' | 'train' | 'eat';

/** Home: the Digivice. Partner on an LCD, daily care, the daily board and quick continues. */
@Component({
  selector: 'app-digivice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite, LowerCasePipe, UpperCasePipe],
  templateUrl: './digivice-page.html',
  styleUrl: './digivice-page.scss',
})
export class DigivicePage implements OnDestroy {
  private readonly router = inject(Router);
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly player = inject(PlayerService);
  private readonly fx = inject(FxService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);
  private readonly toasts = inject(ToastService);
  private readonly lcd = viewChild<ElementRef<HTMLElement>>('lcd');
  private moodTimer: ReturnType<typeof setTimeout> | null = null;
  private trainStart = 0;

  protected readonly profile = this.player.profile;
  protected readonly streak = this.player.streak;
  protected readonly partner = this.game.partner;
  protected readonly entry = this.game.partnerEntry;
  protected readonly care = this.game.care;
  protected readonly daily = this.game.daily;
  protected readonly run = this.game.run;
  protected readonly careLimit = CARE_LIMIT;
  protected readonly mood = signal<Mood>('idle');
  protected readonly speech = signal('');
  protected readonly training = signal(false);
  protected readonly trainResult = signal<string | null>(null);
  protected readonly scanning = signal(false);

  protected readonly name = computed(() => {
    const p = this.partner();
    return p ? this.game.displayName(p) : '';
  });
  protected readonly stage = computed(() => {
    const e = this.entry();
    return e ? `${e.level ?? 'Unknown'} · ${TIER_LABELS[e.tier]}` : '';
  });
  protected readonly xpPct = computed(() => {
    const p = this.partner();
    return p ? Math.round((p.xp / xpToNext(p.level)) * 100) : 0;
  });
  protected readonly power = computed(() => {
    const p = this.partner();
    const e = this.entry();
    return p && e ? combatPower(e, p.level) : 0;
  });
  protected readonly hearts = computed(() => {
    const bond = this.partner()?.bond ?? 0;
    return Array.from({ length: 5 }, (_, i) => (bond >= (i + 1) * 20 ? 'full' : bond > i * 20 ? 'half' : 'empty'));
  });
  protected readonly evoReady = computed(() => {
    const index = this.dex.index();
    const p = this.partner();
    if (!index || !p) return null;
    return evolutionOptions(index, this.game.save(), p).find((o) => o.ready) ?? null;
  });
  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 5 ? 'Late night, ' : h < 12 ? 'Good morning, ' : h < 18 ? 'Hey, ' : 'Good evening, ';
  });

  /** Today's wild signal: a seeded Digimon to scan once per day. */
  protected readonly wild = computed(() => {
    const index = this.dex.index();
    if (!index) return null;
    const p = pool(index, 2).filter((e) => e.tier >= 2 && e.tier <= 4);
    return p[Math.floor(mulberry32(dayIndex() * 7 + 3)() * p.length)] ?? null;
  });
  protected readonly digidleState = computed(() => {
    const d = this.daily();
    if (d.digidleSolved) return { label: 'Solved!', done: true };
    if (d.digidleGuesses.length >= DIGIDLE_TRIES) return { label: 'Out of tries', done: true };
    return { label: d.digidleGuesses.length ? `${d.digidleGuesses.length}/${DIGIDLE_TRIES} guesses` : 'New puzzle', done: false };
  });
  protected readonly featuredGames = MINIGAMES.filter((g) => !g.daily).slice(0, 4);

  ngOnDestroy(): void {
    if (this.moodTimer) clearTimeout(this.moodTimer);
  }

  protected left(action: 'train' | 'feed' | 'play'): number {
    return this.game.careLeft(action);
  }

  // --- Care actions ------------------------------------------------------------------------------

  protected startTrain(): void {
    if (!this.partner() || this.game.careLeft('train') <= 0 || this.training()) return;
    this.training.set(true);
    this.trainResult.set(null);
    this.trainStart = performance.now();
    this.sound.play('select');
  }

  /** Stop the sweeping needle: the closer to the center, the bigger the XP. */
  protected async stopTrain(): Promise<void> {
    const p = this.partner();
    if (!this.training() || !p) return;
    const t = ((performance.now() - this.trainStart) % 1400) / 1400;
    const pos = t < 0.5 ? t * 2 : 2 - t * 2; // 0 → 1 → 0
    const accuracy = 1 - Math.abs(pos - 0.5) * 2; // 1 at center
    const grade = accuracy > 0.9 ? 'PERFECT!' : accuracy > 0.65 ? 'GREAT' : accuracy > 0.35 ? 'GOOD' : 'MISS…';
    const xp = Math.round((8 + p.level * 2.5) * (0.4 + accuracy * 1.2));
    this.training.set(false);
    this.game.useCare('train');
    const ups = this.game.gainXp([p.uid], xp);
    this.game.addBond(p.uid, 2);
    this.trainResult.set(`${grade} +${xp} XP`);
    this.setMood('train', grade === 'MISS…' ? 'Hmph! Again!' : 'Hyah!');
    this.sound.play(accuracy > 0.9 ? 'crit' : 'hit');
    this.haptics.vibrate(accuracy > 0.9 ? 'success' : 'tap');
    const lcd = this.lcd()?.nativeElement;
    if (lcd && accuracy > 0.65) this.fx.burst(lcd, 'sparks', accuracy > 0.9 ? 40 : 18);
    for (const up of ups) {
      this.sound.play('levelup');
      this.toasts.reward(`${up.name} reached Lv ${up.to}!`, 'Stronger every day.', '⬆️');
    }
    await this.progress.syncAchievements();
  }

  protected feed(): void {
    const p = this.partner();
    if (!p || this.game.careLeft('feed') <= 0) return;
    this.game.useCare('feed');
    const meat = this.game.useItem('meat');
    this.game.addBond(p.uid, meat ? 10 : 5);
    this.setMood('eat', meat ? 'Sirloin! ♥♥' : 'Munch munch ♥');
    this.sound.play('heal');
    this.haptics.vibrate('reward');
    const lcd = this.lcd()?.nativeElement;
    if (lcd) this.fx.burst(lcd, 'hearts', meat ? 14 : 8);
  }

  protected play(): void {
    const p = this.partner();
    if (!p) return;
    if (this.game.careLeft('play') > 0) {
      this.game.useCare('play');
      this.game.addBond(p.uid, 4);
    }
    const games = MINIGAMES.filter((g) => !g.daily);
    const game = games[Math.floor(Math.random() * games.length)];
    void this.router.navigate(['/play', game.id]);
  }

  protected poke(): void {
    const lines = ['!', '♪', 'Tamer!', '…zzz?', 'Let’s battle!', 'Hungry…', '♥'];
    this.setMood('happy', lines[Math.floor(Math.random() * lines.length)]);
    this.sound.play('tap');
  }

  // --- Daily -----------------------------------------------------------------------------------

  protected async scanWild(event: Event): Promise<void> {
    const wild = this.wild();
    if (!wild || this.care().scanned || this.scanning()) return;
    this.scanning.set(true);
    this.sound.play('charge');
    await new Promise((r) => setTimeout(r, 1100));
    this.game.markScanned();
    this.game.markSeen([wild.id]);
    this.scanning.set(false);
    this.sound.play('reward');
    this.fx.burst(event.target as Element, 'data', 40);
    await this.progress.grant({ bits: 25, fragments: [wild.id], fragmentAmount: 3, source: event.target as Element });
    this.toasts.reward(`Scanned ${wild.name}!`, '+3 data fragments · +25 bits', '📡');
  }

  private setMood(mood: Mood, text: string): void {
    this.mood.set(mood);
    this.speech.set(text);
    if (this.moodTimer) clearTimeout(this.moodTimer);
    this.moodTimer = setTimeout(() => {
      this.mood.set('idle');
      this.speech.set('');
    }, 2200);
  }
}
