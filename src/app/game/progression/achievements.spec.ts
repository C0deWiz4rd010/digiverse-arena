import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, achievementById, evaluateAchievements, type AchievementFacts } from './achievements';
import { emptyStats } from '../model/save';

const facts = (patch: Partial<AchievementFacts> = {}): AchievementFacts => ({
  stats: emptyStats(),
  owned: 0,
  seen: 0,
  rosterSize: 0,
  maxLevel: 1,
  maxTier: 0,
  fieldSeals: 0,
  ...patch,
});
const fresh = { level: 1, streak: 0, lifetimeBits: 0 };

describe('achievements', () => {
  it('has unique ids', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('locks everything for a fresh player', () => {
    expect(evaluateAchievements(facts(), fresh).every((e) => !e.unlocked)).toBe(true);
  });

  it('unlocks when a stat reaches its target', () => {
    const progress = evaluateAchievements(facts({ stats: { ...emptyStats(), battlesWon: 1 } }), fresh);
    const first = progress.find((e) => e.def.id === 'win-1');
    expect(first?.unlocked).toBe(true);
    expect(first?.ratio).toBe(1);
  });

  it('reports capped ratios for partial progress', () => {
    const seen = evaluateAchievements(facts({ seen: 10 }), fresh).find((e) => e.def.id === 'seen-25');
    expect(seen?.unlocked).toBe(false);
    expect(seen?.ratio).toBeCloseTo(0.4);
  });

  it('uses player snapshot metrics', () => {
    const progress = evaluateAchievements(facts(), { level: 10, streak: 7, lifetimeBits: 2500 });
    expect(progress.find((e) => e.def.id === 'rank-10')?.unlocked).toBe(true);
    expect(progress.find((e) => e.def.id === 'streak-7')?.unlocked).toBe(true);
    expect(progress.find((e) => e.def.id === 'bits-2500')?.unlocked).toBe(true);
  });

  it('looks up definitions by id', () => {
    expect(achievementById('win-1')?.title).toBe('Into the Arena');
    expect(achievementById('nope')).toBeUndefined();
  });
});
