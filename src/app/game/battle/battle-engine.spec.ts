import { describe, expect, it } from 'vitest';
import { testIndex } from '../test-fixtures';
import { act, active, autoCommand, canWarp, createBattle, forcedSwap, type BattleState } from './battle-engine';

const index = testIndex();
const get = (id: number) => index.byId.get(id)!;

function playOut(state: BattleState, maxRounds = 200): BattleState {
  let s = state;
  for (let i = 0; i < maxRounds && s.phase !== 'over'; i++) {
    if (s.phase === 'forced-swap') {
      const next = s.player.find((f) => !f.fainted)!;
      s = forcedSwap(s, next.key).state;
    } else {
      s = act(s, autoCommand(s, index), index).state;
    }
  }
  return s;
}

describe('battle engine', () => {
  it('is deterministic for the same seed and commands', () => {
    const setup = { player: [{ entry: get(3), level: 5 }], enemy: [{ entry: get(6), level: 5 }], seed: 42 };
    const a = playOut(createBattle(setup));
    const b = playOut(createBattle(setup));
    expect(a.winner).toBe(b.winner);
    expect(a.turn).toBe(b.turn);
    expect(a.log).toEqual(b.log);
  });

  it('always ends with a winner', () => {
    for (let seed = 1; seed < 15; seed++) {
      const s = playOut(
        createBattle({
          player: [{ entry: get(3), level: 4 }, { entry: get(6), level: 4 }],
          enemy: [{ entry: get(7), level: 4 }, { entry: get(6), level: 4 }],
          seed,
        }),
      );
      expect(s.phase).toBe('over');
      expect(['player', 'enemy']).toContain(s.winner);
    }
  });

  it('a much stronger team wins', () => {
    const s = playOut(
      createBattle({ player: [{ entry: get(5), level: 30 }], enemy: [{ entry: get(1), level: 1 }], seed: 7 }),
    );
    expect(s.winner).toBe('player');
  });

  it('applies the attribute triangle (Vaccine beats Virus)', () => {
    const start = createBattle({ player: [{ entry: get(3), level: 10 }], enemy: [{ entry: get(7), level: 10 }], seed: 3 });
    const basic = active(start, 'player').skills[0];
    const { events } = act(start, { type: 'skill', skillId: basic.id }, index);
    const hit = events.find((e) => e.type === 'hit' && e.side === 'enemy');
    if (hit && hit.type === 'hit') expect(hit.effectiveness).toBe('super');
  });

  it('guard charges the DigiSoul gauge and full soul enables warp', () => {
    let s = createBattle({ player: [{ entry: get(3), level: 50 }], enemy: [{ entry: get(5), level: 50 }], seed: 9, startSoul: 90 });
    s = act(s, { type: 'guard' }, index).state;
    expect(s.soul).toBe(100);
    expect(canWarp(s, index)).toBe(true);
    const warped = act(s, { type: 'warp' }, index);
    expect(warped.events.some((e) => e.type === 'warp')).toBe(true);
    expect(active(warped.state, 'player').entry.name).toBe('Greymon');
    expect(warped.state.warpUsed).toBe(true);
  });

  it('requires a forced swap when the active player fighter faints', () => {
    let s = createBattle({
      player: [{ entry: get(1), level: 1, hp: 1 }, { entry: get(3), level: 10 }],
      enemy: [{ entry: get(5), level: 40 }],
      seed: 11,
    });
    s = act(s, { type: 'guard' }, index).state;
    expect(s.phase).toBe('forced-swap');
    s = forcedSwap(s, 'player-1').state;
    expect(s.phase).toBe('command');
    expect(active(s, 'player').entry.name).toBe('Agumon');
  });
});
