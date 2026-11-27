/**
 * Arcade minigames — pure generators & scoring, all fed by the static dex index.
 */
import { linearLine, type DexEntry, type DexIndex } from '../../core/dex/dex-index';
import { mulberry32 } from '../../core/utils/seed';

export type MinigameId = 'digidle' | 'silhouette' | 'pixel' | 'lineup' | 'rush' | 'clash' | 'memory' | 'jogress';

export interface MinigameDef {
  id: MinigameId;
  title: string;
  tagline: string;
  icon: string;
  howTo: string;
  /** Accent hue for the cabinet. */
  color: string;
  daily?: boolean;
}

export const MINIGAMES: readonly MinigameDef[] = [
  {
    id: 'digidle',
    title: 'Digidle',
    tagline: 'One mystery Digimon a day.',
    icon: '🧩',
    howTo: 'Guess today’s Digimon in 8 tries. Each guess reveals clues: stage, attribute, type, field, release year and evolution links.',
    color: '#ffc23d',
    daily: true,
  },
  {
    id: 'silhouette',
    title: 'Who’s That Digimon?',
    tagline: 'Name the shadow before time runs out.',
    icon: '👤',
    howTo: '10 silhouettes, 4 answers each. Fast answers and streaks multiply your score.',
    color: '#00e5ff',
  },
  {
    id: 'pixel',
    title: 'Pixel Reveal',
    tagline: 'From 4 pixels to full HD.',
    icon: '🟪',
    howTo: 'The image sharpens every second. The earlier you guess right, the more points you get.',
    color: '#b57bff',
  },
  {
    id: 'lineup',
    title: 'Evolution Line-Up',
    tagline: 'Put real evolution lines in order.',
    icon: '🧬',
    howTo: 'Tap the Digimon from the earliest to the latest stage. 6 lines, mistakes cost time.',
    color: '#3dffa8',
  },
  {
    id: 'rush',
    title: 'Attribute Rush',
    tagline: 'Vaccine, Data or Virus — fast!',
    icon: '⚡',
    howTo: 'Sort each Digimon into its attribute before the timer bar empties. Speeds up every 5 hits. 3 lives.',
    color: '#ff4d7d',
  },
  {
    id: 'clash',
    title: 'Year Clash',
    tagline: 'Which one debuted first?',
    icon: '📅',
    howTo: 'Two Digimon, pick the one that was released earlier. How long can your streak go?',
    color: '#4cc9ff',
  },
  {
    id: 'memory',
    title: 'Memory Digivolve',
    tagline: 'Match each Digimon with its evolution.',
    icon: '🃏',
    howTo: 'Flip cards to find pairs — but a pair is a Digimon and its next stage, not twins.',
    color: '#ff9f1c',
  },
  {
    id: 'jogress',
    title: 'Evo Detective',
    tagline: 'Who digivolves into whom?',
    icon: '🔎',
    howTo: 'You see a Digimon. Pick which of four Digimon can digivolve into it. 10 cases.',
    color: '#c58bff',
  },
];

export function minigameDef(id: string): MinigameDef | undefined {
  return MINIGAMES.find((g) => g.id === id);
}

// --- Pools ------------------------------------------------------------------------------------

/** Well-known-first pool: classic Digimon have low ids; difficulty widens the range. */
export function pool(index: DexIndex, difficulty = 0): DexEntry[] {
  const limit = 380 + difficulty * 160;
  return index.entries.filter((e) => e.id <= limit && e.level !== null && e.tier >= 1);
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sample<T>(list: T[], n: number, rng: () => number, exclude: (x: T) => boolean = () => false): T[] {
  return shuffle(
    list.filter((x) => !exclude(x)),
    rng,
  ).slice(0, n);
}

// --- Choice rounds (silhouette, pixel) ------------------------------------------------------------

export interface ChoiceRound {
  target: DexEntry;
  choices: DexEntry[];
}

export function choiceRounds(index: DexIndex, seed: number, count = 10): ChoiceRound[] {
  const rng = mulberry32(seed);
  const used = new Set<number>();
  return Array.from({ length: count }, (_, r) => {
    const p = pool(index, Math.floor(r / 3));
    const target = sample(p, 1, rng, (e) => used.has(e.id) || /\(/.test(e.name))[0] ?? p[0];
    used.add(target.id);
    // Distractors from the same stage feel fair but tricky.
    const sameTier = p.filter((e) => e.tier === target.tier && e.id !== target.id);
    const distractors = sample(sameTier.length >= 3 ? sameTier : p, 3, rng, (e) => e.id === target.id);
    return { target, choices: shuffle([target, ...distractors], rng) };
  });
}

// --- Digidle ------------------------------------------------------------------------------------

export type Clue = 'match' | 'partial' | 'miss' | 'higher' | 'lower' | 'close';

export interface DigidleRow {
  guess: DexEntry;
  stage: Clue;
  attribute: Clue;
  type: Clue;
  field: Clue;
  year: Clue;
  evolution: Clue;
  solved: boolean;
}

export const DIGIDLE_TRIES = 8;

export function digidleTarget(index: DexIndex, day: number): DexEntry {
  const candidates = pool(index, 1).filter((e) => e.tier >= 2 && e.tier <= 5 && e.year > 0 && e.types.length > 0);
  return candidates[Math.floor(mulberry32(day * 2654435761)() * candidates.length)];
}

export function digidleCompare(guess: DexEntry, target: DexEntry): DigidleRow {
  const overlap = (a: (string | number)[], b: (string | number)[]) => {
    const shared = a.filter((x) => b.includes(x)).length;
    if (shared && shared === a.length && a.length === b.length) return 'match' as Clue;
    return shared ? ('partial' as Clue) : ('miss' as Clue);
  };
  const order = (g: number, t: number): Clue => (g === t ? 'match' : t > g ? 'higher' : 'lower');
  const linked =
    guess.id === target.id
      ? 'match'
      : guess.next.some((n) => n.id === target.id) || target.next.some((n) => n.id === guess.id)
        ? 'close'
        : 'miss';
  return {
    guess,
    stage: order(guess.tier, target.tier),
    attribute: guess.attribute === target.attribute ? 'match' : 'miss',
    type: overlap(guess.types, target.types),
    field: overlap(guess.fields, target.fields),
    year: order(guess.year, target.year),
    evolution: linked,
    solved: guess.id === target.id,
  };
}

export function digidleShare(rows: DigidleRow[], day: number, solved: boolean): string {
  const icon = (c: Clue) =>
    c === 'match' ? '🟩' : c === 'partial' || c === 'close' ? '🟨' : c === 'higher' ? '🔼' : c === 'lower' ? '🔽' : '⬛';
  const lines = rows.map((r) => [r.stage, r.attribute, r.type, r.field, r.year, r.evolution].map(icon).join(''));
  return `Digidle #${day % 10000} ${solved ? rows.length : 'X'}/${DIGIDLE_TRIES}\n${lines.join('\n')}\nDigiVerse Arena`;
}

// --- Evolution line-up --------------------------------------------------------------------------

export function lineupRounds(index: DexIndex, seed: number, count = 6): DexEntry[][] {
  const rng = mulberry32(seed);
  const starts = pool(index, 1).filter((e) => e.tier === 2 || e.tier === 3);
  const lines: DexEntry[][] = [];
  const used = new Set<number>();
  let guard = 0;
  while (lines.length < count && guard++ < 400) {
    const start = starts[Math.floor(rng() * starts.length)];
    if (used.has(start.id)) continue;
    const line = linearLine(index, start.id, rng, 3 + Math.min(2, Math.floor(lines.length / 2)));
    if (line.length >= 3 && new Set(line.map((l) => l.tier)).size === line.length) {
      line.forEach((l) => used.add(l.id));
      lines.push(line);
    }
  }
  return lines;
}

// --- Attribute rush -----------------------------------------------------------------------------

export function rushQueue(index: DexIndex, seed: number, count = 80): DexEntry[] {
  const rng = mulberry32(seed);
  const p = pool(index, 2).filter((e) => e.attribute === 'Vaccine' || e.attribute === 'Data' || e.attribute === 'Virus');
  return Array.from({ length: count }, () => p[Math.floor(rng() * p.length)]);
}

// --- Year clash ---------------------------------------------------------------------------------

export function clashPairs(index: DexIndex, seed: number, count = 60): [DexEntry, DexEntry][] {
  const rng = mulberry32(seed);
  const p = pool(index, 3).filter((e) => e.year > 0);
  const pairs: [DexEntry, DexEntry][] = [];
  let guard = 0;
  while (pairs.length < count && guard++ < 2000) {
    const a = p[Math.floor(rng() * p.length)];
    const b = p[Math.floor(rng() * p.length)];
    if (a.year !== b.year && a.id !== b.id) pairs.push([a, b]);
  }
  return pairs;
}

// --- Memory digivolve ---------------------------------------------------------------------------

export interface MemoryCard {
  uid: number;
  pair: number;
  entry: DexEntry;
}

export function memoryDeck(index: DexIndex, seed: number, pairs = 6): MemoryCard[] {
  const rng = mulberry32(seed);
  const bases = shuffle(
    pool(index, 1).filter((e) => e.tier >= 1 && e.tier <= 4 && e.next.some((n) => index.byId.get(n.id)?.tier === e.tier + 1)),
    rng,
  );
  const cards: MemoryCard[] = [];
  const used = new Set<number>();
  let uid = 0;
  for (const base of bases) {
    if (cards.length >= pairs * 2) break;
    const evo = base.next.map((n) => index.byId.get(n.id)).find((n) => n && n.tier === base.tier + 1 && !used.has(n.id));
    if (!evo || used.has(base.id)) continue;
    used.add(base.id);
    used.add(evo.id);
    const pair = cards.length / 2;
    cards.push({ uid: uid++, pair, entry: base }, { uid: uid++, pair, entry: evo });
  }
  return shuffle(cards, rng);
}

// --- Evo detective --------------------------------------------------------------------------------

export interface DetectiveRound extends ChoiceRound {
  /** The evolved Digimon shown as the clue. */
  subject: DexEntry;
}

export function detectiveRounds(index: DexIndex, seed: number, count = 10): DetectiveRound[] {
  const rng = mulberry32(seed);
  const targets = shuffle(
    pool(index, 1).filter((e) => e.tier >= 3 && e.prior.some((p) => index.byId.get(p)?.tier === e.tier - 1)),
    rng,
  ).slice(0, count);
  return targets.map((target) => {
    const priors = target.prior.map((p) => index.byId.get(p)).filter((p): p is DexEntry => !!p && p.tier === target.tier - 1);
    const answer = priors[Math.floor(rng() * priors.length)];
    const sameTier = pool(index, 2).filter((e) => e.tier === answer.tier && !target.prior.includes(e.id));
    return { target: answer, choices: shuffle([answer, ...sample(sameTier, 3, rng)], rng), subject: target };
  });
}

// --- Rewards --------------------------------------------------------------------------------------

/** Bits for a finished minigame, from its score (games normalise score to roughly 0..1000). */
export function minigameBits(score: number): number {
  return Math.max(5, Math.min(120, Math.round(score / 9)));
}
