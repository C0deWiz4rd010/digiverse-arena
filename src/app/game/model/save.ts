/**
 * The persistent game save — everything the tamer owns and has discovered. Pure data + helpers so
 * it can be unit tested, exported and migrated without Angular.
 */
import type { RunState } from '../run/run-types';

export type ItemId =
  | 'meat'
  | 'recovery-disk'
  | 'x-program'
  | 'digimental'
  | 'dna-charge'
  | 'gate-key'
  | 'digi-egg';

export interface ItemDef {
  id: ItemId;
  name: string;
  icon: string;
  description: string;
}

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  meat: { id: 'meat', name: 'Sirloin Data', icon: '🍖', description: 'Feed your partner: +8 bond.' },
  'recovery-disk': {
    id: 'recovery-disk',
    name: 'Recovery Disk',
    icon: '💾',
    description: 'Restores 50% HP to your whole squad during a Gate run.',
  },
  'x-program': {
    id: 'x-program',
    name: 'X-Program',
    icon: '🧬',
    description: 'Unlocks X-Antibody digivolutions.',
  },
  digimental: {
    id: 'digimental',
    name: 'Digimental',
    icon: '🥚',
    description: 'An ancient egg that triggers Armor digivolution.',
  },
  'dna-charge': {
    id: 'dna-charge',
    name: 'DNA Charge',
    icon: '🔗',
    description: 'Fuses two data streams — required for DNA (Jogress) digivolution.',
  },
  'gate-key': {
    id: 'gate-key',
    name: 'Gate Key',
    icon: '🗝️',
    description: 'Opens the Weekly Boss Gate and buys Tamer Protocols.',
  },
  'digi-egg': {
    id: 'digi-egg',
    name: 'Digi-Egg',
    icon: '🥚',
    description: 'Hatches into a random Fresh Digimon.',
  },
};

export type Origin = 'hatch' | 'digitize' | 'run' | 'gift' | 'legacy';

export interface OwnedDigimon {
  uid: string;
  dexId: number;
  nickname: string;
  level: number;
  xp: number;
  bond: number;
  obtainedAt: number;
  origin: Origin;
  /** Dex ids of earlier forms of this individual (oldest first). */
  history: number[];
}

export interface DexProgress {
  /** Data fragments collected. */
  f: number;
  /** First seen (ms). */
  s: number;
  /** Owned at least once (1). */
  o?: 1;
}

export interface CareState {
  day: number;
  train: number;
  feed: number;
  play: number;
  scanned: boolean;
}

export interface DailyState {
  day: number;
  digidleGuesses: number[];
  digidleSolved: boolean;
  dailyGateCleared: boolean;
}

export interface MinigameRecord {
  best: number;
  plays: number;
  wins: number;
}

export interface GameStats {
  battlesWon: number;
  battlesLost: number;
  runsStarted: number;
  runsCleared: number;
  bossesDefeated: number;
  digivolutions: number;
  hatched: number;
  digitized: number;
  minigameWins: number;
  bestRunDepth: number;
  warps: number;
}

export interface GameSave {
  version: 1;
  roster: OwnedDigimon[];
  partnerUid: string | null;
  squad: string[];
  dex: Record<number, DexProgress>;
  items: Partial<Record<ItemId, number>>;
  care: CareState;
  daily: DailyState;
  minigames: Record<string, MinigameRecord>;
  run: RunState | null;
  protocols: Record<string, number>;
  stats: GameStats;
}

export const FRAGMENTS_TO_DIGITIZE = 10;
export const MAX_LEVEL = 50;
export const MAX_SQUAD = 3;
export const CARE_LIMIT = 3;

export function emptyStats(): GameStats {
  return {
    battlesWon: 0,
    battlesLost: 0,
    runsStarted: 0,
    runsCleared: 0,
    bossesDefeated: 0,
    digivolutions: 0,
    hatched: 0,
    digitized: 0,
    minigameWins: 0,
    bestRunDepth: 0,
    warps: 0,
  };
}

export function defaultSave(): GameSave {
  return {
    version: 1,
    roster: [],
    partnerUid: null,
    squad: [],
    dex: {},
    items: { meat: 2, 'recovery-disk': 1 },
    care: { day: -1, train: 0, feed: 0, play: 0, scanned: false },
    daily: { day: -1, digidleGuesses: [], digidleSolved: false, dailyGateCleared: false },
    minigames: {},
    run: null,
    protocols: {},
    stats: emptyStats(),
  };
}

export function normalizeSave(input: unknown): GameSave {
  const base = defaultSave();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<GameSave>;
  const roster = Array.isArray(raw.roster) ? raw.roster.filter(isOwned) : [];
  const uids = new Set(roster.map((r) => r.uid));
  return {
    ...base,
    roster,
    partnerUid: raw.partnerUid && uids.has(raw.partnerUid) ? raw.partnerUid : (roster[0]?.uid ?? null),
    squad: Array.isArray(raw.squad) ? raw.squad.filter((u) => uids.has(u)).slice(0, MAX_SQUAD) : [],
    dex: raw.dex && typeof raw.dex === 'object' ? raw.dex : {},
    items: { ...(raw.items ?? base.items) },
    care: { ...base.care, ...(raw.care ?? {}) },
    daily: { ...base.daily, ...(raw.daily ?? {}) },
    minigames: { ...(raw.minigames ?? {}) },
    run: raw.run ?? null,
    protocols: { ...(raw.protocols ?? {}) },
    stats: { ...emptyStats(), ...(raw.stats ?? {}) },
  };
}

function isOwned(value: unknown): value is OwnedDigimon {
  const v = value as OwnedDigimon;
  return !!v && typeof v.uid === 'string' && typeof v.dexId === 'number';
}

// --- Progression math -------------------------------------------------------------------------

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return Math.round(18 + level * 10 + level * level * 0.6);
}

/** Applies XP, returning the new level/xp and how many levels were gained. */
export function applyXp(
  level: number,
  xp: number,
  gain: number,
): { level: number; xp: number; gained: number } {
  let l = level;
  let x = xp + Math.max(0, Math.round(gain));
  const start = l;
  while (l < MAX_LEVEL && x >= xpToNext(l)) {
    x -= xpToNext(l);
    l++;
  }
  if (l >= MAX_LEVEL) x = 0;
  return { level: l, xp: x, gained: l - start };
}

export function newUid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
