import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BattleSessionService, type BattleRequest, type BattleResultView } from '../../core/game/battle-session.service';
import { DexIndexService } from '../../core/dex/dex-index.service';
import type { DexEntry } from '../../core/dex/dex-index';
import { SoundService } from '../../core/feedback/sound.service';
import { HapticsService } from '../../core/feedback/haptics.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { FxService } from '../../core/feedback/fx.service';
import { SettingsService } from '../../core/settings/settings.service';
import { GameService } from '../../core/game/game.service';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import {
  act,
  active,
  autoCommand,
  canWarp,
  createBattle,
  effectiveness,
  forcedSwap,
  type BattleEvent,
  type BattleState,
  type Command,
  type Fighter,
  type Side,
} from '../../game/battle/battle-engine';
import { ELEMENT_ICONS, STATUS_INFO, type BattleSkill, type StatusId } from '../../game/model/stats';
import { warpForm } from '../../game/evolution/digivolve';

interface ViewFighter {
  key: string;
  entry: DexEntry;
  level: number;
  hp: number;
  maxHp: number;
  status: StatusId | null;
  fainted: boolean;
}

interface Popup {
  id: number;
  side: Side;
  text: string;
  kind: 'dmg' | 'crit' | 'heal' | 'miss' | 'super' | 'weak';
}

type Anim = '' | 'lunge' | 'hit' | 'faint' | 'enter' | 'guard' | 'glow';

const SPEED_KEY = 'digiverse-battle-speed';

@Component({
  selector: 'app-battle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  templateUrl: './battle-page.html',
  styleUrl: './battle-page.scss',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class BattlePage implements OnDestroy {
  private readonly router = inject(Router);
  private readonly session = inject(BattleSessionService);
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);
  private readonly haptics = inject(HapticsService);
  private readonly cinematic = inject(CinematicService);
  private readonly fx = inject(FxService);
  private readonly settings = inject(SettingsService);
  private readonly game = inject(GameService);
  private destroyed = false;
  private popupSeq = 0;
  private pendingNext: BattleState | null = null;

  protected readonly request = signal<BattleRequest | null>(this.session.pending());
  protected readonly state = signal<BattleState | null>(null);
  protected readonly view = signal<Record<string, ViewFighter>>({});
  protected readonly activeKey = signal<Record<Side, string>>({ player: '', enemy: '' });
  protected readonly soulView = signal(0);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly anim = signal<Record<Side, Anim>>({ player: '', enemy: '' });
  protected readonly popups = signal<Popup[]>([]);
  protected readonly flash = signal<'' | 'white' | 'red'>('');
  protected readonly shake = signal(false);
  protected readonly menu = signal<'main' | 'swap'>('main');
  protected readonly auto = signal(false);
  protected readonly speed = signal(readSpeed());
  protected readonly result = signal<BattleResultView | null>(null);
  protected readonly ended = signal<Side | null>(null);
  protected readonly elementIcons = ELEMENT_ICONS;
  protected readonly statusInfo = STATUS_INFO;

  protected readonly player = computed(() => this.view()[this.activeKey().player] ?? null);
  protected readonly enemy = computed(() => this.view()[this.activeKey().enemy] ?? null);
  protected readonly playerTeam = computed(() => this.teamView('player'));
  protected readonly enemyTeam = computed(() => this.teamView('enemy'));
  protected readonly activeFighter = computed(() => {
    const s = this.state();
    return s ? active(s, 'player') : null;
  });
  protected readonly skills = computed(() => this.activeFighter()?.skills ?? []);
  protected readonly bench = computed(() => {
    const s = this.state();
    if (!s) return [];
    return s.player.filter((f) => f.key !== s.activePlayer);
  });
  protected readonly warpReady = computed(() => {
    const s = this.state();
    const index = this.dex.index();
    return !!s && !!index && canWarp(s, index);
  });
  protected readonly warpTarget = computed(() => {
    const index = this.dex.index();
    const f = this.activeFighter();
    return index && f && !f.warped ? warpForm(index, f.entry) : null;
  });
  protected readonly forced = computed(() => this.state()?.phase === 'forced-swap');
  protected readonly canAct = computed(() => !this.busy() && !this.ended() && this.state()?.phase === 'command');

  constructor() {
    const req = this.request();
    if (!req) {
      void this.router.navigate(['/gate']);
      return;
    }
    const start = createBattle(req.setup);
    this.state.set(start);
    this.syncView(start);
    this.game.markSeen(start.enemy.map((f) => f.entry.id));
    void this.intro(start, req);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  // --- Commands ---------------------------------------------------------------------------------

  protected useSkill(skill: BattleSkill): void {
    const f = this.activeFighter();
    if (!f || f.cooldowns[skill.id] || !this.canAct()) return;
    this.sound.play('select');
    void this.run({ type: 'skill', skillId: skill.id });
  }

  protected guard(): void {
    if (!this.canAct()) return;
    this.sound.play('select');
    void this.run({ type: 'guard' });
  }

  protected warp(): void {
    if (!this.warpReady() || !this.canAct()) return;
    void this.run({ type: 'warp' });
  }

  protected swap(f: Fighter): void {
    const s = this.state();
    if (!s || f.fainted || this.busy()) return;
    this.menu.set('main');
    this.sound.play('select');
    if (s.phase === 'forced-swap') {
      const { state, events } = forcedSwap(s, f.key);
      void this.apply(state, events);
    } else if (s.phase === 'command') {
      void this.run({ type: 'swap', key: f.key });
    }
  }

  protected toggleAuto(): void {
    this.auto.update((a) => !a);
    if (this.auto() && this.canAct()) void this.run(autoCommand(this.state() as BattleState, this.dex.index() ?? undefined));
  }

  protected toggleSpeed(): void {
    const next = this.speed() === 1 ? 2 : this.speed() === 2 ? 3 : 1;
    this.speed.set(next);
    try {
      localStorage.setItem(SPEED_KEY, String(next));
    } catch {
      /* ignore */
    }
  }

  protected async flee(): Promise<void> {
    const req = this.request();
    const s = this.state();
    if (!req?.canFlee || !s || this.busy()) return;
    this.busy.set(true);
    this.message.set('Got away safely!');
    await this.wait(700);
    this.ended.set('enemy');
    this.result.set(await req.resolve(s, true));
    this.busy.set(false);
  }

  protected finish(): void {
    const req = this.request();
    this.session.clear();
    void this.router.navigate([req?.returnTo ?? '/gate']);
  }

  protected skillHint(skill: BattleSkill): 'super' | 'weak' | 'normal' {
    const s = this.state();
    return s && skill.kind !== 'support' ? effectiveness(s, skill) : 'normal';
  }

  protected cooldown(skill: BattleSkill): number {
    return this.activeFighter()?.cooldowns[skill.id] ?? 0;
  }

  protected dexEntry(id: number): DexEntry | undefined {
    return this.dex.get(id);
  }

  protected hpPct(f: ViewFighter | null): number {
    return f ? Math.max(0, Math.round((f.hp / f.maxHp) * 100)) : 0;
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.canAct()) return;
    const n = Number(event.key);
    if (n >= 1 && n <= this.skills().length) this.useSkill(this.skills()[n - 1]);
    else if (event.key.toLowerCase() === 'g') this.guard();
    else if (event.key.toLowerCase() === 'w') this.warp();
  }

  // --- Turn playback ---------------------------------------------------------------------------

  private async run(command: Command): Promise<void> {
    const s = this.state();
    if (!s) return;
    const { state, events } = act(s, command, this.dex.index() ?? undefined);
    await this.apply(state, events);
  }

  private async apply(next: BattleState, events: BattleEvent[]): Promise<void> {
    this.busy.set(true);
    this.pendingNext = next;
    for (const event of events) {
      if (this.destroyed) return;
      await this.playEvent(event);
    }
    this.state.set(next);
    this.syncView(next);
    this.busy.set(false);

    if (next.phase === 'over') {
      await this.onEnd(next);
    } else if (next.phase === 'forced-swap') {
      this.message.set('Choose your next Digimon!');
      this.menu.set('swap');
      if (this.auto()) {
        const pick = next.player.find((f) => !f.fainted);
        if (pick) setTimeout(() => this.swap(pick), 500 / this.speed());
      }
    } else {
      const f = active(next, 'player');
      this.message.set(`What will ${f.entry.name} do?`);
      if (this.auto()) setTimeout(() => this.canAct() && this.auto() && void this.run(autoCommand(next, this.dex.index() ?? undefined)), 350 / this.speed());
    }
  }

  private async playEvent(e: BattleEvent): Promise<void> {
    switch (e.type) {
      case 'announce':
        this.message.set(e.text);
        await this.wait(700);
        break;
      case 'skill': {
        this.message.set(`${e.name} used ${e.skill}!`);
        this.setAnim(e.side, 'lunge');
        this.sound.play('tap');
        await this.wait(420);
        this.setAnim(e.side, '');
        break;
      }
      case 'hit': {
        const crit = e.crit;
        this.setAnim(e.side, 'hit');
        this.updateView(e.key, { hp: e.hp });
        this.popup(e.side, crit ? `${e.amount}!` : `${e.amount}`, crit ? 'crit' : 'dmg');
        this.sound.play(crit ? 'crit' : 'hit');
        if (crit || e.effectiveness === 'super') {
          this.flash.set('white');
          this.shake.set(true);
          this.haptics.vibrate('error');
        }
        if (e.side === 'player') this.haptics.tap();
        await this.wait(380);
        if (e.effectiveness !== 'normal') {
          this.popup(e.side, e.effectiveness === 'super' ? 'SUPER EFFECTIVE!' : 'Not very effective…', e.effectiveness);
          this.message.set(e.effectiveness === 'super' ? "It's super effective!" : "It's not very effective…");
        }
        if (crit) this.message.set('A critical hit!');
        await this.wait(e.effectiveness !== 'normal' || crit ? 520 : 240);
        this.setAnim(e.side, '');
        this.flash.set('');
        this.shake.set(false);
        break;
      }
      case 'miss':
        this.popup(e.side, 'MISS', 'miss');
        this.message.set('The attack missed!');
        this.sound.play('miss');
        await this.wait(560);
        break;
      case 'heal':
        this.updateView(e.key, { hp: e.hp });
        this.popup(e.side, `+${e.amount}`, 'heal');
        this.sound.play('heal');
        await this.wait(520);
        break;
      case 'status':
        this.updateView(e.key, { status: e.status });
        this.message.set(e.text);
        await this.wait(620);
        break;
      case 'guard':
        this.setAnim(e.side, 'guard');
        this.message.set(`${this.view()[e.key]?.entry.name ?? 'It'} is guarding!`);
        await this.wait(520);
        this.setAnim(e.side, '');
        break;
      case 'swap':
        this.activeKey.update((k) => ({ ...k, [e.side]: e.key }));
        this.setAnim(e.side, 'enter');
        this.message.set(e.side === 'player' ? `Go, ${e.name}!` : `The enemy sends out ${e.name}!`);
        if (e.side === 'enemy') this.game.markSeen([this.view()[e.key]?.entry.id ?? 0]);
        await this.wait(650);
        this.setAnim(e.side, '');
        break;
      case 'warp': {
        this.message.set('DigiSoul overload!');
        await this.cinematic.play({ kind: 'warp', from: e.from, to: e.to });
        const f = this.lookup(e.key);
        this.updateView(e.key, { entry: e.to, maxHp: f?.maxHp, hp: f?.hp });
        this.game.markSeen([e.to.id]);
        this.game.bump('warps');
        this.setAnim('player', 'glow');
        await this.wait(500);
        this.setAnim('player', '');
        break;
      }
      case 'soul':
        this.soulView.set(e.value);
        if (e.value >= 100) this.sound.play('charge');
        break;
      case 'faint':
        this.setAnim(e.side, 'faint');
        this.updateView(e.key, { fainted: true, hp: 0 });
        this.message.set(`${e.name} fainted!`);
        this.sound.play('faint');
        await this.wait(900);
        break;
      case 'end':
        break;
    }
  }

  private async onEnd(final: BattleState): Promise<void> {
    const req = this.request();
    if (!req) return;
    this.ended.set(final.winner);
    if (final.winner === 'player') {
      this.message.set('Victory!');
      this.sound.play('fanfare');
      this.haptics.vibrate('levelup');
      this.fx.celebrate();
    } else {
      this.message.set('Your squad was defeated…');
      this.sound.play('error');
    }
    await this.wait(900);
    this.result.set(await req.resolve(final, false));
  }

  private async intro(start: BattleState, req: BattleRequest): Promise<void> {
    this.busy.set(true);
    this.message.set(req.title);
    this.setAnim('enemy', 'enter');
    this.setAnim('player', 'enter');
    await this.wait(900);
    this.setAnim('enemy', '');
    this.setAnim('player', '');
    this.busy.set(false);
    this.message.set(`What will ${active(start, 'player').entry.name} do?`);
  }

  // --- View helpers -----------------------------------------------------------------------------

  private syncView(s: BattleState): void {
    const map: Record<string, ViewFighter> = {};
    for (const f of [...s.player, ...s.enemy]) {
      map[f.key] = { key: f.key, entry: f.entry, level: f.level, hp: f.hp, maxHp: f.maxHp, status: f.status?.id ?? null, fainted: f.fainted };
    }
    this.view.set(map);
    this.activeKey.set({ player: s.activePlayer, enemy: s.activeEnemy });
    this.soulView.set(s.soul);
  }

  private lookup(key: string): Fighter | undefined {
    const s = this.pendingNext ?? this.state();
    return s ? [...s.player, ...s.enemy].find((f) => f.key === key) : undefined;
  }

  private updateView(key: string, patch: Partial<ViewFighter>): void {
    this.view.update((v) => (v[key] ? { ...v, [key]: { ...v[key], ...stripUndefined(patch) } } : v));
  }

  private teamView(side: Side): ViewFighter[] {
    return Object.values(this.view()).filter((f) => f.key.startsWith(side));
  }

  private setAnim(side: Side, anim: Anim): void {
    this.anim.update((a) => ({ ...a, [side]: anim }));
  }

  private popup(side: Side, text: string, kind: Popup['kind']): void {
    const id = ++this.popupSeq;
    this.popups.update((p) => [...p, { id, side, text, kind }]);
    setTimeout(() => this.popups.update((p) => p.filter((x) => x.id !== id)), 1100);
  }

  private wait(ms: number): Promise<void> {
    const factor = this.settings.motion() === 'off' ? 0.25 : 1 / this.speed();
    return new Promise((r) => setTimeout(r, ms * factor));
  }
}

function readSpeed(): number {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY));
    return v === 2 || v === 3 ? v : 1;
  } catch {
    return 1;
  }
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
