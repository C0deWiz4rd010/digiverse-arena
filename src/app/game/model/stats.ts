/**
 * Combat stats & skills derived deterministically from a DexEntry (+ level). Replaces the old
 * Digimon-detail based derivation so battles work purely from the static index.
 */
import type { AttributeName, DexEntry, DexSkill } from '../../core/dex/dex-index';
import { mulberry32 } from '../../core/utils/seed';

export interface CombatStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  spi: number;
}

export const STAT_LABELS: Record<keyof CombatStats, string> = {
  hp: 'HP',
  atk: 'Attack',
  def: 'Defense',
  spd: 'Speed',
  spi: 'Spirit',
};

export type Element =
  | 'Fire'
  | 'Water'
  | 'Ice'
  | 'Electric'
  | 'Wind'
  | 'Light'
  | 'Dark'
  | 'Machine'
  | 'Nature'
  | 'Physical'
  | 'Support'
  | 'Data';

export type StatusId = 'burn' | 'freeze' | 'shock' | 'bind' | 'blind' | 'shield';

export interface BattleSkill {
  id: string;
  name: string;
  element: Element;
  kind: 'damage' | 'support' | 'finisher';
  power: number;
  accuracy: number;
  cooldown: number;
  /** Status inflicted on hit (chance in 0..1). */
  status: { id: StatusId; chance: number } | null;
}

const TYPE_KEYWORDS: Record<keyof CombatStats, string[]> = {
  hp: ['ancient', 'beast', 'aquatic', 'dragon', 'plant', 'rock', 'shell', 'giant'],
  atk: ['beast', 'dragon', 'dark', 'demon', 'fire', 'weapon', 'warrior', 'dinosaur'],
  def: ['armor', 'machine', 'rock', 'shell', 'holy', 'steel', 'cyborg'],
  spd: ['bird', 'insect', 'wind', 'wing', 'fairy', 'light', 'avian'],
  spi: ['angel', 'demon', 'holy', 'magic', 'spirit', 'undead', 'wizard', 'god'],
};

/** Base stat multipliers by tier (Fresh → Ultra). */
const TIER_BASE = [26, 36, 52, 70, 88, 106, 124];

export function combatStats(entry: DexEntry, level = 1): CombatStats {
  const rng = mulberry32(entry.id * 7919);
  const base = TIER_BASE[entry.tier] ?? 52;
  const typeText = entry.types.join(' ').toLowerCase();
  const scale = 1 + (Math.max(1, level) - 1) * 0.045;
  const stat = (key: keyof CombatStats, weight: number, bonus = 0): number => {
    const keyword = TYPE_KEYWORDS[key].some((w) => typeText.includes(w)) ? 0.12 : 0;
    const jitter = 0.88 + rng() * 0.24;
    return Math.round((base * weight * (1 + keyword) * jitter + bonus) * scale);
  };
  const a = entry.attribute;
  const x = entry.xAntibody ? 4 : 0;
  return {
    hp: stat('hp', 2.6, a === 'Data' || a === 'Free' ? 10 : 0) + 20,
    atk: stat('atk', 1, (a === 'Virus' ? 6 : 0) + x),
    def: stat('def', 0.9, (a === 'Vaccine' ? 6 : 0) + x),
    spd: stat('spd', 0.85, x),
    spi: stat('spi', 0.9, (a === 'Variable' ? 6 : 0) + x),
  };
}

export function statTotal(stats: CombatStats): number {
  return stats.hp / 2.6 + stats.atk + stats.def + stats.spd + stats.spi;
}

/** Combat power: one number summarising strength (for UI & matchmaking). */
export function combatPower(entry: DexEntry, level = 1): number {
  return Math.round(statTotal(combatStats(entry, level)) * 3.2);
}

const ELEMENT_ORDER: Element[] = [
  'Fire',
  'Water',
  'Ice',
  'Electric',
  'Wind',
  'Light',
  'Dark',
  'Machine',
  'Nature',
  'Physical',
  'Support',
  'Data',
];

const STATUS_BY_ELEMENT: Partial<Record<Element, StatusId>> = {
  Fire: 'burn',
  Ice: 'freeze',
  Water: 'freeze',
  Electric: 'shock',
  Nature: 'bind',
  Dark: 'blind',
  Machine: 'shock',
};

export function skillsFor(entry: DexEntry): BattleSkill[] {
  const source: DexSkill[] = entry.skills.length
    ? entry.skills
    : [{ name: `${entry.name.split(' ')[0]} Strike`, tags: ['Physical'], kind: 'damage' }];
  const skills = source.slice(0, 3).map((skill, i) => toBattleSkill(entry, skill, i));
  // Every Digimon also has a basic, never-on-cooldown attack.
  skills.unshift({
    id: `${entry.id}:basic`,
    name: basicAttackName(entry),
    element: 'Physical',
    kind: 'damage',
    power: 30 + entry.tier * 3,
    accuracy: 97,
    cooldown: 0,
    status: null,
  });
  return skills;
}

function toBattleSkill(entry: DexEntry, skill: DexSkill, index: number): BattleSkill {
  const element = (ELEMENT_ORDER.find((e) => e !== 'Data' && e !== 'Support' && skill.tags.includes(e)) ??
    (skill.tags.includes('Support') ? 'Support' : 'Data')) as Element;
  const kind = skill.kind === 'support' && element !== 'Support' && skill.tags.length > 1 ? 'damage' : skill.kind;
  const finisher = kind === 'finisher' || index === 2;
  const statusId = kind === 'support' ? 'shield' : (STATUS_BY_ELEMENT[element] ?? null);
  return {
    id: `${entry.id}:${index}`,
    name: titleCase(skill.name),
    element,
    kind: kind === 'support' ? 'support' : finisher ? 'finisher' : 'damage',
    power: kind === 'support' ? 0 : Math.round(48 + entry.tier * 4 + (finisher ? 26 : index * 6)),
    accuracy: kind === 'support' ? 100 : finisher ? 80 : 90,
    cooldown: kind === 'support' ? 3 : finisher ? 3 : 1,
    status: statusId ? { id: statusId, chance: kind === 'support' ? 1 : finisher ? 0.35 : 0.22 } : null,
  };
}

function basicAttackName(entry: DexEntry): string {
  const t = entry.types.join(' ').toLowerCase();
  if (/bird|avian/.test(t)) return 'Wing Rush';
  if (/machine|cyborg|android/.test(t)) return 'Servo Punch';
  if (/dragon|dinosaur|reptile/.test(t)) return 'Tail Smash';
  if (/beast|animal/.test(t)) return 'Pounce';
  if (/plant|vegetation/.test(t)) return 'Vine Whip';
  if (/aquatic|fish/.test(t)) return 'Splash';
  if (entry.tier <= 1) return 'Bubble Blow';
  return 'Tackle';
}

function titleCase(value: string): string {
  return value.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

// --- Attribute triangle -------------------------------------------------------------------------

export function attributeMultiplier(attacker: AttributeName, defender: AttributeName): number {
  if (attacker === 'Unknown' || defender === 'Unknown') return 1;
  if (attacker === 'Free' || attacker === 'Variable' || defender === 'Free' || defender === 'Variable') return 1;
  const beats: Record<string, string> = { Vaccine: 'Virus', Virus: 'Data', Data: 'Vaccine' };
  if (beats[attacker] === defender) return 1.5;
  if (beats[defender] === attacker) return 0.67;
  return 1;
}

/** Elemental matchups (light flavour layer on top of attributes). */
const ELEMENT_BEATS: Partial<Record<Element, Element[]>> = {
  Fire: ['Nature', 'Ice', 'Machine'],
  Water: ['Fire'],
  Ice: ['Nature', 'Wind'],
  Electric: ['Water', 'Machine', 'Wind'],
  Wind: ['Nature'],
  Light: ['Dark'],
  Dark: ['Light'],
  Machine: ['Ice'],
  Nature: ['Water', 'Electric'],
};

/** Typical elemental "body" of a Digimon, derived from its own skills. */
export function bodyElement(entry: DexEntry): Element {
  const counts = new Map<Element, number>();
  for (const s of entry.skills) for (const t of s.tags) counts.set(t as Element, (counts.get(t as Element) ?? 0) + 1);
  counts.delete('Physical');
  counts.delete('Support');
  counts.delete('Data');
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Data';
}

export function elementMultiplier(skill: Element, defender: Element): number {
  return ELEMENT_BEATS[skill]?.includes(defender) ? 1.2 : 1;
}

export const ELEMENT_ICONS: Record<Element, string> = {
  Fire: '🔥',
  Water: '💧',
  Ice: '❄️',
  Electric: '⚡',
  Wind: '🌪️',
  Light: '✨',
  Dark: '🌑',
  Machine: '⚙️',
  Nature: '🌿',
  Physical: '👊',
  Support: '🛡️',
  Data: '💠',
};

export const STATUS_INFO: Record<StatusId, { label: string; icon: string; description: string }> = {
  burn: { label: 'Burn', icon: '🔥', description: 'Takes damage every turn.' },
  freeze: { label: 'Freeze', icon: '❄️', description: 'May skip its turn.' },
  shock: { label: 'Shock', icon: '⚡', description: 'Speed halved, may be paralysed.' },
  bind: { label: 'Bind', icon: '🌿', description: 'Defense lowered.' },
  blind: { label: 'Blind', icon: '🌑', description: 'Accuracy lowered.' },
  shield: { label: 'Shield', icon: '🛡️', description: 'Halves incoming damage.' },
};
