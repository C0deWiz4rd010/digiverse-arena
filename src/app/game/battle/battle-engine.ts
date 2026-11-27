/**
 * Interactive turn-based battle engine — a pure, seeded state machine.
 *
 *   let s = createBattle(setup);
 *   while (s.phase !== 'over') s = s.phase === 'command' ? act(s, choice) : advance(s);
 *
 * Each call returns a NEW state plus the events produced, which the UI animates in order.
 * 3v3 (or fewer), one active fighter per side, speed-ordered turns, attribute triangle, elemental
 * matchups, status effects, guard/charge, swapping, and a DigiSoul gauge that enables one
 * Warp-Digivolution per battle.
 */
import type { DexEntry, DexIndex } from '../../core/dex/dex-index';
import { mulberry32 } from '../../core/utils/seed';
import { warpForm } from '../evolution/digivolve';
import {
  attributeMultiplier,
  bodyElement,
  combatStats,
  elementMultiplier,
  skillsFor,
  type BattleSkill,
  type CombatStats,
  type Element,
  type StatusId,
} from '../model/stats';

export type Side = 'player' | 'enemy';

export interface FighterSetup {
  entry: DexEntry;
  level: number;
  /** Start HP (for persistent HP across a Gate run). Defaults to max. */
  hp?: number;
  /** Owned uid / run member key, echoed back in results. */
  ref?: string;
}

export interface BattleSetup {
  player: FighterSetup[];
  enemy: FighterSetup[];
  seed: number;
  /** Field (biome) id — Digimon native to it get +10% damage. */
  fieldId?: number | null;
  /** Elite/boss enemies hit harder. */
  enemyBoost?: number;
  /** Player damage multiplier from run chips etc. */
  playerBoost?: number;
  /** Element-specific player bonuses from chips. */
  elementBoost?: Partial<Record<Element, number>>;
  /** Starting DigiSoul for the player (0..100). */
  startSoul?: number;
  allowWarp?: boolean;
}

export interface Fighter {
  key: string;
  side: Side;
  ref: string | null;
  entry: DexEntry;
  /** Original entry (before warp). */
  baseEntry: DexEntry;
  level: number;
  stats: CombatStats;
  maxHp: number;
  hp: number;
  skills: BattleSkill[];
  cooldowns: Record<string, number>;
  status: { id: StatusId; turns: number } | null;
  guarding: boolean;
  body: Element;
  warped: boolean;
  fainted: boolean;
}

export type Command =
  | { type: 'skill'; skillId: string }
  | { type: 'guard' }
  | { type: 'swap'; key: string }
  | { type: 'warp' };

export type BattleEvent =
  | { type: 'announce'; text: string }
  | { type: 'skill'; side: Side; key: string; name: string; skill: string; element: Element }
  | {
      type: 'hit';
      side: Side;
      key: string;
      amount: number;
      crit: boolean;
      effectiveness: 'super' | 'weak' | 'normal';
      hp: number;
      maxHp: number;
    }
  | { type: 'miss'; side: Side; key: string }
  | { type: 'heal'; side: Side; key: string; amount: number; hp: number; maxHp: number }
  | { type: 'status'; side: Side; key: string; status: StatusId | null; text: string }
  | { type: 'guard'; side: Side; key: string }
  | { type: 'swap'; side: Side; key: string; name: string }
  | { type: 'warp'; side: Side; key: string; from: DexEntry; to: DexEntry }
  | { type: 'faint'; side: Side; key: string; name: string }
  | { type: 'soul'; value: number }
  | { type: 'end'; winner: Side };

export interface BattleState {
  phase: 'command' | 'forced-swap' | 'over';
  turn: number;
  seed: number;
  rngState: number;
  player: Fighter[];
  enemy: Fighter[];
  activePlayer: string;
  activeEnemy: string;
  soul: number;
  warpUsed: boolean;
  allowWarp: boolean;
  fieldId: number | null;
  enemyBoost: number;
  playerBoost: number;
  elementBoost: Partial<Record<Element, number>>;
  winner: Side | null;
  log: BattleEvent[];
}

export interface StepResult {
  state: BattleState;
  events: BattleEvent[];
}

// --- Setup ------------------------------------------------------------------------------------

export function createBattle(setup: BattleSetup): BattleState {
  const player = setup.player.map((f, i) => makeFighter('player', f, i));
  const enemy = setup.enemy.map((f, i) => makeFighter('enemy', f, i));
  const firstAlive = (list: Fighter[]) => (list.find((f) => !f.fainted) ?? list[0]).key;
  return {
    phase: 'command',
    turn: 1,
    seed: setup.seed,
    rngState: setup.seed >>> 0,
    player,
    enemy,
    activePlayer: firstAlive(player),
    activeEnemy: firstAlive(enemy),
    soul: Math.max(0, Math.min(100, setup.startSoul ?? 0)),
    warpUsed: false,
    allowWarp: setup.allowWarp ?? true,
    fieldId: setup.fieldId ?? null,
    enemyBoost: setup.enemyBoost ?? 1,
    playerBoost: setup.playerBoost ?? 1,
    elementBoost: setup.elementBoost ?? {},
    winner: null,
    log: [],
  };
}

function makeFighter(side: Side, setup: FighterSetup, index: number): Fighter {
  const stats = combatStats(setup.entry, setup.level);
  const hp = Math.max(0, Math.min(stats.hp, setup.hp ?? stats.hp));
  return {
    key: `${side}-${index}`,
    side,
    ref: setup.ref ?? null,
    entry: setup.entry,
    baseEntry: setup.entry,
    level: setup.level,
    stats,
    maxHp: stats.hp,
    hp,
    skills: skillsFor(setup.entry),
    cooldowns: {},
    status: null,
    guarding: false,
    body: bodyElement(setup.entry),
    warped: false,
    fainted: hp <= 0,
  };
}

// --- Queries ------------------------------------------------------------------------------------

export function active(state: BattleState, side: Side): Fighter {
  const list = side === 'player' ? state.player : state.enemy;
  const key = side === 'player' ? state.activePlayer : state.activeEnemy;
  return list.find((f) => f.key === key) as Fighter;
}

export function canWarp(state: BattleState, index: DexIndex): boolean {
  if (!state.allowWarp || state.warpUsed || state.soul < 100 || state.phase !== 'command') return false;
  return !!warpForm(index, active(state, 'player').entry);
}

/** Damage preview/effectiveness of a skill against the current enemy (for UI hints). */
export function effectiveness(state: BattleState, skill: BattleSkill): 'super' | 'weak' | 'normal' {
  const attacker = active(state, 'player');
  const defender = active(state, 'enemy');
  const m =
    attributeMultiplier(attacker.entry.attribute, defender.entry.attribute) *
    elementMultiplier(skill.element, defender.body);
  return m > 1.05 ? 'super' : m < 0.95 ? 'weak' : 'normal';
}

export function isReady(fighter: Fighter, skill: BattleSkill): boolean {
  return !fighter.cooldowns[skill.id];
}

// --- Player turn --------------------------------------------------------------------------------

/**
 * Resolves one full round: the player's command + the enemy AI's command, in speed order,
 * followed by end-of-round effects. Requires `phase === 'command'`.
 */
export function act(prev: BattleState, command: Command, index?: DexIndex): StepResult {
  if (prev.phase !== 'command') return { state: prev, events: [] };
  const state = clone(prev);
  const events: BattleEvent[] = [];
  const rng = rngFor(state);

  // Free actions that happen before speed order: swap & warp.
  if (command.type === 'swap') {
    doSwap(state, 'player', command.key, events);
  }
  if (command.type === 'warp' && index) {
    doWarp(state, index, events);
  }

  const enemyCommand = chooseEnemyCommand(state, rng);
  if (enemyCommand.type === 'swap') doSwap(state, 'enemy', enemyCommand.key, events);

  const p = active(state, 'player');
  const e = active(state, 'enemy');
  const playerAttack: Command | null = command.type === 'skill' || command.type === 'guard' ? command : null;
  const enemyAttack = enemyCommand.type === 'swap' ? null : enemyCommand;

  const pSpeed = effSpeed(p);
  const eSpeed = effSpeed(e);
  const playerFirst = pSpeed > eSpeed || (pSpeed === eSpeed && rng() < 0.5);
  const order: [Side, Command | null][] = playerFirst
    ? [
        ['player', playerAttack],
        ['enemy', enemyAttack],
      ]
    : [
        ['enemy', enemyAttack],
        ['player', playerAttack],
      ];

  for (const [side, cmd] of order) {
    if (state.phase === 'over') break;
    const actor = active(state, side);
    if (!cmd || actor.fainted) continue;
    takeAction(state, actor, cmd, rng, events);
    if (checkFaints(state, events)) break;
  }

  if (state.phase !== 'over') endOfRound(state, rng, events);
  return finish(state, rng, events);
}

/** After a player fighter faints, the player must choose a replacement. */
export function forcedSwap(prev: BattleState, key: string): StepResult {
  if (prev.phase !== 'forced-swap') return { state: prev, events: [] };
  const state = clone(prev);
  const events: BattleEvent[] = [];
  doSwap(state, 'player', key, events);
  state.phase = 'command';
  return finish(state, rngFor(state), events);
}

/** Simple auto-pilot for the player (Auto-Battle toggle). */
export function autoCommand(state: BattleState, index?: DexIndex): Command {
  if (index && canWarp(state, index)) return { type: 'warp' };
  const rng = mulberry32(state.rngState ^ 0x5bd1e995);
  return chooseCommandFor(state, 'player', rng);
}

// --- Internals --------------------------------------------------------------------------------

function takeAction(state: BattleState, actor: Fighter, cmd: Command, rng: () => number, events: BattleEvent[]): void {
  // Status that can block a turn
  if (actor.status?.id === 'freeze' && rng() < 0.35) {
    events.push({ type: 'status', side: actor.side, key: actor.key, status: 'freeze', text: `${actor.entry.name} is frozen solid!` });
    return;
  }
  if (actor.status?.id === 'shock' && rng() < 0.22) {
    events.push({ type: 'status', side: actor.side, key: actor.key, status: 'shock', text: `${actor.entry.name} is paralysed!` });
    return;
  }

  if (cmd.type === 'guard') {
    actor.guarding = true;
    events.push({ type: 'guard', side: actor.side, key: actor.key });
    if (actor.side === 'player') gainSoul(state, 14, events);
    return;
  }
  if (cmd.type !== 'skill') return;

  const skill = actor.skills.find((s) => s.id === cmd.skillId) ?? actor.skills[0];
  const target = active(state, actor.side === 'player' ? 'enemy' : 'player');
  events.push({ type: 'skill', side: actor.side, key: actor.key, name: actor.entry.name, skill: skill.name, element: skill.element });
  if (skill.cooldown) actor.cooldowns[skill.id] = skill.cooldown + 1;

  if (skill.kind === 'support') {
    const amount = Math.round(actor.maxHp * 0.28 + actor.stats.spi * 0.6);
    actor.hp = Math.min(actor.maxHp, actor.hp + amount);
    actor.status = { id: 'shield', turns: 2 };
    events.push({ type: 'heal', side: actor.side, key: actor.key, amount, hp: actor.hp, maxHp: actor.maxHp });
    events.push({ type: 'status', side: actor.side, key: actor.key, status: 'shield', text: `${actor.entry.name} raised a data shield!` });
    if (actor.side === 'player') gainSoul(state, 10, events);
    return;
  }

  const blind = actor.status?.id === 'blind' ? 18 : 0;
  if (rng() * 100 > skill.accuracy - blind) {
    events.push({ type: 'miss', side: target.side, key: target.key });
    return;
  }

  const attr = attributeMultiplier(actor.entry.attribute, target.entry.attribute);
  const elem = elementMultiplier(skill.element, target.body);
  const typeMult = attr * elem;
  const crit = rng() < 0.07 + actor.stats.spd / 1600;
  const native = state.fieldId != null && actor.entry.fields.includes(state.fieldId) ? 1.1 : 1;
  const boost =
    actor.side === 'enemy'
      ? state.enemyBoost
      : state.playerBoost * (1 + (state.elementBoost[skill.element] ?? 0));
  const defense = target.stats.def * (target.status?.id === 'bind' ? 0.7 : 1);
  const offense = skill.kind === 'finisher' ? actor.stats.atk * 0.6 + actor.stats.spi * 0.5 : actor.stats.atk;
  const ratio = offense / Math.max(10, defense);
  let damage = (skill.power * 0.5 * ratio + actor.level * 0.8 + 3) * typeMult * native * boost;
  damage *= crit ? 1.6 : 1;
  damage *= 0.9 + rng() * 0.2;
  if (target.guarding) damage *= 0.45;
  if (target.status?.id === 'shield') damage *= 0.5;
  const amount = Math.max(1, Math.round(damage));
  target.hp = Math.max(0, target.hp - amount);
  events.push({
    type: 'hit',
    side: target.side,
    key: target.key,
    amount,
    crit,
    effectiveness: typeMult > 1.05 ? 'super' : typeMult < 0.95 ? 'weak' : 'normal',
    hp: target.hp,
    maxHp: target.maxHp,
  });

  if (actor.side === 'player') gainSoul(state, (crit ? 16 : 9) + (typeMult > 1.05 ? 6 : 0), events);
  if (target.side === 'player') gainSoul(state, 7, events);

  if (skill.status && target.hp > 0 && !target.status && rng() < skill.status.chance) {
    target.status = { id: skill.status.id, turns: 3 };
    events.push({ type: 'status', side: target.side, key: target.key, status: skill.status.id, text: statusText(target, skill.status.id) });
  }
}

function endOfRound(state: BattleState, rng: () => number, events: BattleEvent[]): void {
  for (const f of [active(state, 'player'), active(state, 'enemy')]) {
    f.guarding = false;
    for (const id of Object.keys(f.cooldowns)) {
      f.cooldowns[id] = Math.max(0, f.cooldowns[id] - 1);
      if (!f.cooldowns[id]) delete f.cooldowns[id];
    }
    if (f.fainted) continue;
    if (f.status?.id === 'burn') {
      const amount = Math.max(1, Math.round(f.maxHp * 0.07));
      f.hp = Math.max(0, f.hp - amount);
      events.push({ type: 'hit', side: f.side, key: f.key, amount, crit: false, effectiveness: 'normal', hp: f.hp, maxHp: f.maxHp });
    }
    if (f.status) {
      f.status.turns--;
      if (f.status.turns <= 0) {
        events.push({ type: 'status', side: f.side, key: f.key, status: null, text: `${f.entry.name} recovered.` });
        f.status = null;
      }
    }
  }
  void rng;
  checkFaints(state, events);
  state.turn++;
}

/** Marks fainted fighters, auto-replaces enemies, flags player forced swap or game over. */
function checkFaints(state: BattleState, events: BattleEvent[]): boolean {
  let stop = false;
  for (const side of ['enemy', 'player'] as Side[]) {
    const f = active(state, side);
    if (f.hp > 0 || f.fainted) continue;
    f.fainted = true;
    f.status = null;
    events.push({ type: 'faint', side, key: f.key, name: f.entry.name });
    const team = side === 'player' ? state.player : state.enemy;
    const next = team.find((m) => !m.fainted);
    if (!next) {
      state.phase = 'over';
      state.winner = side === 'player' ? 'enemy' : 'player';
      events.push({ type: 'end', winner: state.winner });
      return true;
    }
    if (side === 'enemy') {
      state.activeEnemy = next.key;
      events.push({ type: 'swap', side, key: next.key, name: next.entry.name });
    } else {
      state.phase = 'forced-swap';
    }
    stop = true;
  }
  return stop;
}

function doSwap(state: BattleState, side: Side, key: string, events: BattleEvent[]): void {
  const team = side === 'player' ? state.player : state.enemy;
  const next = team.find((f) => f.key === key && !f.fainted);
  if (!next) return;
  const current = active(state, side);
  if (current.key === key) return;
  current.guarding = false;
  if (side === 'player') state.activePlayer = key;
  else state.activeEnemy = key;
  events.push({ type: 'swap', side, key, name: next.entry.name });
}

function doWarp(state: BattleState, index: DexIndex, events: BattleEvent[]): void {
  if (state.warpUsed || state.soul < 100) return;
  const f = active(state, 'player');
  const form = warpForm(index, f.entry);
  if (!form) return;
  const hpRatio = f.hp / f.maxHp;
  const stats = combatStats(form, f.level + 4);
  const from = f.entry;
  f.entry = form;
  f.stats = stats;
  f.maxHp = stats.hp;
  f.hp = Math.max(1, Math.round(stats.hp * Math.min(1, hpRatio + 0.35)));
  f.skills = skillsFor(form);
  f.cooldowns = {};
  f.body = bodyElement(form);
  f.status = null;
  f.warped = true;
  state.warpUsed = true;
  state.soul = 0;
  events.push({ type: 'warp', side: 'player', key: f.key, from, to: form });
  events.push({ type: 'soul', value: 0 });
}

function chooseEnemyCommand(state: BattleState, rng: () => number): Command {
  return chooseCommandFor(state, 'enemy', rng);
}

/** Heuristic AI: prefers effective & strong ready skills, heals when low, swaps out of bad matchups. */
function chooseCommandFor(state: BattleState, side: Side, rng: () => number): Command {
  const me = active(state, side);
  const foe = active(state, side === 'player' ? 'enemy' : 'player');
  const team = side === 'player' ? state.player : state.enemy;
  const bench = team.filter((f) => !f.fainted && f.key !== me.key);

  const attrAgainstMe = attributeMultiplier(foe.entry.attribute, me.entry.attribute);
  if (side === 'enemy' && attrAgainstMe > 1.2 && me.hp / me.maxHp < 0.5 && bench.length && rng() < 0.3) {
    const better = bench.find((b) => attributeMultiplier(foe.entry.attribute, b.entry.attribute) <= 1);
    if (better) return { type: 'swap', key: better.key };
  }

  const ready = me.skills.filter((s) => !me.cooldowns[s.id]);
  const support = ready.find((s) => s.kind === 'support');
  if (support && me.hp / me.maxHp < 0.4 && rng() < 0.7) return { type: 'skill', skillId: support.id };

  const scored = ready
    .filter((s) => s.kind !== 'support')
    .map((s) => {
      const mult = attributeMultiplier(me.entry.attribute, foe.entry.attribute) * elementMultiplier(s.element, foe.body);
      return { s, score: s.power * mult * (s.accuracy / 100) * (0.85 + rng() * 0.3) };
    })
    .sort((a, b) => b.score - a.score);
  if (side === 'enemy' && rng() < 0.08) return { type: 'guard' };
  return { type: 'skill', skillId: (scored[0]?.s ?? me.skills[0]).id };
}

function gainSoul(state: BattleState, amount: number, events: BattleEvent[]): void {
  if (state.warpUsed) return;
  const before = state.soul;
  state.soul = Math.min(100, state.soul + amount);
  if (state.soul !== before) events.push({ type: 'soul', value: state.soul });
}

function effSpeed(f: Fighter): number {
  return f.stats.spd * (f.status?.id === 'shock' ? 0.5 : 1);
}

function statusText(target: Fighter, id: StatusId): string {
  const name = target.entry.name;
  switch (id) {
    case 'burn':
      return `${name} is burning!`;
    case 'freeze':
      return `${name} was frozen!`;
    case 'shock':
      return `${name} is shocked!`;
    case 'bind':
      return `${name} is bound — defense fell!`;
    case 'blind':
      return `${name} is blinded!`;
    case 'shield':
      return `${name} is shielded.`;
  }
}

function finish(state: BattleState, rng: () => number, events: BattleEvent[]): StepResult {
  state.rngState = Math.floor(rng() * 4294967296) >>> 0;
  state.log = [...state.log, ...events].slice(-60);
  return { state, events };
}

function rngFor(state: BattleState): () => number {
  return mulberry32(state.rngState);
}

function clone(state: BattleState): BattleState {
  const copyF = (f: Fighter): Fighter => ({
    ...f,
    cooldowns: { ...f.cooldowns },
    status: f.status ? { ...f.status } : null,
  });
  return { ...state, player: state.player.map(copyF), enemy: state.enemy.map(copyF), log: state.log };
}
