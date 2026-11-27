/**
 * Static DigiDex index — decoded from `public/data/dex-index.json` (built by
 * `scripts/build-dex-index.mjs`). Pure types + selectors, no Angular.
 */

export type AttributeName = 'Vaccine' | 'Data' | 'Virus' | 'Free' | 'Variable' | 'Unknown';
export type SkillKind = 'damage' | 'support' | 'finisher';

export interface DexSkill {
  name: string;
  tags: string[];
  kind: SkillKind;
}

export interface DexEvolutionLink {
  id: number;
  condition: string;
}

export interface DexEntry {
  id: number;
  name: string;
  image: string;
  /** API level name (JP stage names, e.g. "Child", "Perfect") or null. */
  level: string | null;
  /** Combat tier 0 (Baby I) .. 6 (Ultra). */
  tier: number;
  attribute: AttributeName;
  types: string[];
  fields: number[];
  /** Release year or 0 when unknown. */
  year: number;
  xAntibody: boolean;
  prior: number[];
  next: DexEvolutionLink[];
  skills: DexSkill[];
}

export interface DexField {
  id: number;
  name: string;
  image: string;
}

export interface DexIndex {
  generatedAt: string;
  entries: DexEntry[];
  byId: ReadonlyMap<number, DexEntry>;
  fields: DexField[];
  fieldById: ReadonlyMap<number, DexField>;
  levels: string[];
  types: string[];
}

/** Raw compact JSON shape. Entries are positional tuples (see `schema`). */
export interface RawDexIndex {
  version: number;
  generatedAt: string;
  imagePrefix: string;
  fieldImagePrefix: string;
  skillTags: string[];
  levels: string[];
  attributes: string[];
  types: string[];
  conditions: string[];
  fields: [number, string, string][];
  entries: RawDexEntry[];
}

export type RawDexEntry = [
  number, // id
  string, // name
  string, // image (suffix)
  number, // level idx
  number, // attribute idx
  number[], // type idxs
  number[], // field ids
  number, // year
  number, // x-antibody
  number[], // prior ids
  [number, number][], // next [id, condition idx]
  [string, number, number][], // skills [name, tag mask, kind]
];

export const LEVEL_TIERS: Readonly<Record<string, number>> = {
  'baby i': 0,
  'baby ii': 1,
  child: 2,
  adult: 3,
  armor: 3,
  perfect: 4,
  hybrid: 4,
  ultimate: 5,
  ultra: 6,
};

/** Display names for tiers (EN dub naming, shown next to the API's JP stage names). */
export const TIER_LABELS = ['Fresh', 'In-Training', 'Rookie', 'Champion', 'Ultimate', 'Mega', 'Ultra'] as const;
export const TIER_RARITY = ['common', 'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;
export type Rarity = (typeof TIER_RARITY)[number];

const SKILL_KINDS: SkillKind[] = ['damage', 'support', 'finisher'];

export function tierOfLevel(level: string | null | undefined): number {
  if (!level) return 2;
  return LEVEL_TIERS[level.trim().toLowerCase()] ?? 2;
}

export function normalizeAttribute(raw: string | null | undefined): AttributeName {
  const value = (raw ?? '').toLowerCase();
  if (value.includes('vaccine')) return 'Vaccine';
  if (value.includes('virus')) return 'Virus';
  if (value.includes('data')) return 'Data';
  if (value.includes('variable')) return 'Variable';
  if (value.includes('free')) return 'Free';
  return 'Unknown';
}

export function rarityOf(entry: Pick<DexEntry, 'tier' | 'xAntibody'>): Rarity {
  const tier = Math.min(6, entry.tier + (entry.xAntibody ? 1 : 0));
  return TIER_RARITY[tier];
}

export function decodeDexIndex(raw: RawDexIndex): DexIndex {
  const fields: DexField[] = raw.fields.map(([id, name, image]) => ({
    id,
    name,
    image: image ? raw.fieldImagePrefix + image : '',
  }));
  const entries: DexEntry[] = raw.entries.map((e) => {
    const level = e[3] >= 0 ? raw.levels[e[3]] : null;
    return {
      id: e[0],
      name: e[1],
      image: e[2].startsWith('http') ? e[2] : raw.imagePrefix + e[2],
      level,
      tier: tierOfLevel(level),
      attribute: normalizeAttribute(e[4] >= 0 ? raw.attributes[e[4]] : null),
      types: e[5].map((t) => raw.types[t]),
      fields: e[6],
      year: e[7],
      xAntibody: e[8] === 1,
      prior: e[9],
      next: e[10].map(([id, c]) => ({ id, condition: raw.conditions[c] ?? '' })),
      skills: e[11].map(([name, mask, kind]) => ({
        name,
        tags: raw.skillTags.filter((_, i) => (mask & (1 << i)) !== 0),
        kind: SKILL_KINDS[kind] ?? 'damage',
      })),
    };
  });
  return {
    generatedAt: raw.generatedAt,
    entries,
    byId: new Map(entries.map((e) => [e.id, e])),
    fields,
    fieldById: new Map(fields.map((f) => [f.id, f])),
    levels: raw.levels,
    types: raw.types,
  };
}

// --- Selectors -------------------------------------------------------------------------------

export function byTier(index: DexIndex, tier: number): DexEntry[] {
  return index.entries.filter((e) => e.tier === tier && e.level !== null);
}

export function inField(index: DexIndex, fieldId: number): DexEntry[] {
  return index.entries.filter((e) => e.fields.includes(fieldId));
}

export interface EvoGraph {
  nodes: { entry: DexEntry; depth: number }[];
  edges: { from: number; to: number; condition: string }[];
}

/**
 * Evolution neighbourhood around `id`: walks priors up to `up` steps and next-evolutions down
 * to `down` steps. Depth is relative to the root (negative = ancestors). Capped for huge webs.
 */
export function evolutionGraph(index: DexIndex, id: number, up = 3, down = 3, cap = 40): EvoGraph {
  const root = index.byId.get(id);
  if (!root) return { nodes: [], edges: [] };
  const depthOf = new Map<number, number>([[id, 0]]);
  const edges = new Map<string, { from: number; to: number; condition: string }>();

  const queue: number[] = [id];
  while (queue.length && depthOf.size < cap) {
    const current = queue.shift() as number;
    const depth = depthOf.get(current) as number;
    const entry = index.byId.get(current);
    if (!entry) continue;
    if (depth >= 0 && depth < down) {
      for (const link of entry.next) {
        if (!index.byId.has(link.id)) continue;
        edges.set(`${current}>${link.id}`, { from: current, to: link.id, condition: link.condition });
        if (!depthOf.has(link.id) && depthOf.size < cap) {
          depthOf.set(link.id, depth + 1);
          queue.push(link.id);
        }
      }
    }
    if (depth <= 0 && depth > -up) {
      for (const priorId of entry.prior) {
        const prior = index.byId.get(priorId);
        if (!prior) continue;
        const link = prior.next.find((n) => n.id === current);
        edges.set(`${priorId}>${current}`, { from: priorId, to: current, condition: link?.condition ?? '' });
        if (!depthOf.has(priorId) && depthOf.size < cap) {
          depthOf.set(priorId, depth - 1);
          queue.push(priorId);
        }
      }
    }
  }
  return {
    nodes: [...depthOf.entries()]
      .map(([nodeId, depth]) => ({ entry: index.byId.get(nodeId) as DexEntry, depth }))
      .sort((a, b) => a.depth - b.depth || a.entry.tier - b.entry.tier),
    edges: [...edges.values()].filter((e) => depthOf.has(e.from) && depthOf.has(e.to)),
  };
}

/**
 * A strictly ascending linear evolution line through `id` (each step goes up exactly one tier),
 * chosen deterministically with `rng`. Used by the Evolution Line-Up minigame.
 */
export function linearLine(index: DexIndex, id: number, rng: () => number, maxLength = 5): DexEntry[] {
  const start = index.byId.get(id);
  if (!start) return [];
  const line: DexEntry[] = [start];
  const seen = new Set([start.id]);
  // walk down (ancestors)
  let cursor = start;
  while (line.length < maxLength) {
    const options = cursor.prior
      .map((p) => index.byId.get(p))
      .filter((p): p is DexEntry => !!p && !seen.has(p.id) && p.tier === cursor.tier - 1);
    if (!options.length) break;
    cursor = options[Math.floor(rng() * options.length)];
    seen.add(cursor.id);
    line.unshift(cursor);
  }
  cursor = start;
  while (line.length < maxLength) {
    const options = cursor.next
      .map((n) => index.byId.get(n.id))
      .filter((n): n is DexEntry => !!n && !seen.has(n.id) && n.tier === cursor.tier + 1);
    if (!options.length) break;
    cursor = options[Math.floor(rng() * options.length)];
    seen.add(cursor.id);
    line.push(cursor);
  }
  return line;
}

/** Next evolutions of an entry that exist in the index, sorted by tier. */
export function nextForms(index: DexIndex, entry: DexEntry): { entry: DexEntry; condition: string }[] {
  return entry.next
    .map((link) => ({ entry: index.byId.get(link.id), condition: link.condition }))
    .filter((x): x is { entry: DexEntry; condition: string } => !!x.entry && x.entry.tier > entry.tier)
    .sort((a, b) => a.entry.tier - b.entry.tier);
}

/** Case/diacritic-insensitive name search. Prefix matches rank first. */
export function searchDex(index: DexIndex, query: string, limit = 12): DexEntry[] {
  const q = normalizeName(query);
  if (!q) return [];
  const prefix: DexEntry[] = [];
  const contains: DexEntry[] = [];
  for (const entry of index.entries) {
    const name = normalizeName(entry.name);
    if (name.startsWith(q)) prefix.push(entry);
    else if (name.includes(q)) contains.push(entry);
  }
  return [...prefix.sort((a, b) => a.name.length - b.name.length), ...contains].slice(0, limit);
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}
