import { Injectable, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DexIndexService } from '../dex/dex-index.service';
import type { DexEntry } from '../dex/dex-index';
import { dayIndex, mulberry32 } from '../utils/seed';
import { GameService } from './game.service';
import { ProgressService } from './progress.service';
import { BattleSessionService, type BattleResultView } from './battle-session.service';
import type { BattleState } from '../../game/battle/battle-engine';
import {
  applyBattle,
  elementBoosts,
  encounterFor,
  generateRun,
  runRewards,
  type RunRewards,
} from '../../game/run/run-engine';
import type { RunMode, RunNode, RunState } from '../../game/run/run-types';
import type { ItemId } from '../../game/model/save';

export interface ProtocolDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  max: number;
}

export const PROTOCOLS: readonly ProtocolDef[] = [
  { id: 'cache', name: 'Data Cache', icon: '💾', description: '+25 starting Data per level in Gate runs.', max: 3 },
  { id: 'medkit', name: 'Med Kit', icon: '💉', description: '+1 Recovery Disk at the start of each run per level.', max: 2 },
  { id: 'resonance', name: 'Soul Resonance', icon: '💫', description: '+15 starting DigiSoul in every battle per level.', max: 3 },
];

export function weekIndex(day = dayIndex()): number {
  return Math.floor((day + 3) / 7);
}

/** Starts battles & runs and turns their outcomes into progression. */
@Injectable({ providedIn: 'root' })
export class GateService {
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly session = inject(BattleSessionService);
  private readonly router = inject(Router);

  readonly weeklyDone = computed(() => !!this.game.save().protocols[`weekly-${weekIndex()}`]);

  /** Average level & tier of the current squad (for matchmaking). */
  squadProfile(): { level: number; tier: number } {
    const squad = this.game.squad();
    if (!squad.length) return { level: 1, tier: 0 };
    const level = squad.reduce((s, m) => s + m.level, 0) / squad.length;
    const tier = squad.reduce((s, m) => s + (this.dex.get(m.dexId)?.tier ?? 0), 0) / squad.length;
    return { level: Math.round(level), tier: Math.round(tier) };
  }

  // --- Quick battle ---------------------------------------------------------------------------

  quickBattle(): void {
    const index = this.dex.index();
    const squad = this.game.squad();
    if (!index || !squad.length) return;
    const seed = (Date.now() & 0x7fffffff) ^ 0x2f6b;
    const rng = mulberry32(seed);
    const { level, tier } = this.squadProfile();
    const fieldPool = index.fields.filter((f) => f.name !== 'Unknown');
    const field = fieldPool[Math.floor(rng() * fieldPool.length)];
    const pickTier = (t: number): DexEntry => {
      const pool = index.entries.filter((e) => e.tier === t && e.level !== null && e.fields.includes(field.id));
      const list = pool.length >= 3 ? pool : index.entries.filter((e) => e.tier === t && e.level !== null);
      return list[Math.floor(rng() * list.length)];
    };
    // Same stage as the squad; occasionally a stronger stage at a lower level once past Rookie.
    const enemies = squad.map(() => {
      const up = tier >= 2 && rng() < 0.2;
      const t = Math.max(0, Math.min(6, tier + (up ? 1 : 0)));
      return { entry: pickTier(t), level: Math.max(1, level - (up ? 3 : 1) + Math.floor(rng() * 2)) };
    });
    this.session.start({
      title: `A wild ${enemies[0].entry.name} appeared!`,
      subtitle: 'Quick Battle',
      fieldImage: field.image,
      fieldName: field.name,
      canFlee: true,
      returnTo: '/gate',
      setup: {
        seed,
        fieldId: field.id,
        player: squad.map((m) => ({ entry: this.dex.get(m.dexId) as DexEntry, level: m.level, ref: m.uid })),
        enemy: enemies,
        enemyBoost: 0.9,
        startSoul: this.game.protocolLevel('resonance') * 15,
      },
      resolve: (state, fled) => this.resolveSquadBattle(state, fled, enemies, 1),
    });
    void this.router.navigate(['/battle']);
  }

  // --- Weekly boss ----------------------------------------------------------------------------

  weeklyBoss(): DexEntry | null {
    const index = this.dex.index();
    if (!index) return null;
    const pool = index.entries.filter((e) => e.tier === 5 && e.id <= 700);
    return pool[Math.floor(mulberry32(weekIndex() * 977)() * pool.length)] ?? null;
  }

  startWeeklyBoss(): void {
    const boss = this.weeklyBoss();
    const squad = this.game.squad();
    if (!boss || !squad.length || this.weeklyDone()) return;
    const { level } = this.squadProfile();
    const bossLevel = Math.max(12, level + 6);
    const field = this.dex.index()?.fieldById.get(boss.fields[0]);
    const enemies = [{ entry: boss, level: bossLevel }];
    this.session.start({
      title: `${boss.name} descends!`,
      subtitle: 'Weekly Boss',
      fieldImage: field?.image,
      fieldName: field?.name,
      canFlee: true,
      returnTo: '/gate',
      setup: {
        seed: weekIndex() * 31 + Date.now() % 1000,
        fieldId: field?.id ?? null,
        player: squad.map((m) => ({ entry: this.dex.get(m.dexId) as DexEntry, level: m.level, ref: m.uid })),
        enemy: enemies,
        enemyBoost: 1.15,
        startSoul: 30 + this.game.protocolLevel('resonance') * 15,
      },
      resolve: async (state, fled) => {
        const view = await this.resolveSquadBattle(state, fled, enemies, 3);
        if (state.winner === 'player' && !fled) {
          this.game.upgradeProtocol(`weekly-${weekIndex()}`);
          const item: ItemId = (['digimental', 'x-program', 'dna-charge'] as const)[weekIndex() % 3];
          await this.progress.grant({ bits: 250, fragments: [boss.id], fragmentAmount: 3, items: { 'gate-key': 2, [item]: 1 } });
          view.lines.push({ icon: '👑', text: 'Weekly boss defeated! +250 bits, 2 Gate Keys and a rare item.' });
          this.game.bump('bossesDefeated');
        }
        return view;
      },
    });
    void this.router.navigate(['/battle']);
  }

  /** Shared aftermath for squad battles (quick & weekly). */
  private async resolveSquadBattle(
    state: BattleState,
    fled: boolean,
    enemies: { entry: DexEntry; level: number }[],
    multiplier: number,
  ): Promise<BattleResultView> {
    const won = state.winner === 'player' && !fled;
    const uids = state.player.map((f) => f.ref).filter((r): r is string => !!r);
    const avgLevel = enemies.reduce((s, e) => s + e.level, 0) / enemies.length;
    const lines: BattleResultView['lines'] = [];
    if (fled) {
      return { title: 'You escaped', lines: [{ icon: '💨', text: 'No rewards this time.' }], fragments: [] };
    }
    const xp = Math.round((won ? 14 + avgLevel * 4.5 : 6 + avgLevel * 1.5) * multiplier);
    const ups = this.game.gainXp(uids, xp);
    lines.push({ icon: '⭐', text: `Squad gained ${xp} XP` });
    for (const up of ups) lines.push({ icon: '⬆️', text: `${up.name} grew to Lv ${up.to}!` });
    let fragments: number[] = [];
    if (won) {
      uids.forEach((u) => this.game.addBond(u, 1));
      this.game.bump('battlesWon');
      fragments = enemies.map((e) => e.entry.id);
      const bits = Math.round((10 + avgLevel * 2) * multiplier);
      await this.progress.grant({ bits, fragments, quiet: true });
      lines.push({ icon: '💠', text: `+${bits} bits` });
    } else {
      this.game.bump('battlesLost');
      await this.progress.syncAchievements();
      lines.push({ icon: '💡', text: 'Tip: attack with attribute advantage (▲) and charge DigiSoul to Warp.' });
    }
    return { title: won ? 'Battle won!' : 'Defeated…', lines, fragments };
  }

  // --- Gate runs --------------------------------------------------------------------------------

  startRun(mode: RunMode): boolean {
    const index = this.dex.index();
    const squad = this.game.squad();
    if (!index || !squad.length) return false;
    const seed = mode === 'daily' ? dayIndex() * 7919 : (Date.now() & 0x7fffffff) ^ 0x51ed;
    let run = generateRun(
      index,
      seed,
      mode,
      squad.map((m) => ({ key: m.uid, dexId: m.dexId, level: m.level, xp: 0, ownedUid: m.uid })),
    );
    run = {
      ...run,
      data: run.data + this.game.protocolLevel('cache') * 25,
      disks: this.game.protocolLevel('medkit') + Math.min(1, this.game.itemCount('recovery-disk')),
    };
    if (this.game.itemCount('recovery-disk') > 0) this.game.useItem('recovery-disk');
    this.game.setRun(run);
    this.game.bump('runsStarted');
    void this.progress.syncAchievements();
    return true;
  }

  /** Starts the battle for a run node; the run is updated when the battle resolves. */
  runBattle(node: RunNode): void {
    const index = this.dex.index();
    const run = this.game.run();
    if (!index || !run) return;
    const enc = encounterFor(index, run, node);
    const field = index.fieldById.get(enc.fieldId);
    const members = run.squad.filter((m) => m.hp > 0);
    this.session.start({
      title: enc.title,
      subtitle: node.kind === 'boss' ? `Act ${node.act} Boss` : node.kind === 'elite' ? 'Elite Battle' : `Act ${node.act}`,
      fieldImage: field?.image,
      fieldName: field?.name,
      canFlee: false,
      returnTo: '/gate/run',
      setup: {
        seed: run.seed ^ node.row * 131 ^ node.act * 7,
        fieldId: enc.fieldId,
        player: members.map((m) => ({ entry: index.byId.get(m.dexId) as DexEntry, level: m.level, hp: m.hp, ref: m.key })),
        enemy: enc.enemies,
        enemyBoost: enc.boost,
        playerBoost: run.chips.includes('overclock') ? 1.12 : 1,
        elementBoost: elementBoosts(run.chips),
        startSoul: (run.chips.includes('soul-link') ? 45 : 0) + this.game.protocolLevel('resonance') * 15,
      },
      resolve: async (state) => {
        const current = this.game.run();
        if (!current) return { title: '', lines: [], fragments: [] };
        const hp: Record<string, number> = {};
        for (const f of state.player) if (f.ref) hp[f.ref] = f.hp;
        const defeated = state.enemy.filter((f) => f.fainted).map((f) => f.baseEntry.id);
        const outcome = applyBattle(index, current, { won: state.winner === 'player', hp, defeated, kind: node.kind });
        this.game.setRun(outcome.run);
        const lines: BattleResultView['lines'] = [];
        if (state.winner === 'player') {
          this.game.bump('battlesWon');
          if (node.kind === 'boss') this.game.bump('bossesDefeated');
          lines.push({ icon: '💾', text: `+${outcome.data} Data` });
          lines.push({ icon: '⭐', text: `Squad gained ${outcome.xp} run XP` });
          for (const up of outcome.levelUps) {
            lines.push({ icon: '⬆️', text: `${index.byId.get(up.dexId)?.name ?? 'Digimon'} → Lv ${up.to}` });
          }
          if (outcome.run.status === 'won') lines.push({ icon: '🏆', text: 'The Gate is conquered!' });
        } else {
          this.game.bump('battlesLost');
          lines.push({ icon: '💀', text: 'Your squad was wiped out. The run ends here.' });
        }
        return {
          title: state.winner === 'player' ? (node.kind === 'boss' ? 'Boss defeated!' : 'Victory!') : 'Run over',
          lines,
          fragments: state.winner === 'player' ? defeated : [],
        };
      },
    });
    void this.router.navigate(['/battle']);
  }

  /** Converts a finished (won/lost/abandoned) run into permanent rewards and clears it. */
  async finishRun(abandon = false): Promise<RunRewards | null> {
    const run = this.game.run();
    if (!run) return null;
    const final: RunState = abandon && run.status === 'active' ? { ...run, status: 'lost' } : run;
    const rewards = runRewards(final);
    const owned = final.squad.map((m) => m.ownedUid).filter((u): u is string => !!u);
    this.game.gainXp(owned, rewards.rosterXp);
    owned.forEach((u) => this.game.addBond(u, final.status === 'won' ? 6 : 2));
    // Everything met in the run is now "seen" (incl. temporary run evolutions).
    this.game.markSeen([...final.defeated, ...final.squad.map((m) => m.dexId)]);
    if (final.status === 'won') {
      this.game.bump('runsCleared');
      if (final.mode === 'daily') this.game.markDailyGate();
    }
    this.game.setStatMax('bestRunDepth', rewards.depth);
    const items: Partial<Record<ItemId, number>> = {};
    if (rewards.gateKeys) items['gate-key'] = rewards.gateKeys;
    if (rewards.item) items[rewards.item] = 1;
    await this.progress.grant({ bits: rewards.bits, fragments: rewards.fragments, items });
    this.game.setRun(null);
    return rewards;
  }

  buyProtocol(id: string): boolean {
    const def = PROTOCOLS.find((p) => p.id === id);
    if (!def) return false;
    const level = this.game.protocolLevel(id);
    const cost = level + 1;
    if (level >= def.max || this.game.itemCount('gate-key') < cost) return false;
    this.game.addItem('gate-key', -cost);
    this.game.upgradeProtocol(id);
    return true;
  }
}
