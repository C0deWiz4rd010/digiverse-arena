import type { GameStats } from '../model/save';

export type AchievementCategory = 'collector' | 'evolution' | 'battler' | 'explorer' | 'arcade' | 'dedication';

/** Everything achievements can measure. Built by {@link buildAchievementFacts}. */
export interface AchievementFacts {
  stats: GameStats;
  owned: number;
  seen: number;
  rosterSize: number;
  maxLevel: number;
  maxTier: number;
  fieldSeals: number;
}

/** Player-level inputs. */
export interface AchievementPlayerSnapshot {
  level: number;
  streak: number;
  lifetimeBits: number;
}

export interface AchievementDef {
  id: string;
  category: AchievementCategory;
  title: string;
  description: string;
  icon: string;
  target: number;
  rewardBits: number;
  rewardTitle?: string;
  metric: (facts: AchievementFacts, player: AchievementPlayerSnapshot) => number;
}

export interface AchievementProgress {
  def: AchievementDef;
  current: number;
  target: number;
  ratio: number;
  unlocked: boolean;
}

export const CATEGORY_LABELS: Record<AchievementCategory, string> = {
  collector: 'Collector',
  evolution: 'Evolution',
  battler: 'Battler',
  explorer: 'Gate Explorer',
  arcade: 'Arcade',
  dedication: 'Dedication',
};

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // Collector
  { id: 'seen-25', category: 'collector', title: 'First Contact', description: 'Discover 25 Digimon.', icon: '🔍', target: 25, rewardBits: 40, metric: (f) => f.seen },
  { id: 'seen-150', category: 'collector', title: 'Field Researcher', description: 'Discover 150 Digimon.', icon: '🛰️', target: 150, rewardBits: 150, rewardTitle: 'Researcher', metric: (f) => f.seen },
  { id: 'owned-10', category: 'collector', title: 'Growing Family', description: 'Own 10 different Digimon.', icon: '🧬', target: 10, rewardBits: 80, metric: (f) => f.owned },
  { id: 'owned-50', category: 'collector', title: 'Data Archivist', description: 'Own 50 different Digimon.', icon: '📚', target: 50, rewardBits: 300, rewardTitle: 'Archivist', metric: (f) => f.owned },
  { id: 'digitize-5', category: 'collector', title: 'Reconstructor', description: 'Digitize 5 Digimon from fragments.', icon: '🧩', target: 5, rewardBits: 90, metric: (f) => f.stats.digitized },
  { id: 'seal-1', category: 'collector', title: 'Field Seal', description: 'Earn your first Field Seal (25% of a field owned).', icon: '🏵️', target: 1, rewardBits: 120, metric: (f) => f.fieldSeals },
  // Evolution
  { id: 'evo-1', category: 'evolution', title: 'Digivolution!', description: 'Digivolve a Digimon for the first time.', icon: '✨', target: 1, rewardBits: 50, metric: (f) => f.stats.digivolutions },
  { id: 'evo-15', category: 'evolution', title: 'Evolution Expert', description: 'Perform 15 digivolutions.', icon: '🌟', target: 15, rewardBits: 200, rewardTitle: 'Evolver', metric: (f) => f.stats.digivolutions },
  { id: 'tier-4', category: 'evolution', title: 'Ultimate Power', description: 'Raise a Digimon to the Perfect (Ultimate) stage.', icon: '⚡', target: 4, rewardBits: 250, metric: (f) => f.maxTier },
  { id: 'tier-5', category: 'evolution', title: 'Mega Tamer', description: 'Raise a Digimon to the Ultimate (Mega) stage.', icon: '👑', target: 5, rewardBits: 500, rewardTitle: 'Mega Tamer', metric: (f) => f.maxTier },
  { id: 'warp-3', category: 'evolution', title: 'Warp Speed', description: 'Warp-digivolve 3 times in battle.', icon: '💥', target: 3, rewardBits: 90, metric: (f) => f.stats.warps },
  // Battler
  { id: 'win-1', category: 'battler', title: 'Into the Arena', description: 'Win your first battle.', icon: '⚔️', target: 1, rewardBits: 30, metric: (f) => f.stats.battlesWon },
  { id: 'win-50', category: 'battler', title: 'Arena Veteran', description: 'Win 50 battles.', icon: '🥊', target: 50, rewardBits: 250, rewardTitle: 'Veteran', metric: (f) => f.stats.battlesWon },
  { id: 'level-20', category: 'battler', title: 'Seasoned Partner', description: 'Raise a Digimon to level 20.', icon: '📈', target: 20, rewardBits: 150, metric: (f) => f.maxLevel },
  // Explorer
  { id: 'run-1', category: 'explorer', title: 'Gate Opener', description: 'Start a Gate run.', icon: '🌀', target: 1, rewardBits: 30, metric: (f) => f.stats.runsStarted },
  { id: 'boss-1', category: 'explorer', title: 'Boss Breaker', description: 'Defeat a Gate boss.', icon: '👹', target: 1, rewardBits: 120, metric: (f) => f.stats.bossesDefeated },
  { id: 'clear-1', category: 'explorer', title: 'Gate Conqueror', description: 'Clear all three acts of a Gate run.', icon: '🏆', target: 1, rewardBits: 400, rewardTitle: 'Gate Conqueror', metric: (f) => f.stats.runsCleared },
  // Arcade
  { id: 'arcade-10', category: 'arcade', title: 'Arcade Regular', description: 'Win 10 minigames.', icon: '🕹️', target: 10, rewardBits: 80, metric: (f) => f.stats.minigameWins },
  { id: 'arcade-75', category: 'arcade', title: 'Quiz Legend', description: 'Win 75 minigames.', icon: '🧠', target: 75, rewardBits: 300, rewardTitle: 'Quiz Legend', metric: (f) => f.stats.minigameWins },
  // Dedication
  { id: 'streak-3', category: 'dedication', title: 'Warmed Up', description: 'Reach a 3-day login streak.', icon: '🔥', target: 3, rewardBits: 45, metric: (_f, p) => p.streak },
  { id: 'streak-7', category: 'dedication', title: 'Committed Tamer', description: 'Reach a 7-day login streak.', icon: '🔥', target: 7, rewardBits: 150, rewardTitle: 'Devoted Tamer', metric: (_f, p) => p.streak },
  { id: 'rank-10', category: 'dedication', title: 'Rising Star', description: 'Reach Tamer rank 10.', icon: '🌠', target: 10, rewardBits: 120, metric: (_f, p) => p.level },
  { id: 'bits-2500', category: 'dedication', title: 'Bit Baron', description: 'Earn 2,500 lifetime bits.', icon: '💠', target: 2500, rewardBits: 200, rewardTitle: 'Bit Baron', metric: (_f, p) => p.lifetimeBits },
];

export function evaluateAchievements(
  facts: AchievementFacts,
  player: AchievementPlayerSnapshot,
): AchievementProgress[] {
  return ACHIEVEMENTS.map((def) => {
    const current = Math.max(0, Math.floor(def.metric(facts, player)));
    return {
      def,
      current,
      target: def.target,
      ratio: Math.min(1, current / def.target),
      unlocked: current >= def.target,
    };
  });
}

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((def) => def.id === id);
}
