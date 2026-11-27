/**
 * Gate Run generation & rules (pure). A run = 3 acts × 7 rows of branching nodes; each act is a
 * biome taken from a real DAPI field and draws its enemies from Digimon native to that field.
 */
import type { DexEntry, DexIndex } from '../../core/dex/dex-index';
import { mulberry32 } from '../../core/utils/seed';
import { applyXp } from '../model/save';
import { LEVEL_FOR_TIER } from '../evolution/digivolve';
import { nextForms } from '../../core/dex/dex-index';
import { combatStats, type Element } from '../model/stats';
import type { ChipDef, NodeKind, RunMember, RunMode, RunNode, RunState } from './run-types';

export const ACTS = 3;
export const ROWS = 7;

export const CHIPS: readonly ChipDef[] = [
  { id: 'blaze', name: 'Blaze Chip', icon: '🔥', description: '+30% Fire damage.', price: 35 },
  { id: 'tide', name: 'Tide Chip', icon: '💧', description: '+30% Water & Ice damage.', price: 35 },
  { id: 'volt', name: 'Volt Chip', icon: '⚡', description: '+30% Electric & Machine damage.', price: 35 },
  { id: 'gaia', name: 'Gaia Chip', icon: '🌿', description: '+30% Nature & Wind damage.', price: 35 },
  { id: 'aura', name: 'Aura Chip', icon: '✨', description: '+30% Light & Dark damage.', price: 35 },
  { id: 'brawler', name: 'Brawler Chip', icon: '👊', description: '+30% Physical damage.', price: 30 },
  { id: 'overclock', name: 'Overclock', icon: '⚙️', description: '+12% damage with every skill.', price: 55 },
  { id: 'soul-link', name: 'Soul Link', icon: '💫', description: 'Start every battle with 45 DigiSoul.', price: 50 },
  { id: 'medic', name: 'Auto-Medic', icon: '💉', description: 'Heal 15% HP after each battle.', price: 45 },
  { id: 'scanner', name: 'Deep Scanner', icon: '📡', description: '+1 extra fragment per defeated enemy.', price: 40 },
  { id: 'bounty', name: 'Bounty Hunter', icon: '💰', description: '+40% Data from battles.', price: 40 },
];

export function chipById(id: string): ChipDef | undefined {
  return CHIPS.find((c) => c.id === id);
}

const CHIP_ELEMENTS: Record<string, Element[]> = {
  blaze: ['Fire'],
  tide: ['Water', 'Ice'],
  volt: ['Electric', 'Machine'],
  gaia: ['Nature', 'Wind'],
  aura: ['Light', 'Dark'],
  brawler: ['Physical'],
};

export function elementBoosts(chips: string[]): Partial<Record<Element, number>> {
  const boosts: Partial<Record<Element, number>> = {};
  for (const chip of chips) {
    for (const el of CHIP_ELEMENTS[chip] ?? []) boosts[el] = (boosts[el] ?? 0) + 0.3;
  }
  return boosts;
}

// --- Generation -------------------------------------------------------------------------------

export function generateRun(
  index: DexIndex,
  seed: number,
  mode: RunMode,
  squad: Omit<RunMember, 'hp'>[],
): RunState {
  const rng = mulberry32(seed);
  const fields = index.fields.filter((f) => f.name !== 'Unknown' && index.entries.some((e) => e.fields.includes(f.id)));
  const acts = mode === 'daily' ? 1 : ACTS;
  const fieldIds: number[] = [];
  const pool = [...fields];
  for (let a = 0; a < acts && pool.length; a++) {
    fieldIds.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
  }

  const nodes: RunNode[] = [];
  let prevBoss: RunNode | null = null;
  for (let act = 1; act <= acts; act++) {
    const rows: RunNode[][] = [];
    for (let row = 0; row < ROWS; row++) {
      const count = row === ROWS - 1 ? 1 : row === 0 ? 2 + Math.floor(rng() * 2) : 2 + Math.floor(rng() * 3);
      const kinds = rowKinds(row, count, rng);
      rows.push(
        kinds.map((kind, i) => ({
          id: `a${act}r${row}n${i}`,
          act,
          row,
          x: count === 1 ? 0.5 : 0.12 + (0.76 * i) / (count - 1) + (rng() - 0.5) * 0.06,
          kind,
          next: [],
        })),
      );
    }
    // Wire rows: each node links to the 1–2 nearest nodes in the next row; no orphans.
    for (let r = 0; r < ROWS - 1; r++) {
      const cur = rows[r];
      const nxt = rows[r + 1];
      for (const node of cur) {
        const sorted = [...nxt].sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x));
        node.next = sorted.slice(0, rng() < 0.45 ? 2 : 1).map((n) => n.id);
      }
      for (const target of nxt) {
        if (!cur.some((n) => n.next.includes(target.id))) {
          const nearest = [...cur].sort((a, b) => Math.abs(a.x - target.x) - Math.abs(b.x - target.x))[0];
          nearest.next.push(target.id);
        }
      }
    }
    if (prevBoss) prevBoss.next = rows[0].map((n) => n.id);
    prevBoss = rows[ROWS - 1][0];
    nodes.push(...rows.flat());
  }

  const members: RunMember[] = squad.map((m) => {
    const entry = index.byId.get(m.dexId);
    return { ...m, hp: entry ? combatStats(entry, m.level).hp : 1 };
  });
  const tiers = squad.map((m) => index.byId.get(m.dexId)?.tier ?? 0);
  const baseTier = Math.round(tiers.reduce((s, t) => s + t, 0) / Math.max(1, tiers.length));
  const baseLevel = Math.round(squad.reduce((s, m) => s + m.level, 0) / Math.max(1, squad.length));

  return {
    id: `${mode}-${seed}`,
    seed,
    mode,
    act: 1,
    fieldIds,
    nodes,
    currentId: null,
    visited: [],
    squad: members,
    chips: [],
    data: 20,
    disks: 0,
    defeated: [],
    digivolved: 0,
    status: 'active',
    startedAt: Date.now(),
    baseTier,
    baseLevel,
  };
}

function rowKinds(row: number, count: number, rng: () => number): NodeKind[] {
  if (row === ROWS - 1) return ['boss'];
  if (row === 0) return Array.from({ length: count }, () => 'battle' as NodeKind);
  const table: [NodeKind, number][] =
    row === 3
      ? [
          ['rest', 3],
          ['event', 2],
          ['battle', 2],
          ['egg', 1],
        ]
      : row === 5
        ? [
            ['shop', 3],
            ['elite', 2],
            ['rest', 1],
            ['battle', 2],
          ]
        : [
            ['battle', 5],
            ['event', 3],
            ['elite', row >= 2 ? 2 : 0],
            ['egg', 1],
            ['shop', row === 2 ? 1 : 0],
          ];
  const kinds = Array.from({ length: count }, () => pick(table, rng));
  if (row === 3 && !kinds.includes('rest')) kinds[0] = 'rest';
  if (row === 5 && !kinds.includes('shop')) kinds[kinds.length - 1] = 'shop';
  return kinds;
}

function pick<T>(table: [T, number][], rng: () => number): T {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [value, weight] of table) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return table[0][0];
}

// --- Navigation ---------------------------------------------------------------------------------

export function nodeById(run: RunState, id: string): RunNode | undefined {
  return run.nodes.find((n) => n.id === id);
}

/** Nodes the player may move to next. */
export function availableNodes(run: RunState): RunNode[] {
  if (run.status !== 'active') return [];
  if (!run.currentId) return run.nodes.filter((n) => n.act === 1 && n.row === 0);
  const current = nodeById(run, run.currentId);
  return (current?.next ?? []).map((id) => nodeById(run, id)).filter((n): n is RunNode => !!n);
}

export function enterNode(run: RunState, nodeId: string): RunState {
  const node = nodeById(run, nodeId);
  if (!node) return run;
  return { ...run, currentId: nodeId, act: node.act, visited: [...run.visited, nodeId] };
}

// --- Encounters ---------------------------------------------------------------------------------

export interface Encounter {
  enemies: { entry: DexEntry; level: number }[];
  boost: number;
  fieldId: number;
  title: string;
}

/**
 * Act difficulty relative to the squad at run start: act 1 matches the squad's stage, each act
 * adds a stage and ~5 levels; bosses are one stage above their act.
 */
function actConfig(run: RunState, act: number) {
  const base = run.baseTier ?? 2;
  const lvl = run.baseLevel ?? 5;
  const clamp = (t: number) => Math.max(0, Math.min(6, t));
  const step = act - 1;
  return {
    min: clamp(base + step),
    max: clamp(base + step + (act === 1 ? 0 : 1)),
    level: Math.max(1, lvl - 1 + step * 5),
    boss: clamp(base + step + 1),
    bossLevel: Math.max(2, lvl + 2 + step * 6),
  };
}

export function encounterFor(index: DexIndex, run: RunState, node: RunNode): Encounter {
  const rng = mulberry32(run.seed ^ hash(node.id));
  const fieldId = run.fieldIds[node.act - 1] ?? run.fieldIds[0];
  const cfg = actConfig(run, node.act);
  const native = index.entries.filter((e) => e.fields.includes(fieldId) && e.level !== null);
  const pickTier = (tier: number): DexEntry => {
    const pool = native.filter((e) => e.tier === tier);
    const fallback = index.entries.filter((e) => e.tier === tier && e.level !== null);
    const list = pool.length >= 3 ? pool : fallback;
    return list[Math.floor(rng() * list.length)];
  };
  const rowLevel = cfg.level + Math.floor(node.row / 2);

  if (node.kind === 'boss') {
    const boss = pickTier(cfg.boss);
    const guards = node.act >= 2 ? [{ entry: pickTier(cfg.max), level: rowLevel + 1 }] : [];
    return {
      enemies: [{ entry: boss, level: cfg.bossLevel }, ...guards],
      boost: 1.1 + node.act * 0.05,
      fieldId,
      title: `${boss.name} guards the gate!`,
    };
  }
  if (node.kind === 'elite') {
    const a = pickTier(cfg.max);
    const b = pickTier(cfg.max);
    return {
      enemies: [
        { entry: a, level: rowLevel + 1 },
        { entry: b, level: rowLevel },
      ],
      boost: 1.1,
      fieldId,
      title: `Elite signal: ${a.name}`,
    };
  }
  const count = node.row >= 3 || node.act >= 3 ? 2 : 1;
  const enemies = Array.from({ length: count }, () => {
    const tier = rng() < 0.6 ? cfg.min : cfg.max;
    return { entry: pickTier(tier), level: Math.max(1, rowLevel - (tier === cfg.max ? 2 : 0)) };
  });
  return { enemies, boost: 1, fieldId, title: `Wild ${enemies.map((e) => e.entry.name).join(' & ')}` };
}

// --- Battle aftermath -----------------------------------------------------------------------------

export interface BattleOutcome {
  won: boolean;
  /** Remaining HP per run member key. */
  hp: Record<string, number>;
  defeated: number[];
  kind: NodeKind;
}

export interface RunLevelUp {
  key: string;
  dexId: number;
  from: number;
  to: number;
}

export function applyBattle(index: DexIndex, run: RunState, outcome: BattleOutcome): { run: RunState; xp: number; data: number; levelUps: RunLevelUp[] } {
  const base = outcome.kind === 'boss' ? 60 : outcome.kind === 'elite' ? 38 : 22;
  const xp = Math.round(base * (1 + (run.act - 1) * 0.7));
  const dataGain = Math.round(
    (outcome.kind === 'boss' ? 45 : outcome.kind === 'elite' ? 30 : 15) * (run.chips.includes('bounty') ? 1.4 : 1),
  );
  const levelUps: RunLevelUp[] = [];
  const medic = run.chips.includes('medic');
  const squad = run.squad.map((m) => {
    const entry = index.byId.get(m.dexId);
    let hp = outcome.hp[m.key] ?? m.hp;
    if (!outcome.won) return { ...m, hp };
    const gained = applyXp(m.level, m.xp, hp > 0 ? xp : Math.round(xp / 2));
    if (gained.gained) levelUps.push({ key: m.key, dexId: m.dexId, from: m.level, to: gained.level });
    const maxHp = entry ? combatStats(entry, gained.level).hp : hp;
    if (hp > 0) {
      // Level-ups heal by the HP growth; medic heals 15%.
      const prevMax = entry ? combatStats(entry, m.level).hp : maxHp;
      hp = Math.min(maxHp, hp + (maxHp - prevMax) + (medic ? Math.round(maxHp * 0.15) : 0));
    }
    return { ...m, level: gained.level, xp: gained.xp, hp };
  });
  const alive = squad.some((m) => m.hp > 0);
  const won = outcome.won && alive;
  const lastAct = run.mode === 'daily' ? 1 : ACTS;
  const cleared = won && outcome.kind === 'boss' && run.act >= lastAct;
  return {
    run: {
      ...run,
      squad,
      data: run.data + (won ? dataGain : 0),
      defeated: won ? [...run.defeated, ...outcome.defeated] : run.defeated,
      status: !won ? 'lost' : cleared ? 'won' : 'active',
    },
    xp,
    data: won ? dataGain : 0,
    levelUps,
  };
}

/** Run members that may digivolve right now (level threshold reached, a next form exists). */
export function runEvolutions(index: DexIndex, run: RunState): { member: RunMember; options: DexEntry[] }[] {
  return run.squad
    .filter((m) => m.hp > 0)
    .map((member) => {
      const entry = index.byId.get(member.dexId);
      if (!entry) return { member, options: [] };
      const need = LEVEL_FOR_TIER[entry.tier + 1];
      if (need === undefined || member.level < need) return { member, options: [] };
      const options = nextForms(index, entry)
        .filter((f) => f.entry.tier === entry.tier + 1)
        .map((f) => f.entry)
        .slice(0, 3);
      return { member, options };
    })
    .filter((x) => x.options.length > 0);
}

export function digivolveMember(index: DexIndex, run: RunState, key: string, targetId: number): RunState {
  const target = index.byId.get(targetId);
  if (!target) return run;
  return {
    ...run,
    digivolved: run.digivolved + 1,
    squad: run.squad.map((m) => {
      if (m.key !== key) return m;
      const old = index.byId.get(m.dexId);
      const ratio = old ? m.hp / combatStats(old, m.level).hp : 1;
      return { ...m, dexId: targetId, hp: Math.max(1, Math.round(combatStats(target, m.level).hp * Math.min(1, ratio + 0.25))) };
    }),
  };
}

export function healSquad(index: DexIndex, run: RunState, fraction: number, revive = false): RunState {
  return {
    ...run,
    squad: run.squad.map((m) => {
      const entry = index.byId.get(m.dexId);
      if (!entry || (m.hp <= 0 && !revive)) return m;
      const max = combatStats(entry, m.level).hp;
      return { ...m, hp: Math.min(max, Math.max(m.hp, 0) + Math.round(max * fraction)) };
    }),
  };
}

export function maxHpOf(index: DexIndex, member: RunMember): number {
  const entry = index.byId.get(member.dexId);
  return entry ? combatStats(entry, member.level).hp : 1;
}

// --- Events ---------------------------------------------------------------------------------

export interface RunEventChoice {
  id: string;
  label: string;
  hint: string;
}

export interface RunEvent {
  id: string;
  title: string;
  text: string;
  icon: string;
  subject: DexEntry | null;
  choices: RunEventChoice[];
}

export function eventFor(index: DexIndex, run: RunState, node: RunNode): RunEvent {
  const rng = mulberry32(run.seed ^ hash(node.id) ^ 0x9e3779b9);
  const fieldId = run.fieldIds[node.act - 1];
  const field = index.fieldById.get(fieldId)?.name ?? 'the Digital World';
  const natives = index.entries.filter((e) => e.fields.includes(fieldId) && (e.tier === 1 || e.tier === 2));
  const subject = natives.length ? natives[Math.floor(rng() * natives.length)] : null;
  const roll = Math.floor(rng() * 5);
  switch (roll) {
    case 0:
      return {
        id: 'lost',
        icon: '🥺',
        title: 'A Lost Digimon',
        text: `A lost ${subject?.name ?? 'Digimon'} wanders the data streams of ${field}, looking for a tamer.`,
        subject,
        choices: [
          { id: 'recruit', label: 'Invite it along', hint: 'Joins your squad for this run (or gives 4 fragments if full).' },
          { id: 'scan', label: 'Scan its data', hint: '+3 fragments, +10 Data.' },
          { id: 'leave', label: 'Wish it luck', hint: 'Your partner gains bond.' },
        ],
      };
    case 1:
      return {
        id: 'spring',
        icon: '⛲',
        title: 'Data Spring',
        text: `Pure, glowing data bubbles up from the ground of ${field}.`,
        subject: null,
        choices: [
          { id: 'heal', label: 'Bathe your squad', hint: 'Heal 40% HP and revive fainted Digimon at 20%.' },
          { id: 'absorb', label: 'Bottle it', hint: '+30 Data.' },
        ],
      };
    case 2:
      return {
        id: 'cache',
        icon: '📦',
        title: 'Corrupted Cache',
        text: 'A flickering data cache hums with unstable energy. It might be treasure… or a trap.',
        subject: null,
        choices: [
          { id: 'open', label: 'Crack it open', hint: '65%: +45 Data & a chip. 35%: squad loses 20% HP.' },
          { id: 'leave', label: 'Leave it alone', hint: 'Nothing happens.' },
        ],
      };
    case 3:
      return {
        id: 'dojo',
        icon: '🥋',
        title: 'Hidden Dojo',
        text: `An old master of ${field} offers to train your squad.`,
        subject: null,
        choices: [
          { id: 'train', label: 'Train hard', hint: 'Every member gains 1 level.' },
          { id: 'meditate', label: 'Meditate', hint: 'Start the next battles with full DigiSoul (Soul Link chip).' },
        ],
      };
    default:
      return {
        id: 'riddle',
        icon: '🦉',
        title: 'The Guardian’s Riddle',
        text: 'A guardian blocks the path: "Which attribute holds the advantage over Virus?"',
        subject: null,
        choices: [
          { id: 'vaccine', label: 'Vaccine', hint: '' },
          { id: 'data', label: 'Data', hint: '' },
          { id: 'free', label: 'Free', hint: '' },
        ],
      };
  }
}

export interface EventResult {
  run: RunState;
  text: string;
  fragments: number[];
  bond: number;
}

export function resolveEvent(index: DexIndex, run: RunState, event: RunEvent, choice: string): EventResult {
  const rng = mulberry32(run.seed ^ hash(event.id + choice + run.visited.length));
  const randomChip = () => {
    const pool = CHIPS.filter((c) => !run.chips.includes(c.id));
    return pool.length ? pool[Math.floor(rng() * pool.length)].id : null;
  };
  switch (`${event.id}:${choice}`) {
    case 'lost:recruit': {
      if (!event.subject) break;
      if (run.squad.length < 3) {
        const level = Math.max(1, Math.round(run.squad.reduce((s, m) => s + m.level, 0) / run.squad.length) - 1);
        const member: RunMember = {
          key: `wild-${run.visited.length}`,
          dexId: event.subject.id,
          level,
          xp: 0,
          hp: combatStats(event.subject, level).hp,
          ownedUid: null,
        };
        return { run: { ...run, squad: [...run.squad, member] }, text: `${event.subject.name} joined your squad!`, fragments: [event.subject.id], bond: 0 };
      }
      return { run, text: `Your squad is full — ${event.subject.name} shares its data instead.`, fragments: Array(4).fill(event.subject.id), bond: 0 };
    }
    case 'lost:scan':
      return { run: { ...run, data: run.data + 10 }, text: 'Data scanned.', fragments: event.subject ? Array(3).fill(event.subject.id) : [], bond: 0 };
    case 'lost:leave':
      return { run, text: 'Your partner looks proud of you.', fragments: [], bond: 6 };
    case 'spring:heal':
      return { run: healSquad(index, healSquad(index, run, 0.2, true), 0.2), text: 'Your squad feels refreshed!', fragments: [], bond: 0 };
    case 'spring:absorb':
      return { run: { ...run, data: run.data + 30 }, text: '+30 Data bottled.', fragments: [], bond: 0 };
    case 'cache:open': {
      if (rng() < 0.65) {
        const chip = randomChip();
        return {
          run: { ...run, data: run.data + 45, chips: chip ? [...run.chips, chip] : run.chips },
          text: `Jackpot! +45 Data${chip ? ` and ${chipById(chip)?.name}` : ''}.`,
          fragments: [],
          bond: 0,
        };
      }
      return { run: damageSquad(index, run, 0.2), text: 'A virus burst! Your squad took damage.', fragments: [], bond: 0 };
    }
    case 'dojo:train':
      return {
        run: { ...run, squad: run.squad.map((m) => ({ ...m, level: Math.min(50, m.level + 1) })) },
        text: 'Every member grew stronger!',
        fragments: [],
        bond: 2,
      };
    case 'dojo:meditate':
      return {
        run: { ...run, chips: run.chips.includes('soul-link') ? run.chips : [...run.chips, 'soul-link'] },
        text: 'Your bond resonates — Soul Link acquired.',
        fragments: [],
        bond: 3,
      };
    case 'riddle:vaccine': {
      const chip = randomChip();
      return {
        run: { ...run, chips: chip ? [...run.chips, chip] : run.chips, data: run.data + 15 },
        text: `"Correct." The guardian grants you ${chip ? chipById(chip)?.name : 'its blessing'} and 15 Data.`,
        fragments: [],
        bond: 0,
      };
    }
    case 'riddle:data':
    case 'riddle:free':
      return { run: damageSquad(index, run, 0.1), text: '"Wrong!" The guardian zaps your squad.', fragments: [], bond: 0 };
  }
  return { run, text: 'You move on.', fragments: [], bond: 0 };
}

function damageSquad(index: DexIndex, run: RunState, fraction: number): RunState {
  return {
    ...run,
    squad: run.squad.map((m) => (m.hp > 0 ? { ...m, hp: Math.max(1, m.hp - Math.round(maxHpOf(index, m) * fraction)) } : m)),
  };
}

// --- Shop & eggs ------------------------------------------------------------------------------

export function shopChips(run: RunState, node: RunNode): ChipDef[] {
  const rng = mulberry32(run.seed ^ hash(node.id) ^ 0x1234);
  const pool = CHIPS.filter((c) => !run.chips.includes(c.id));
  const picks: ChipDef[] = [];
  while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return picks;
}

export function eggFor(index: DexIndex, run: RunState, node: RunNode): DexEntry {
  const rng = mulberry32(run.seed ^ hash(node.id) ^ 0x777);
  const fieldId = run.fieldIds[node.act - 1];
  const tier = node.act >= 2 ? 2 : 1;
  const pool = index.entries.filter((e) => e.tier === tier && e.fields.includes(fieldId));
  const list = pool.length ? pool : index.entries.filter((e) => e.tier === tier);
  return list[Math.floor(rng() * list.length)];
}

// --- End of run ---------------------------------------------------------------------------------

export interface RunRewards {
  bits: number;
  rosterXp: number;
  fragments: number[];
  gateKeys: number;
  item: 'digimental' | 'x-program' | 'dna-charge' | null;
  depth: number;
}

export function runRewards(run: RunState): RunRewards {
  const depth = run.visited.length;
  const cleared = run.status === 'won';
  const bosses = run.visited.filter((id) => id.endsWith('r6n0')).length - (run.status === 'lost' && run.currentId?.endsWith('r6n0') ? 1 : 0);
  const fragments = run.chips.includes('scanner') ? [...run.defeated, ...run.defeated] : run.defeated;
  const rng = mulberry32(run.seed ^ depth);
  const items = ['digimental', 'x-program', 'dna-charge'] as const;
  return {
    bits: Math.round(depth * 6 + run.data * 0.6 + bosses * 60 + (cleared ? 150 : 0)) * (run.mode === 'daily' ? 2 : 1),
    rosterXp: Math.round(depth * 9 + bosses * 40),
    fragments,
    gateKeys: cleared ? (run.mode === 'daily' ? 1 : 2) : 0,
    item: bosses > 0 && rng() < 0.4 + bosses * 0.2 ? items[Math.floor(rng() * items.length)] : null,
    depth,
  };
}

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
