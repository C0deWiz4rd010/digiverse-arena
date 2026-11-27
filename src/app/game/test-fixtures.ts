import { decodeDexIndex, type RawDexEntry, type RawDexIndex } from '../core/dex/dex-index';

/**
 * A tiny hand-made dex index for unit tests:
 *   Botamon(1, Baby I) → Koromon(2, Baby II) → Agumon(3, Child, Vaccine) → Greymon(4, Adult)
 *   → MetalGreymon(5, Perfect);  Gabumon(6, Child, Data);  Betamon(7, Child, Virus);
 *   Agumon X(8, Child, x-antibody) reachable from Koromon.
 */
export function testIndex() {
  const raw: RawDexIndex = {
    version: 1,
    generatedAt: '2026-01-01',
    imagePrefix: 'https://img/',
    fieldImagePrefix: 'https://field/',
    skillTags: ['Fire', 'Water', 'Light', 'Dark', 'Machine', 'Nature', 'Physical', 'Support', 'Data', 'Electric', 'Wind', 'Ice'],
    levels: ['Baby I', 'Baby II', 'Child', 'Adult', 'Perfect'],
    attributes: ['Vaccine', 'Data', 'Virus'],
    types: ['Reptile', 'Dragon', 'Beast', 'Aquatic'],
    conditions: ['', 'with or without Gabumon', 'with Gabumon'],
    fields: [
      [1, "Dragon's Roar", 'dr.png'],
      [2, 'Deep Savers', 'ds.png'],
    ],
    entries: [
      e(1, 'Botamon', 0, 0, [], [1], 1997, [], [[2, 0]], [['Bubble', 1 << 8, 0]]),
      e(2, 'Koromon', 1, 0, [], [1], 1997, [1], [[3, 0], [8, 0]], [['Bubble', 1 << 8, 0]]),
      e(3, 'Agumon', 2, 0, [0], [1], 1997, [2], [[4, 1]], [['Baby Flame', 1 << 0, 0], ['Sharp Claws', 1 << 6, 0]]),
      e(4, 'Greymon', 3, 0, [1], [1], 1998, [3], [[5, 2]], [['Mega Flame', 1 << 0, 2]]),
      e(5, 'MetalGreymon', 4, 0, [1], [1], 1999, [4], [], [['Giga Destroyer', 1 << 4, 2]]),
      e(6, 'Gabumon', 2, 1, [2], [2], 1997, [], [], [['Petit Fire', 1 << 0, 0]]),
      e(7, 'Betamon', 2, 2, [3], [2], 1997, [], [], [['Electric Shock', 1 << 9, 0]]),
      e(8, 'Agumon X', 2, 0, [0], [1], 2005, [2], [], [['Baby Flame', 1 << 0, 0]], 1),
    ],
  };
  return decodeDexIndex(raw);
}

function e(
  id: number,
  name: string,
  level: number,
  attr: number,
  types: number[],
  fields: number[],
  year: number,
  prior: number[],
  next: [number, number][],
  skills: [string, number, number][],
  x = 0,
): RawDexEntry {
  return [id, name, `${name}.png`, level, attr, types, fields, year, x, prior, next, skills];
}
