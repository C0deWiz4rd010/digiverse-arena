/**
 * Digivolution rules: which forms a tamer's Digimon can become, and what it takes.
 * Evolution targets come straight from the DAPI's `nextEvolutions` (via the dex index).
 */
import { nextForms, type DexEntry, type DexIndex } from '../../core/dex/dex-index';
import type { GameSave, ItemId, OwnedDigimon } from '../model/save';

/** Minimum level to reach a target tier (index = target tier). */
export const LEVEL_FOR_TIER = [1, 3, 7, 15, 25, 36, 46];
/** Minimum bond to reach a target tier. */
export const BOND_FOR_TIER = [0, 0, 5, 20, 40, 60, 80];

export interface Requirement {
  kind: 'level' | 'bond' | 'item';
  label: string;
  met: boolean;
  item?: ItemId;
}

export interface EvolutionOption {
  target: DexEntry;
  condition: string;
  requirements: Requirement[];
  ready: boolean;
  /** Already owned once (shown as "known path"). */
  known: boolean;
}

export function requiredItem(target: DexEntry, condition: string): ItemId | null {
  if (target.xAntibody) return 'x-program';
  if (target.level?.toLowerCase() === 'armor') return 'digimental';
  if (/^with (?!or without)/i.test(condition.trim()) || /dna|jogress|fusion/i.test(condition)) return 'dna-charge';
  return null;
}

export function evolutionOptions(index: DexIndex, save: GameSave, owned: OwnedDigimon, limit = 8): EvolutionOption[] {
  const current = index.byId.get(owned.dexId);
  if (!current) return [];
  const forms = nextForms(index, current).filter((f) => f.entry.tier === current.tier + 1 || current.level === null);
  // Prefer forms sharing an attribute or a field (feels "natural"), then unconditional ones.
  const scored = forms
    .map((f) => ({
      ...f,
      score:
        (f.entry.attribute === current.attribute ? 2 : 0) +
        (f.entry.fields.some((x) => current.fields.includes(x)) ? 1 : 0) -
        (requiredItem(f.entry, f.condition) ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ entry, condition }) => {
    const tier = entry.tier;
    const item = requiredItem(entry, condition);
    const requirements: Requirement[] = [
      {
        kind: 'level',
        label: `Level ${LEVEL_FOR_TIER[tier] ?? 1}`,
        met: owned.level >= (LEVEL_FOR_TIER[tier] ?? 1),
      },
    ];
    if ((BOND_FOR_TIER[tier] ?? 0) > 0) {
      requirements.push({ kind: 'bond', label: `Bond ${BOND_FOR_TIER[tier]}`, met: owned.bond >= BOND_FOR_TIER[tier] });
    }
    if (item) {
      requirements.push({ kind: 'item', label: itemLabel(item), met: (save.items[item] ?? 0) > 0, item });
    }
    return {
      target: entry,
      condition,
      requirements,
      ready: requirements.every((r) => r.met),
      known: !!save.dex[entry.id]?.o,
    };
  });
}

/** True if any evolution option is ready (for badges). */
export function canDigivolve(index: DexIndex, save: GameSave, owned: OwnedDigimon): boolean {
  return evolutionOptions(index, save, owned).some((o) => o.ready);
}

function itemLabel(item: ItemId): string {
  switch (item) {
    case 'x-program':
      return 'X-Program';
    case 'digimental':
      return 'Digimental';
    case 'dna-charge':
      return 'DNA Charge';
    default:
      return item;
  }
}

/**
 * The form a Digimon temporarily "warps" into mid-battle when its DigiSoul gauge is full:
 * the strongest next form (by tier, then id) — no requirements.
 */
export function warpForm(index: DexIndex, entry: DexEntry): DexEntry | null {
  const forms = nextForms(index, entry).filter((f) => f.entry.tier === entry.tier + 1);
  return forms[0]?.entry ?? null;
}
