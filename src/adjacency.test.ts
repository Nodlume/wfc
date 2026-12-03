import { describe, it, expect } from 'vitest';
import {
  AdjacencyTable,
  adjacencyFromRules,
  adjacencyFromSockets,
  exactMatch,
  flipMatch,
  learnAdjacency,
} from './adjacency.js';
import type { AdjacencyRule } from './adjacency.js';
import { DIR4, grid2d } from './topology.js';

const { UP, RIGHT, DOWN, LEFT } = DIR4;

describe('AdjacencyTable', () => {
  it('rejects a non-positive pattern count', () => {
    expect(() => new AdjacencyTable(0, 4, DIR4.opposite)).toThrow(/patternCount must be positive/);
  });

  it('mirrors allow() into the opposite direction by default', () => {
    const t = new AdjacencyTable(3, 4, DIR4.opposite).allow(0, RIGHT, 1);
    expect(t.isAllowed(RIGHT, 0, 1)).toBe(true);
    expect(t.isAllowed(LEFT, 1, 0)).toBe(true);
    expect(t.isAllowed(RIGHT, 1, 0)).toBe(false);
    expect(t.isSymmetric()).toBe(true);
  });

  it('supports one-way rules, which make the table asymmetric', () => {
    const t = new AdjacencyTable(2, 4, DIR4.opposite).allow(0, UP, 1, false);
    expect(t.isAllowed(DOWN, 1, 0)).toBe(false);
    expect(t.isSymmetric()).toBe(false);
  });

  it('returns sorted allowed lists and refreshes the cache after mutation', () => {
    const t = new AdjacencyTable(4, 4, DIR4.opposite).allow(0, RIGHT, 3).allow(0, RIGHT, 1);
    expect(t.allowed(RIGHT, 0)).toEqual([1, 3]);
    t.allow(0, RIGHT, 2);
    expect(t.allowed(RIGHT, 0)).toEqual([1, 2, 3]);
    t.disallow(0, RIGHT, 1);
    expect(t.allowed(RIGHT, 0)).toEqual([2, 3]);
    // The mirrored side is also invalidated.
    expect(t.allowed(LEFT, 1)).toEqual([]);
    expect(t.allowed(LEFT, 2)).toEqual([0]);
  });

  it('throws RangeError for out-of-range directions and patterns', () => {
    const t = new AdjacencyTable(2, 4, DIR4.opposite);
    expect(() => t.allow(0, 4, 1)).toThrow(RangeError);
    expect(() => t.allow(-1, RIGHT, 1)).toThrow(RangeError);
    expect(() => t.disallow(0, RIGHT, 2)).toThrow(/pattern index out of range/);
  });

  it('allowAll() permits every pair in every direction', () => {
    const t = new AdjacencyTable(3, 4, DIR4.opposite).allowAll();
    for (let d = 0; d < 4; d++) expect(t.allowed(d, 1)).toEqual([0, 1, 2]);
    expect(t.toRules()).toHaveLength(3 * 3 * 4);
  });

  it('toRules() round-trips through adjacencyFromRules', () => {
    const t = new AdjacencyTable(3, 4, DIR4.opposite).allow(0, RIGHT, 1).allow(2, DOWN, 0);
    const copy = adjacencyFromRules({
      patternCount: 3,
      directionCount: 4,
      opposite: DIR4.opposite,
      rules: t.toRules(),
      symmetric: false,
    });
    expect(copy.toRules()).toEqual(t.toRules());
  });
});

describe('adjacencyFromRules', () => {
  const rules: AdjacencyRule[] = [[0, RIGHT, 1]];

  it('mirrors rules by default and leaves unlisted pairs disallowed', () => {
    const t = adjacencyFromRules({ patternCount: 2, directionCount: 4, opposite: DIR4.opposite, rules });
    expect(t.toRules()).toEqual([
      [0, RIGHT, 1],
      [1, LEFT, 0],
    ]);
  });

  it('does not mirror when symmetric is false', () => {
    const t = adjacencyFromRules({
      patternCount: 2,
      directionCount: 4,
      opposite: DIR4.opposite,
      rules,
      symmetric: false,
    });
    expect(t.toRules()).toEqual([[0, RIGHT, 1]]);
  });

  it('accepts any iterable of rules', () => {
    const t = adjacencyFromRules({
      patternCount: 2,
      directionCount: 4,
      opposite: DIR4.opposite,
      rules: new Set<AdjacencyRule>(rules),
    });
    expect(t.isAllowed(RIGHT, 0, 1)).toBe(true);
  });
});

describe('socket matchers', () => {
  it('exactMatch compares labels for equality', () => {
    expect(exactMatch('a', 'a')).toBe(true);
    expect(exactMatch('a', 'af')).toBe(false);
  });

  it('flipMatch pairs X with Xf and symmetric "s" labels with themselves', () => {
    expect(flipMatch('0s', '0s')).toBe(true);
    expect(flipMatch('0s', '1s')).toBe(false);
    expect(flipMatch('1', '1f')).toBe(true);
    expect(flipMatch('1f', '1')).toBe(true);
    expect(flipMatch('1', '1')).toBe(false);
    expect(flipMatch('1f', '1f')).toBe(false);
    expect(flipMatch('1', '2f')).toBe(false);
    expect(flipMatch('0s', '0')).toBe(false);
  });
});

describe('adjacencyFromSockets', () => {
  // sockets[pattern] = [up, right, down, left]
  it('allows b beside a when a\'s edge matches b\'s facing edge', () => {
    const t = adjacencyFromSockets({
      sockets: [
        ['g', 'g', 'g', 'g'], // grass
        ['g', 'w', 'g', 'g'], // coast: water on the right
        ['g', 'g', 'g', 'w'], // coast: water on the left
      ],
      directionCount: 4,
      opposite: DIR4.opposite,
    });
    // Right of grass must present a grass left edge.
    expect(t.allowed(RIGHT, 0)).toEqual([0, 1]);
    // Right of the water-right coast needs a water left edge.
    expect(t.allowed(RIGHT, 1)).toEqual([2]);
    expect(t.isSymmetric()).toBe(true);
  });

  it('uses a custom matcher such as flipMatch', () => {
    const t = adjacencyFromSockets({
      sockets: [
        ['0s', '1', '0s', '1f'],
        ['0s', '1f', '0s', '1'],
      ],
      directionCount: 4,
      opposite: DIR4.opposite,
      match: flipMatch,
    });
    // Pattern 0's right socket "1" needs a left socket "1f": only pattern 0 has one.
    expect(t.allowed(RIGHT, 0)).toEqual([0]);
    // Pattern 1's right socket "1f" needs a left socket "1": only pattern 1 has one.
    expect(t.allowed(RIGHT, 1)).toEqual([1]);
    // Symmetric "0s" sockets fit each other.
    expect(t.allowed(UP, 0)).toEqual([0, 1]);
  });

  it('throws when a pattern has the wrong number of sockets', () => {
    expect(() =>
      adjacencyFromSockets({
        sockets: [['a', 'a', 'a', 'a'], ['a', 'a']],
        directionCount: 4,
        opposite: DIR4.opposite,
      }),
    ).toThrow(/pattern 1 has 2 sockets, expected 4/);
  });
});

describe('learnAdjacency', () => {
  it('derives patterns, weights, indices and observed pairs from a sample', () => {
    // 3x1 strip: A B A (non-periodic)
    const result = learnAdjacency({ sample: ['A', 'B', 'A'], topology: grid2d(3, 1) });
    expect(result.patterns).toEqual(['A', 'B']);
    expect(result.weights).toEqual([2, 1]);
    expect([...result.indices]).toEqual([0, 1, 0]);
    const { adjacency } = result;
    expect(adjacency.allowed(RIGHT, 0)).toEqual([1]);
    expect(adjacency.allowed(LEFT, 0)).toEqual([1]);
    expect(adjacency.allowed(RIGHT, 1)).toEqual([0]);
    // Nothing was observed vertically in a one-row sample.
    expect(adjacency.allowed(UP, 0)).toEqual([]);
    expect(adjacency.isAllowed(RIGHT, 0, 0)).toBe(false);
  });

  it('wraps neighbors on a periodic topology', () => {
    const { adjacency } = learnAdjacency({
      sample: [1, 2],
      topology: grid2d(2, 1, { periodic: true }),
    });
    expect(adjacency.allowed(UP, 0)).toEqual([0]);
    expect(adjacency.allowed(RIGHT, 0)).toEqual([1]);
  });

  it('groups values by a custom key and keeps the first-seen value', () => {
    const sample = [{ id: 'x', n: 1 }, { id: 'y', n: 2 }, { id: 'x', n: 3 }];
    const result = learnAdjacency({ sample, topology: grid2d(3, 1), key: (v) => v.id });
    expect(result.patterns).toEqual([{ id: 'x', n: 1 }, { id: 'y', n: 2 }]);
    expect(result.weights).toEqual([2, 1]);
  });

  it('throws when the sample size does not match the topology', () => {
    expect(() => learnAdjacency({ sample: [1, 2, 3], topology: grid2d(2, 2) })).toThrow(
      /sample has 3 values, topology has 4 cells/,
    );
  });
});
