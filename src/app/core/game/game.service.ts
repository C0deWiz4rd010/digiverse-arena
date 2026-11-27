import { Injectable, computed, inject, signal } from '@angular/core';
import { digiDb } from '../cache/digi-db';
import { DexIndexService } from '../dex/dex-index.service';
import type { DexEntry } from '../dex/dex-index';
import { dayIndex } from '../utils/seed';
import { PlayerService } from '../player/player.service';
import {
  CARE_LIMIT,
  FRAGMENTS_TO_DIGITIZE,
  MAX_SQUAD,
  applyXp,
  defaultSave,
  newUid,
  normalizeSave,
  type GameSave,
  type GameStats,
  type ItemId,
  type MinigameRecord,
  type Origin,
  type OwnedDigimon,
} from '../../game/model/save';
import { evolutionOptions } from '../../game/evolution/digivolve';
import type { RunState } from '../../game/run/run-types';

const SAVE_KEY = 'game';

export interface LevelUp {
  uid: string;
  name: string;
  from: number;
  to: number;
}

export interface FragmentGain {
  dexId: number;
  amount: number;
  total: number;
  /** Enough fragments to digitize now. */
  ready: boolean;
}

/**
 * The tamer's game state: roster, dex discoveries, items, daily care, minigame records and the
 * active Gate run. One reactive save document persisted to IndexedDB (debounced).
 */
@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly dex = inject(DexIndexService);
  private readonly player = inject(PlayerService);
  private readonly state = signal<GameSave>(defaultSave());
  private readonly ready = signal(false);
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  readonly save = this.state.asReadonly();
  readonly loaded = this.ready.asReadonly();
  readonly roster = computed(() => this.state().roster);
  readonly partner = computed(() => {
    const s = this.state();
    return s.roster.find((r) => r.uid === s.partnerUid) ?? s.roster[0] ?? null;
  });
  readonly partnerEntry = computed(() => {
    const p = this.partner();
    return p ? (this.dex.index()?.byId.get(p.dexId) ?? null) : null;
  });
  readonly squad = computed(() => {
    const s = this.state();
    const members = s.squad
      .map((uid) => s.roster.find((r) => r.uid === uid))
      .filter((r): r is OwnedDigimon => !!r);
    return members.length ? members : this.partner() ? [this.partner() as OwnedDigimon] : [];
  });
  readonly items = computed(() => this.state().items);
  readonly stats = computed(() => this.state().stats);
  readonly run = computed(() => this.state().run);
  readonly seenCount = computed(() => Object.keys(this.state().dex).length);
  readonly ownedCount = computed(() => Object.values(this.state().dex).filter((d) => d.o).length);
  readonly hasStarted = computed(() => this.state().roster.length > 0);
  readonly digivolveReady = computed(() => {
    const index = this.dex.index();
    if (!index) return 0;
    const s = this.state();
    return s.roster.filter((r) => evolutionOptions(index, s, r).some((o) => o.ready)).length;
  });
  readonly care = computed(() => {
    const care = this.state().care;
    return care.day === dayIndex() ? care : { day: dayIndex(), train: 0, feed: 0, play: 0, scanned: false };
  });
  readonly daily = computed(() => {
    const daily = this.state().daily;
    return daily.day === dayIndex()
      ? daily
      : { day: dayIndex(), digidleGuesses: [], digidleSolved: false, dailyGateCleared: false };
  });

  async init(): Promise<void> {
    if (this.ready()) return;
    try {
      const record = await digiDb.save.get(SAVE_KEY);
      if (record?.data) {
        this.state.set(normalizeSave(record.data));
      } else {
        await this.migrateLegacy();
      }
    } catch {
      // storage unavailable → fresh in-memory save
    }
    this.ready.set(true);
  }

  // --- Queries ---------------------------------------------------------------------------------

  owned(uid: string): OwnedDigimon | undefined {
    return this.state().roster.find((r) => r.uid === uid);
  }

  fragments(dexId: number): number {
    return this.state().dex[dexId]?.f ?? 0;
  }

  isSeen(dexId: number): boolean {
    return !!this.state().dex[dexId];
  }

  isOwned(dexId: number): boolean {
    return !!this.state().dex[dexId]?.o;
  }

  digitizeCost(dexId: number): number {
    return this.isOwned(dexId) ? FRAGMENTS_TO_DIGITIZE * 2 : FRAGMENTS_TO_DIGITIZE;
  }

  displayName(owned: OwnedDigimon): string {
    return owned.nickname || this.dex.get(owned.dexId)?.name || 'Digimon';
  }

  // --- Roster ----------------------------------------------------------------------------------

  /** Adds a Digimon to the roster (hatch, digitize, run recruit…). Returns the new individual. */
  addDigimon(dexId: number, origin: Origin, level = 1): OwnedDigimon {
    const owned: OwnedDigimon = {
      uid: newUid(),
      dexId,
      nickname: '',
      level,
      xp: 0,
      bond: origin === 'hatch' ? 10 : 0,
      obtainedAt: Date.now(),
      origin,
      history: [],
    };
    this.mutate((s) => {
      s.roster = [...s.roster, owned];
      s.dex = { ...s.dex, [dexId]: { f: s.dex[dexId]?.f ?? 0, s: s.dex[dexId]?.s ?? Date.now(), o: 1 } };
      if (!s.partnerUid) s.partnerUid = owned.uid;
      if (s.squad.length < MAX_SQUAD) s.squad = [...s.squad, owned.uid];
      if (origin === 'hatch') s.stats = { ...s.stats, hatched: s.stats.hatched + 1 };
      if (origin === 'digitize') s.stats = { ...s.stats, digitized: s.stats.digitized + 1 };
    });
    return owned;
  }

  release(uid: string): void {
    this.mutate((s) => {
      if (s.roster.length <= 1) return;
      s.roster = s.roster.filter((r) => r.uid !== uid);
      s.squad = s.squad.filter((u) => u !== uid);
      if (s.partnerUid === uid) s.partnerUid = s.roster[0]?.uid ?? null;
    });
  }

  rename(uid: string, nickname: string): void {
    this.updateOwned(uid, (o) => ({ ...o, nickname: nickname.trim().slice(0, 16) }));
  }

  setPartner(uid: string): void {
    this.mutate((s) => {
      if (!s.roster.some((r) => r.uid === uid)) return;
      s.partnerUid = uid;
      if (!s.squad.includes(uid)) s.squad = [uid, ...s.squad].slice(0, MAX_SQUAD);
    });
  }

  setSquad(uids: string[]): void {
    this.mutate((s) => {
      const valid = [...new Set(uids)].filter((u) => s.roster.some((r) => r.uid === u));
      s.squad = valid.slice(0, MAX_SQUAD);
    });
  }

  toggleSquad(uid: string): void {
    const squad = this.state().squad;
    if (squad.includes(uid)) {
      if (squad.length > 1) this.setSquad(squad.filter((u) => u !== uid));
    } else if (squad.length < MAX_SQUAD) {
      this.setSquad([...squad, uid]);
    }
  }

  /** Grants XP to individuals; returns level-ups for celebration UI. */
  gainXp(uids: string[], amount: number): LevelUp[] {
    const ups: LevelUp[] = [];
    this.mutate((s) => {
      s.roster = s.roster.map((o) => {
        if (!uids.includes(o.uid)) return o;
        const next = applyXp(o.level, o.xp, amount);
        if (next.gained > 0) ups.push({ uid: o.uid, name: this.displayName(o), from: o.level, to: next.level });
        return { ...o, level: next.level, xp: next.xp };
      });
    });
    return ups;
  }

  addBond(uid: string, amount: number): void {
    this.updateOwned(uid, (o) => ({ ...o, bond: Math.max(0, Math.min(100, o.bond + amount)) }));
  }

  /** Performs a digivolution if all requirements are met. Returns the new dex entry. */
  digivolve(uid: string, targetId: number): DexEntry | null {
    const index = this.dex.index();
    const owned = this.owned(uid);
    if (!index || !owned) return null;
    const option = evolutionOptions(index, this.state(), owned).find((o) => o.target.id === targetId);
    if (!option?.ready) return null;
    const item = option.requirements.find((r) => r.kind === 'item')?.item;
    this.mutate((s) => {
      if (item) s.items = { ...s.items, [item]: Math.max(0, (s.items[item] ?? 0) - 1) };
      s.roster = s.roster.map((o) =>
        o.uid === uid ? { ...o, dexId: targetId, history: [...o.history, o.dexId], bond: Math.min(100, o.bond + 5) } : o,
      );
      s.dex = { ...s.dex, [targetId]: { f: s.dex[targetId]?.f ?? 0, s: s.dex[targetId]?.s ?? Date.now(), o: 1 } };
      s.stats = { ...s.stats, digivolutions: s.stats.digivolutions + 1 };
    });
    return option.target;
  }

  // --- Dex & fragments ---------------------------------------------------------------------------

  markSeen(dexIds: number[]): void {
    const fresh = dexIds.filter((id) => !this.state().dex[id]);
    if (!fresh.length) return;
    this.mutate((s) => {
      const dex = { ...s.dex };
      for (const id of fresh) dex[id] = { f: 0, s: Date.now() };
      s.dex = dex;
    });
  }

  addFragments(dexIds: number[], amount = 1): FragmentGain[] {
    const gains = new Map<number, number>();
    for (const id of dexIds) gains.set(id, (gains.get(id) ?? 0) + amount);
    const result: FragmentGain[] = [];
    this.mutate((s) => {
      const dex = { ...s.dex };
      for (const [id, gain] of gains) {
        const prev = dex[id];
        const total = (prev?.f ?? 0) + gain;
        dex[id] = { ...(prev ?? { s: Date.now() }), f: total };
        const cost = prev?.o ? FRAGMENTS_TO_DIGITIZE * 2 : FRAGMENTS_TO_DIGITIZE;
        result.push({ dexId: id, amount: gain, total, ready: total >= cost });
      }
      s.dex = dex;
    });
    return result;
  }

  digitize(dexId: number): OwnedDigimon | null {
    const cost = this.digitizeCost(dexId);
    if (this.fragments(dexId) < cost) return null;
    this.mutate((s) => {
      const prev = s.dex[dexId];
      s.dex = { ...s.dex, [dexId]: { ...prev, f: prev.f - cost } };
    });
    return this.addDigimon(dexId, 'digitize', 1);
  }

  // --- Items -----------------------------------------------------------------------------------

  itemCount(item: ItemId): number {
    return this.state().items[item] ?? 0;
  }

  addItem(item: ItemId, amount = 1): void {
    this.mutate((s) => {
      s.items = { ...s.items, [item]: Math.max(0, (s.items[item] ?? 0) + amount) };
    });
  }

  useItem(item: ItemId): boolean {
    if (this.itemCount(item) <= 0) return false;
    this.addItem(item, -1);
    return true;
  }

  // --- Care (Digivice) -------------------------------------------------------------------------

  careLeft(action: 'train' | 'feed' | 'play'): number {
    return Math.max(0, CARE_LIMIT - this.care()[action]);
  }

  useCare(action: 'train' | 'feed' | 'play'): boolean {
    if (this.careLeft(action) <= 0) return false;
    this.mutate((s) => {
      const care = this.care();
      s.care = { ...care, [action]: care[action] + 1 };
    });
    return true;
  }

  markScanned(): void {
    this.mutate((s) => {
      s.care = { ...this.care(), scanned: true };
    });
  }

  // --- Daily -----------------------------------------------------------------------------------

  digidleGuess(dexId: number, solved: boolean): void {
    this.mutate((s) => {
      const daily = this.daily();
      s.daily = { ...daily, digidleGuesses: [...daily.digidleGuesses, dexId], digidleSolved: solved };
    });
  }

  markDailyGate(): void {
    this.mutate((s) => {
      s.daily = { ...this.daily(), dailyGateCleared: true };
    });
  }

  // --- Minigames, stats, run -------------------------------------------------------------------

  minigame(gameId: string): MinigameRecord {
    return this.state().minigames[gameId] ?? { best: 0, plays: 0, wins: 0 };
  }

  /** Records a minigame result. Returns true when it is a new personal best. */
  recordMinigame(gameId: string, score: number, won: boolean): boolean {
    const prev = this.minigame(gameId);
    const best = score > prev.best;
    this.mutate((s) => {
      s.minigames = {
        ...s.minigames,
        [gameId]: { best: Math.max(prev.best, score), plays: prev.plays + 1, wins: prev.wins + (won ? 1 : 0) },
      };
      if (won) s.stats = { ...s.stats, minigameWins: s.stats.minigameWins + 1 };
    });
    return best;
  }

  bump(stat: keyof GameStats, amount = 1): void {
    this.mutate((s) => {
      s.stats = { ...s.stats, [stat]: s.stats[stat] + amount };
    });
  }

  setStatMax(stat: keyof GameStats, value: number): void {
    if (value <= this.state().stats[stat]) return;
    this.mutate((s) => {
      s.stats = { ...s.stats, [stat]: value };
    });
  }

  setRun(run: RunState | null): void {
    this.mutate((s) => {
      s.run = run;
    });
  }

  protocolLevel(id: string): number {
    return this.state().protocols[id] ?? 0;
  }

  upgradeProtocol(id: string): void {
    this.mutate((s) => {
      s.protocols = { ...s.protocols, [id]: (s.protocols[id] ?? 0) + 1 };
    });
  }

  /** Bits + tamer XP reward (delegates to the player wallet). */
  reward(bits: number, tamerXp = bits): Promise<void> {
    return this.player.addBits(bits, tamerXp);
  }

  // --- Save management -------------------------------------------------------------------------

  exportData(): GameSave {
    return structuredClone(this.state());
  }

  async importData(data: unknown): Promise<void> {
    this.state.set(normalizeSave(data));
    await this.flush();
  }

  async reset(): Promise<void> {
    this.state.set(defaultSave());
    await digiDb.save.delete(SAVE_KEY).catch(() => undefined);
  }

  async flush(): Promise<void> {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    const data = this.state();
    await digiDb.save.put({ id: SAVE_KEY, data, updatedAt: Date.now() }).catch(() => undefined);
  }

  // --- internals -------------------------------------------------------------------------------

  private updateOwned(uid: string, fn: (o: OwnedDigimon) => OwnedDigimon): void {
    this.mutate((s) => {
      s.roster = s.roster.map((o) => (o.uid === uid ? fn(o) : o));
    });
  }

  private mutate(fn: (draft: GameSave) => void): void {
    const draft = { ...this.state() };
    fn(draft);
    this.state.set(draft);
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => void this.flush(), 250);
  }

  /** v1 saves had a partner id on the profile and favourites — carry them over. */
  private async migrateLegacy(): Promise<void> {
    const profile = this.player.profile();
    const favorites = await digiDb.favorites.toArray().catch(() => []);
    if (!profile.partnerId && !favorites.length) return;
    const save = defaultSave();
    const now = Date.now();
    for (const fav of favorites) save.dex[fav.id] = { f: 3, s: now };
    this.state.set(save);
    if (profile.partnerId) {
      const owned = this.addDigimon(profile.partnerId, 'legacy', 5);
      this.addBond(owned.uid, 20);
    }
    await this.flush();
  }
}
