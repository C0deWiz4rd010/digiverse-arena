import { describe, expect, it } from 'vitest';
import { testIndex } from '../../game/test-fixtures';
import { evolutionGraph, linearLine, nextForms, normalizeAttribute, rarityOf, searchDex, tierOfLevel } from './dex-index';
import { mulberry32 } from '../utils/seed';

const index = testIndex();

describe('dex index', () => {
  it('decodes entries with resolved names, tiers and image urls', () => {
    const agumon = index.byId.get(3)!;
    expect(agumon.name).toBe('Agumon');
    expect(agumon.tier).toBe(2);
    expect(agumon.attribute).toBe('Vaccine');
    expect(agumon.image).toBe('https://img/Agumon.png');
    expect(agumon.skills[0].tags).toEqual(['Fire']);
    expect(agumon.next[0]).toEqual({ id: 4, condition: 'with or without Gabumon' });
  });

  it('maps JP stage names to tiers', () => {
    expect(tierOfLevel('Baby I')).toBe(0);
    expect(tierOfLevel('Perfect')).toBe(4);
    expect(tierOfLevel('Ultra')).toBe(6);
    expect(tierOfLevel(null)).toBe(2);
  });

  it('normalises attributes', () => {
    expect(normalizeAttribute('Vaccine')).toBe('Vaccine');
    expect(normalizeAttribute('No Data')).toBe('Data');
    expect(normalizeAttribute('')).toBe('Unknown');
  });

  it('raises rarity for X-Antibody forms', () => {
    expect(rarityOf(index.byId.get(3)!)).toBe('uncommon');
    expect(rarityOf(index.byId.get(8)!)).toBe('rare');
  });

  it('builds an evolution graph around a Digimon', () => {
    const g = evolutionGraph(index, 3, 2, 2);
    const names = g.nodes.map((n) => n.entry.name);
    expect(names).toContain('Botamon');
    expect(names).toContain('MetalGreymon');
    expect(g.nodes.find((n) => n.entry.id === 1)?.depth).toBe(-2);
    expect(g.edges.some((e) => e.from === 3 && e.to === 4)).toBe(true);
  });

  it('finds strictly ascending linear lines', () => {
    const line = linearLine(index, 3, mulberry32(1), 5);
    expect(line.map((e) => e.tier)).toEqual([0, 1, 2, 3, 4]);
  });

  it('lists next forms that are a stage higher', () => {
    expect(nextForms(index, index.byId.get(2)!).map((f) => f.entry.id)).toEqual([3, 8]);
  });

  it('searches names with prefix priority', () => {
    expect(searchDex(index, 'agu').map((e) => e.name)).toEqual(['Agumon', 'Agumon X']);
    expect(searchDex(index, 'mon').length).toBeGreaterThan(3);
  });
});
