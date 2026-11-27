import Dexie, { type Table } from 'dexie';
import type { Digimon, MetaEntry } from '../models/digimon';

interface CachedDigimon {
  id: number;
  data: Digimon;
  cachedAt: number;
}

interface CachedMeta {
  resource: string;
  data: MetaEntry[];
  cachedAt: number;
}

export interface SettingsRecord {
  id: string;
  value: unknown;
}

export interface FavoriteRecord {
  id: number;
  name: string;
  image: string | null;
  createdAt: number;
}

export interface DigimonNoteRecord {
  digimonId: number;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProfileRecord {
  id: 'local';
  data: unknown;
  updatedAt: number;
}

export interface AchievementRecord {
  id: string;
  unlockedAt: number;
}

/** The whole game save (roster, dex progress, items, run) as a single document. */
export interface SaveRecord {
  id: 'game';
  data: unknown;
  updatedAt: number;
}

/** Background-removed sprite (null blob = processing impossible, use original). */
export interface SpriteRecord {
  id: number;
  v: number;
  blob: Blob | null;
}

/**
 * IndexedDB storage. API caches (`digimon`, `meta`, `sprites`) are disposable; `profile`, `save`,
 * `achievements`, `favorites` and `notes` hold the tamer's progress.
 */
export class DigiDb extends Dexie {
  digimon!: Table<CachedDigimon, number>;
  meta!: Table<CachedMeta, string>;
  settings!: Table<SettingsRecord, string>;
  favorites!: Table<FavoriteRecord, number>;
  notes!: Table<DigimonNoteRecord, number>;
  profile!: Table<ProfileRecord, string>;
  achievements!: Table<AchievementRecord, string>;
  save!: Table<SaveRecord, string>;
  sprites!: Table<SpriteRecord, number>;

  constructor() {
    super('digiverse-arena');
    this.version(9).stores({
      digimon: 'id, cachedAt',
      meta: 'resource, cachedAt',
      teams: 'id, updatedAt, score',
      battles: 'id, createdAt, mode, winner',
      tournaments: 'id, tournamentId, status, updatedAt',
      mastery: 'id, updatedAt',
      settings: 'id',
      favorites: 'id, createdAt',
      notes: 'digimonId, updatedAt',
      campaign: 'id, updatedAt',
      miniGameRuns: 'id, gameId, result, createdAt',
      rivalRuns: 'id, rivalId, outcome, createdAt',
      expeditionRuns: 'id, expeditionId, fieldName, outcome, createdAt',
      skillForgeRuns: 'id, programId, outcome, createdAt',
      squadDrillRuns: 'id, missionId, outcome, createdAt',
      scouterDuelRuns: 'id, scenarioId, outcome, createdAt',
      profile: 'id, updatedAt',
      achievements: 'id, unlockedAt',
    });
    // 2.0 — "Tamer's Journey": legacy auto-battler tables are dropped.
    this.version(10).stores({
      digimon: 'id, cachedAt',
      meta: 'resource, cachedAt',
      settings: 'id',
      favorites: 'id, createdAt',
      notes: 'digimonId, updatedAt',
      profile: 'id, updatedAt',
      achievements: 'id, unlockedAt',
      save: 'id',
      sprites: 'id',
      teams: null,
      battles: null,
      tournaments: null,
      mastery: null,
      campaign: null,
      miniGameRuns: null,
      rivalRuns: null,
      expeditionRuns: null,
      skillForgeRuns: null,
      squadDrillRuns: null,
      scouterDuelRuns: null,
    });
  }
}

export const digiDb = new DigiDb();

/** Cache freshness window: 7 days. */
export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type { CachedDigimon, CachedMeta };
