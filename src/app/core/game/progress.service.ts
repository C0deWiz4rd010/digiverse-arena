import { Injectable, computed, inject } from '@angular/core';
import { digiDb } from '../cache/digi-db';
import { DexIndexService } from '../dex/dex-index.service';
import { FxService } from '../feedback/fx.service';
import { SoundService } from '../feedback/sound.service';
import { ToastService } from '../feedback/toast.service';
import { PlayerService } from '../player/player.service';
import { SettingsService } from '../settings/settings.service';
import { GameService, type FragmentGain } from './game.service';
import type { AchievementFacts } from '../../game/progression/achievements';
import { ITEMS, type ItemId } from '../../game/model/save';

export interface RewardInput {
  bits?: number;
  tamerXp?: number;
  /** Dex ids that receive fragments. */
  fragments?: number[];
  fragmentAmount?: number;
  items?: Partial<Record<ItemId, number>>;
  /** Element the reward visually flies from. */
  source?: Element | null;
  quiet?: boolean;
}

export interface FieldSeal {
  fieldId: number;
  name: string;
  image: string;
  owned: number;
  total: number;
  /** 0 none · 1 bronze (25%) · 2 silver (50%) · 3 gold (100%). */
  level: number;
}

/**
 * Orchestrates rewards (bits, fragments, items) with feedback (fly-to-wallet, sounds, toasts),
 * evaluates achievements, and handles whole-save export/import/reset.
 */
@Injectable({ providedIn: 'root' })
export class ProgressService {
  private readonly game = inject(GameService);
  private readonly player = inject(PlayerService);
  private readonly dex = inject(DexIndexService);
  private readonly fx = inject(FxService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);
  private readonly settings = inject(SettingsService);

  readonly fieldSeals = computed<FieldSeal[]>(() => {
    const index = this.dex.index();
    if (!index) return [];
    const save = this.game.save();
    return index.fields
      .filter((f) => f.name !== 'Unknown')
      .map((field) => {
        const members = index.entries.filter((e) => e.fields.includes(field.id));
        const owned = members.filter((e) => save.dex[e.id]?.o).length;
        const ratio = members.length ? owned / members.length : 0;
        return {
          fieldId: field.id,
          name: field.name,
          image: field.image,
          owned,
          total: members.length,
          level: ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : ratio >= 0.25 ? 1 : 0,
        };
      });
  });

  readonly facts = computed<AchievementFacts>(() => {
    const save = this.game.save();
    const index = this.dex.index();
    const tiers = save.roster.map((r) => index?.byId.get(r.dexId)?.tier ?? 0);
    return {
      stats: save.stats,
      owned: this.game.ownedCount(),
      seen: this.game.seenCount(),
      rosterSize: save.roster.length,
      maxLevel: Math.max(1, ...save.roster.map((r) => r.level)),
      maxTier: Math.max(0, ...tiers),
      fieldSeals: this.fieldSeals().reduce((sum, s) => sum + s.level, 0),
    };
  });

  /** Grants a bundle of rewards with feedback. Returns fragment gains for result screens. */
  async grant(input: RewardInput): Promise<FragmentGain[]> {
    const bits = Math.round(input.bits ?? 0);
    if (bits > 0) {
      await this.game.reward(bits, input.tamerXp ?? bits);
      if (!input.quiet) {
        this.sound.play('coin');
        this.fx.flyTo(input.source ?? { x: innerWidth / 2, y: innerHeight / 2 }, '#wallet', '💠', Math.min(8, 2 + Math.floor(bits / 15)));
      }
    } else if (input.tamerXp) {
      await this.player.addXp(input.tamerXp);
    }
    for (const [item, amount] of Object.entries(input.items ?? {}) as [ItemId, number][]) {
      if (!amount) continue;
      this.game.addItem(item, amount);
      if (!input.quiet) this.toasts.reward(`${ITEMS[item].name} ×${amount}`, ITEMS[item].description, ITEMS[item].icon);
    }
    let gains: FragmentGain[] = [];
    if (input.fragments?.length) {
      gains = this.game.addFragments(input.fragments, input.fragmentAmount ?? 1);
      const ready = gains.filter((g) => g.ready && g.total - g.amount < this.game.digitizeCost(g.dexId));
      for (const g of ready.slice(0, 2)) {
        const name = this.dex.get(g.dexId)?.name ?? 'A Digimon';
        this.toasts.reward('Ready to digitize!', `${name} has enough data fragments. Visit your Roster.`, '🧩');
      }
    }
    await this.syncAchievements();
    return gains;
  }

  async syncAchievements(): Promise<void> {
    const unlocked = await this.player.syncAchievements(this.facts());
    for (const def of unlocked) {
      this.sound.play('levelup');
      this.toasts.reward(`Achievement: ${def.title}`, `${def.description} +${def.rewardBits} bits`, def.icon);
    }
  }

  // --- Save management ---------------------------------------------------------------------------

  exportAll(): string {
    return JSON.stringify({
      app: 'digiverse-arena',
      version: 2,
      player: JSON.parse(this.player.exportSave()),
      game: this.game.exportData(),
    });
  }

  async importAll(json: string): Promise<boolean> {
    try {
      const parsed = JSON.parse(json) as { player?: unknown; game?: unknown; profile?: unknown };
      const playerJson = parsed.player ? JSON.stringify(parsed.player) : json;
      const ok = await this.player.importSave(playerJson);
      if (!ok) return false;
      if (parsed.game) await this.game.importData(parsed.game);
      return true;
    } catch {
      return false;
    }
  }

  async resetAll(): Promise<void> {
    await Promise.all([
      digiDb.profile.clear(),
      digiDb.achievements.clear(),
      digiDb.favorites.clear(),
      digiDb.notes.clear(),
    ]).catch(() => undefined);
    await this.game.reset();
    this.player.resetLocal();
    this.settings.reset();
  }
}
