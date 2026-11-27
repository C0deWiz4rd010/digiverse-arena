import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import type { DexEntry } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { GateService } from '../../core/game/gate.service';
import { ProgressService } from '../../core/game/progress.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { SoundService } from '../../core/feedback/sound.service';
import { ToastService } from '../../core/feedback/toast.service';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import {
  ROWS,
  availableNodes,
  chipById,
  digivolveMember,
  eggFor,
  enterNode,
  eventFor,
  healSquad,
  maxHpOf,
  resolveEvent,
  runEvolutions,
  shopChips,
  type RunEvent,
  type RunRewards,
} from '../../game/run/run-engine';
import type { ChipDef, NodeKind, RunMember, RunNode, RunState } from '../../game/run/run-types';
import { combatStats } from '../../game/model/stats';

type Modal =
  | { kind: 'event'; node: RunNode; event: RunEvent; outcome: string | null }
  | { kind: 'rest'; node: RunNode; outcome: string | null }
  | { kind: 'shop'; node: RunNode; chips: ChipDef[] }
  | { kind: 'egg'; node: RunNode; egg: DexEntry; outcome: string | null }
  | { kind: 'evolve' }
  | { kind: 'end'; rewards: RunRewards | null }
  | { kind: 'abandon' };

export const NODE_INFO: Record<NodeKind, { icon: string; label: string }> = {
  battle: { icon: '⚔️', label: 'Battle' },
  elite: { icon: '☠️', label: 'Elite' },
  event: { icon: '❓', label: 'Event' },
  rest: { icon: '🛠️', label: 'Recovery' },
  shop: { icon: '💠', label: 'Data Shop' },
  egg: { icon: '🥚', label: 'Wild Egg' },
  boss: { icon: '👑', label: 'Boss' },
};

@Component({
  selector: 'app-run',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite],
  templateUrl: './run-page.html',
  styleUrl: './run-page.scss',
})
export class RunPage {
  private readonly router = inject(Router);
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly gate = inject(GateService);
  private readonly progress = inject(ProgressService);
  private readonly cinematic = inject(CinematicService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);

  protected readonly nodeInfo = NODE_INFO;
  protected readonly legendKinds: NodeKind[] = ['battle', 'elite', 'event', 'rest', 'shop', 'egg', 'boss'];
  protected readonly rows = ROWS;
  protected readonly run = this.game.run;
  protected readonly modal = signal<Modal | null>(null);
  protected readonly claiming = signal(false);
  /** Last run state, kept for the summary after the run is cleared. */
  protected readonly snapshot = signal<RunState | null>(null);

  protected readonly available = computed(() => {
    const r = this.run();
    return new Set(r ? availableNodes(r).map((n) => n.id) : []);
  });
  protected readonly acts = computed(() => {
    const r = this.run();
    const index = this.dex.index();
    if (!r || !index) return [];
    return r.fieldIds.map((fieldId, i) => {
      const act = i + 1;
      const nodes = r.nodes.filter((n) => n.act === act);
      const field = index.fieldById.get(fieldId);
      const byId = new Map(nodes.map((n) => [n.id, n]));
      const links = nodes.flatMap((n) =>
        n.next
          .map((id) => byId.get(id))
          .filter((t): t is RunNode => !!t)
          .map((t) => ({
            key: `${n.id}-${t.id}`,
            x1: n.x * 100,
            y1: this.rowY(n.row),
            x2: t.x * 100,
            y2: this.rowY(t.row),
            walked: r.visited.includes(n.id) && r.visited.includes(t.id),
            open: r.currentId === n.id,
          })),
      );
      return { act, field, nodes, links, locked: act > r.act };
    });
  });
  protected readonly squad = computed(() => {
    const r = this.run();
    const index = this.dex.index();
    if (!r || !index) return [];
    return r.squad.map((m) => ({ member: m, entry: index.byId.get(m.dexId) as DexEntry, max: maxHpOf(index, m) }));
  });
  protected readonly chips = computed(() => (this.run()?.chips ?? []).map((id) => chipById(id)).filter((c): c is ChipDef => !!c));
  protected readonly evolutions = computed(() => {
    const r = this.run();
    const index = this.dex.index();
    return r && index && r.status === 'active' ? runEvolutions(index, r) : [];
  });

  constructor() {
    const r = this.run();
    if (!r) {
      void this.router.navigate(['/gate']);
      return;
    }
    if (r.status !== 'active') this.modal.set({ kind: 'end', rewards: null });
  }

  protected rowY(row: number): number {
    return 8 + (row / (ROWS - 1)) * 84;
  }

  protected nodeState(node: RunNode): 'current' | 'open' | 'visited' | 'locked' {
    const r = this.run();
    if (!r) return 'locked';
    if (r.currentId === node.id) return 'current';
    if (this.available().has(node.id)) return 'open';
    if (r.visited.includes(node.id)) return 'visited';
    return 'locked';
  }

  protected hpPct(m: { member: RunMember; max: number }): number {
    return Math.max(0, Math.round((m.member.hp / m.max) * 100));
  }

  // --- Node entry -------------------------------------------------------------------------------

  protected enter(node: RunNode): void {
    const r = this.run();
    const index = this.dex.index();
    if (!r || !index || !this.available().has(node.id)) return;
    this.sound.play('select');
    const next = enterNode(r, node.id);
    this.game.setRun(next);
    switch (node.kind) {
      case 'battle':
      case 'elite':
      case 'boss':
        this.gate.runBattle(node);
        break;
      case 'event':
        this.modal.set({ kind: 'event', node, event: eventFor(index, next, node), outcome: null });
        break;
      case 'rest':
        this.modal.set({ kind: 'rest', node, outcome: null });
        break;
      case 'shop':
        this.modal.set({ kind: 'shop', node, chips: shopChips(next, node) });
        break;
      case 'egg':
        this.modal.set({ kind: 'egg', node, egg: eggFor(index, next, node), outcome: null });
        break;
    }
  }

  // --- Modals -------------------------------------------------------------------------------------

  protected async choose(choiceId: string): Promise<void> {
    const m = this.modal();
    const r = this.run();
    const index = this.dex.index();
    if (m?.kind !== 'event' || !r || !index || m.outcome) return;
    const result = resolveEvent(index, r, m.event, choiceId);
    this.game.setRun(result.run);
    if (result.fragments.length) await this.progress.grant({ fragments: result.fragments, quiet: true });
    const partner = this.game.partner();
    if (result.bond && partner) this.game.addBond(partner.uid, result.bond);
    this.sound.play('reward');
    this.modal.set({ ...m, outcome: result.text });
  }

  protected rest(action: 'heal' | 'train'): void {
    const m = this.modal();
    const r = this.run();
    const index = this.dex.index();
    if (m?.kind !== 'rest' || !r || !index || m.outcome) return;
    if (action === 'heal') {
      this.game.setRun(healSquad(index, healSquad(index, r, 0.25, true), 0.25));
      this.sound.play('heal');
      this.modal.set({ ...m, outcome: 'Your squad rests and recovers HP.' });
    } else {
      this.game.setRun({ ...r, squad: r.squad.map((s) => ({ ...s, level: Math.min(50, s.level + 1) })) });
      this.sound.play('levelup');
      this.modal.set({ ...m, outcome: 'Hard training! Every member gained a level.' });
    }
  }

  protected buyChip(chip: ChipDef): void {
    const r = this.run();
    if (!r || r.data < chip.price || r.chips.includes(chip.id)) return;
    this.game.setRun({ ...r, data: r.data - chip.price, chips: [...r.chips, chip.id] });
    this.sound.play('coin');
    this.toasts.success(`${chip.name} installed`, chip.description, chip.icon);
  }

  protected buyDisk(): void {
    const r = this.run();
    if (!r || r.data < 30) return;
    this.game.setRun({ ...r, data: r.data - 30, disks: r.disks + 1 });
    this.sound.play('coin');
  }

  protected owns(chip: ChipDef): boolean {
    return this.run()?.chips.includes(chip.id) ?? false;
  }

  protected async takeEgg(recruit: boolean): Promise<void> {
    const m = this.modal();
    const r = this.run();
    if (m?.kind !== 'egg' || !r || m.outcome) return;
    this.game.markSeen([m.egg.id]);
    if (recruit && r.squad.length < 3) {
      const level = Math.max(1, Math.round(r.squad.reduce((s, x) => s + x.level, 0) / r.squad.length));
      const member: RunMember = {
        key: `egg-${r.visited.length}`,
        dexId: m.egg.id,
        level,
        xp: 0,
        hp: combatStats(m.egg, level).hp,
        ownedUid: null,
      };
      this.game.setRun({ ...r, squad: [...r.squad, member] });
      this.sound.play('hatch');
      this.modal.set({ ...m, outcome: `${m.egg.name} hatched and joined your squad for this run!` });
    } else {
      await this.progress.grant({ fragments: [m.egg.id], fragmentAmount: 4, quiet: true });
      this.sound.play('reward');
      this.modal.set({ ...m, outcome: `You absorbed the egg's data: +4 ${m.egg.name} fragments.` });
    }
  }

  protected useDisk(): void {
    const r = this.run();
    const index = this.dex.index();
    if (!r || !index || r.disks <= 0) return;
    this.game.setRun({ ...healSquad(index, r, 0.5, true), disks: r.disks - 1 });
    this.sound.play('heal');
    this.toasts.success('Recovery Disk used', 'Squad healed by 50%.', '💾');
  }

  protected async evolve(member: RunMember, target: DexEntry): Promise<void> {
    const r = this.run();
    const index = this.dex.index();
    const from = index?.byId.get(member.dexId);
    if (!r || !index || !from) return;
    this.modal.set(null);
    await this.cinematic.play({ kind: 'digivolve', from, to: target });
    this.game.setRun(digivolveMember(index, this.run() ?? r, member.key, target.id));
    this.game.markSeen([target.id]);
    this.game.bump('digivolutions');
    await this.progress.syncAchievements();
  }

  protected close(): void {
    this.modal.set(null);
    const r = this.run();
    if (r && r.status !== 'active') this.modal.set({ kind: 'end', rewards: null });
  }

  protected async claim(): Promise<void> {
    if (this.claiming()) return;
    this.claiming.set(true);
    this.snapshot.set(this.run());
    const rewards = await this.gate.finishRun();
    this.claiming.set(false);
    this.modal.set({ kind: 'end', rewards });
  }

  protected async abandon(): Promise<void> {
    const current = this.run();
    this.snapshot.set(current ? { ...current, status: current.status === 'active' ? 'lost' : current.status } : null);
    const rewards = await this.gate.finishRun(true);
    this.modal.set({ kind: 'end', rewards });
  }

  protected leave(): void {
    this.modal.set(null);
    void this.router.navigate(['/gate']);
  }

  protected dexName(id: number): string {
    return this.dex.get(id)?.name ?? '';
  }
}
