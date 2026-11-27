import { describe, expect, it } from 'vitest';
import { testIndex } from '../test-fixtures';
import { choiceRounds, digidleCompare, digidleShare, memoryDeck, minigameBits } from './minigames';

const index = testIndex();
const e = (id: number) => index.byId.get(id)!;

describe('minigames', () => {
  it('digidle compares stage, attribute, type, field, year and evolution', () => {
    const row = digidleCompare(e(3), e(4));
    expect(row.stage).toBe('higher');
    expect(row.attribute).toBe('match');
    expect(row.type).toBe('miss');
    expect(row.field).toBe('match');
    expect(row.year).toBe('higher');
    expect(row.evolution).toBe('close');
    expect(row.solved).toBe(false);
    expect(digidleCompare(e(4), e(4)).solved).toBe(true);
  });

  it('digidle share text has one line per guess', () => {
    const text = digidleShare([digidleCompare(e(3), e(4)), digidleCompare(e(4), e(4))], 20000, true);
    expect(text.split('\n')).toHaveLength(4);
    expect(text).toContain('2/8');
  });

  it('choice rounds always contain the answer among unique choices', () => {
    for (const round of choiceRounds(index, 5, 4)) {
      expect(round.choices.some((c) => c.id === round.target.id)).toBe(true);
      expect(new Set(round.choices.map((c) => c.id)).size).toBe(round.choices.length);
    }
  });

  it('memory decks pair a Digimon with a direct evolution', () => {
    const deck = memoryDeck(index, 3, 2);
    const byPair = new Map<number, number[]>();
    deck.forEach((c) => byPair.set(c.pair, [...(byPair.get(c.pair) ?? []), c.entry.id]));
    for (const [, [a, b]] of byPair) {
      const [lo, hi] = e(a).tier < e(b).tier ? [e(a), e(b)] : [e(b), e(a)];
      expect(lo.next.some((n) => n.id === hi.id)).toBe(true);
    }
  });

  it('caps minigame bits', () => {
    expect(minigameBits(0)).toBe(5);
    expect(minigameBits(99999)).toBe(120);
  });
});
