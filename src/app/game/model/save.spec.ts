import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, applyXp, defaultSave, normalizeSave, xpToNext } from './save';
import { evolutionOptions, requiredItem } from '../evolution/digivolve';
import { testIndex } from '../test-fixtures';

const index = testIndex();

describe('save model', () => {
  it('normalises garbage to a default save', () => {
    expect(normalizeSave(null)).toEqual(defaultSave());
    expect(normalizeSave({ roster: [{ nope: true }] }).roster).toEqual([]);
  });

  it('repairs dangling partner and squad references', () => {
    const owned = { uid: 'x', dexId: 3, nickname: '', level: 1, xp: 0, bond: 0, obtainedAt: 0, origin: 'hatch', history: [] };
    const save = normalizeSave({ roster: [owned], partnerUid: 'gone', squad: ['gone', 'x'] });
    expect(save.partnerUid).toBe('x');
    expect(save.squad).toEqual(['x']);
  });

  it('levels up with carry-over xp and caps at max level', () => {
    const r = applyXp(1, 0, xpToNext(1) + 5);
    expect(r).toEqual({ level: 2, xp: 5, gained: 1 });
    expect(applyXp(MAX_LEVEL - 1, 0, 1e9).level).toBe(MAX_LEVEL);
  });
});

describe('digivolution rules', () => {
  const owned = (patch = {}) => ({
    uid: 'u',
    dexId: 2,
    nickname: '',
    level: 1,
    xp: 0,
    bond: 0,
    obtainedAt: 0,
    origin: 'hatch' as const,
    history: [],
    ...patch,
  });

  it('requires level (and bond for later stages)', () => {
    const opts = evolutionOptions(index, defaultSave(), owned());
    const agumon = opts.find((o) => o.target.id === 3)!;
    expect(agumon.ready).toBe(false);
    const ready = evolutionOptions(index, defaultSave(), owned({ level: 10, bond: 10 })).find((o) => o.target.id === 3)!;
    expect(ready.ready).toBe(true);
  });

  it('needs an X-Program for X-Antibody forms', () => {
    const x = index.byId.get(8)!;
    expect(requiredItem(x, '')).toBe('x-program');
    const save = defaultSave();
    const opt = evolutionOptions(index, save, owned({ level: 10, bond: 10 })).find((o) => o.target.id === 8)!;
    expect(opt.ready).toBe(false);
    save.items['x-program'] = 1;
    expect(evolutionOptions(index, save, owned({ level: 10, bond: 10 })).find((o) => o.target.id === 8)!.ready).toBe(true);
  });

  it('treats "with X" conditions as DNA digivolution', () => {
    expect(requiredItem(index.byId.get(5)!, 'with Gabumon')).toBe('dna-charge');
    expect(requiredItem(index.byId.get(4)!, 'with or without Gabumon')).toBeNull();
  });
});
