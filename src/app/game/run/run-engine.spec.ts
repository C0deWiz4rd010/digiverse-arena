import { describe, expect, it } from 'vitest';
import { testIndex } from '../test-fixtures';
import {
  ROWS,
  applyBattle,
  availableNodes,
  digivolveMember,
  encounterFor,
  enterNode,
  eventFor,
  generateRun,
  resolveEvent,
  runEvolutions,
  runRewards,
} from './run-engine';

const index = testIndex();
const squad = [{ key: 'a', dexId: 3, level: 5, xp: 0, ownedUid: 'a' }];

describe('gate run engine', () => {
  it('generates the same map for the same seed', () => {
    const a = generateRun(index, 42, 'standard', squad);
    const b = generateRun(index, 42, 'standard', squad);
    expect(a.nodes).toEqual(b.nodes);
    expect(a.fieldIds).toEqual(b.fieldIds);
  });

  it('builds connected acts ending in a boss', () => {
    const run = generateRun(index, 7, 'standard', squad);
    const acts = new Set(run.nodes.map((n) => n.act));
    for (const act of acts) {
      const nodes = run.nodes.filter((n) => n.act === act);
      const bosses = nodes.filter((n) => n.kind === 'boss');
      expect(bosses).toHaveLength(1);
      expect(bosses[0].row).toBe(ROWS - 1);
      // every non-first-row node is reachable from the previous row
      for (const node of nodes.filter((n) => n.row > 0)) {
        expect(nodes.some((p) => p.row === node.row - 1 && p.next.includes(node.id))).toBe(true);
      }
    }
  });

  it('daily runs have a single act', () => {
    expect(generateRun(index, 1, 'daily', squad).fieldIds).toHaveLength(1);
  });

  it('starts on row 0 and follows edges', () => {
    let run = generateRun(index, 3, 'standard', squad);
    const first = availableNodes(run);
    expect(first.every((n) => n.row === 0 && n.act === 1)).toBe(true);
    run = enterNode(run, first[0].id);
    expect(availableNodes(run).map((n) => n.id).sort()).toEqual([...first[0].next].sort());
  });

  it('produces encounters scaled from the starting squad', () => {
    const run = generateRun(index, 9, 'standard', squad);
    const node = run.nodes.find((n) => n.kind === 'boss' && n.act === 1)!;
    const enc = encounterFor(index, run, node);
    expect(enc.enemies[0].entry.tier).toBe(3);
    expect(enc.enemies[0].level).toBeGreaterThanOrEqual(squad[0].level);
  });

  it('applies battle outcomes: xp, data, defeat', () => {
    const run = generateRun(index, 5, 'standard', squad);
    const won = applyBattle(index, run, { won: true, hp: { a: 10 }, defeated: [6], kind: 'battle' });
    expect(won.run.data).toBeGreaterThan(run.data);
    expect(won.run.defeated).toEqual([6]);
    expect(won.run.squad[0].hp).toBeGreaterThanOrEqual(10);
    const lost = applyBattle(index, run, { won: false, hp: { a: 0 }, defeated: [], kind: 'battle' });
    expect(lost.run.status).toBe('lost');
  });

  it('offers run digivolution once the level threshold is reached', () => {
    const run = generateRun(index, 5, 'standard', [{ key: 'a', dexId: 3, level: 20, xp: 0, ownedUid: 'a' }]);
    const evo = runEvolutions(index, run);
    expect(evo[0].options.map((o) => o.name)).toEqual(['Greymon']);
    const next = digivolveMember(index, run, 'a', 4);
    expect(next.squad[0].dexId).toBe(4);
    expect(next.digivolved).toBe(1);
  });

  it('resolves events deterministically', () => {
    const run = enterNode(generateRun(index, 11, 'standard', squad), 'a1r0n0');
    const node = run.nodes[0];
    const event = eventFor(index, run, node);
    const choice = event.choices[0].id;
    expect(resolveEvent(index, run, event, choice)).toEqual(resolveEvent(index, run, event, choice));
  });

  it('computes run rewards', () => {
    const run = { ...generateRun(index, 2, 'standard', squad), status: 'won' as const, visited: ['a1r0n0', 'a1r6n0'], defeated: [6, 7] };
    const rewards = runRewards(run);
    expect(rewards.gateKeys).toBe(2);
    expect(rewards.fragments).toEqual([6, 7]);
    expect(rewards.bits).toBeGreaterThan(150);
  });
});
