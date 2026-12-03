import { describe, it, expect } from 'vitest';
import { DIR4, DIR6, grid2d, grid3d, graphTopology } from './topology.js';

describe('DIR4 / DIR6', () => {
  it('opposite is an involution pairing up/down and left/right', () => {
    expect(DIR4.opposite(DIR4.UP)).toBe(DIR4.DOWN);
    expect(DIR4.opposite(DIR4.LEFT)).toBe(DIR4.RIGHT);
    for (let d = 0; d < DIR4.count; d++) expect(DIR4.opposite(DIR4.opposite(d))).toBe(d);
  });

  it('DIR6 opposite pairs above/below and is an involution', () => {
    expect(DIR6.opposite(DIR6.ABOVE)).toBe(DIR6.BELOW);
    expect(DIR6.opposite(DIR6.BELOW)).toBe(DIR6.ABOVE);
    expect(DIR6.opposite(DIR6.UP)).toBe(DIR6.DOWN);
    for (let d = 0; d < DIR6.count; d++) {
      expect(DIR6.opposite(DIR6.opposite(d))).toBe(d);
      expect(DIR6.opposite(d)).not.toBe(d);
    }
  });
});

describe('grid2d', () => {
  it('reports size and converts index/coords row-major', () => {
    const g = grid2d(4, 3);
    expect(g.size).toBe(12);
    expect(g.directionCount).toBe(4);
    expect(g.periodic).toBe(false);
    expect(g.index(2, 1)).toBe(6);
    expect(g.coords(6)).toEqual([2, 1]);
    for (let c = 0; c < g.size; c++) expect(g.index(...g.coords(c))).toBe(c);
  });

  it('returns neighbors in the interior and -1 beyond the edges', () => {
    const g = grid2d(3, 3);
    const center = g.index(1, 1);
    expect(g.neighbor(center, DIR4.UP)).toBe(g.index(1, 0));
    expect(g.neighbor(center, DIR4.RIGHT)).toBe(g.index(2, 1));
    expect(g.neighbor(center, DIR4.DOWN)).toBe(g.index(1, 2));
    expect(g.neighbor(center, DIR4.LEFT)).toBe(g.index(0, 1));
    expect(g.neighbor(0, DIR4.UP)).toBe(-1);
    expect(g.neighbor(0, DIR4.LEFT)).toBe(-1);
    expect(g.neighbor(g.index(2, 2), DIR4.RIGHT)).toBe(-1);
    expect(g.neighbor(g.index(2, 2), DIR4.DOWN)).toBe(-1);
  });

  it('wraps around edges when periodic', () => {
    const g = grid2d(3, 2, { periodic: true });
    expect(g.periodic).toBe(true);
    expect(g.neighbor(g.index(0, 0), DIR4.LEFT)).toBe(g.index(2, 0));
    expect(g.neighbor(g.index(0, 0), DIR4.UP)).toBe(g.index(0, 1));
    expect(g.neighbor(g.index(2, 1), DIR4.RIGHT)).toBe(g.index(0, 1));
    expect(g.neighbor(g.index(2, 1), DIR4.DOWN)).toBe(g.index(2, 0));
  });

  it('neighbor relation is symmetric under opposite', () => {
    for (const periodic of [false, true]) {
      const g = grid2d(4, 3, { periodic });
      for (let c = 0; c < g.size; c++) {
        for (let d = 0; d < g.directionCount; d++) {
          const n = g.neighbor(c, d);
          if (n >= 0) expect(g.neighbor(n, g.opposite(d))).toBe(c);
        }
      }
    }
  });

  it('rejects non-positive dimensions', () => {
    expect(() => grid2d(0, 3)).toThrow(/positive/);
    expect(() => grid2d(3, -1)).toThrow(/positive/);
  });
});

describe('grid3d', () => {
  it('converts index/coords with z-major layers', () => {
    const g = grid3d(3, 2, 4);
    expect(g.size).toBe(24);
    expect(g.directionCount).toBe(6);
    expect(g.index(1, 1, 2)).toBe(2 * 6 + 1 * 3 + 1);
    for (let c = 0; c < g.size; c++) expect(g.index(...g.coords(c))).toBe(c);
  });

  it('moves along z with above/below and stops at boundaries', () => {
    const g = grid3d(2, 2, 2);
    expect(g.neighbor(g.index(1, 0, 0), DIR6.ABOVE)).toBe(g.index(1, 0, 1));
    expect(g.neighbor(g.index(1, 0, 1), DIR6.BELOW)).toBe(g.index(1, 0, 0));
    expect(g.neighbor(g.index(0, 0, 1), DIR6.ABOVE)).toBe(-1);
    expect(g.neighbor(g.index(0, 0, 0), DIR6.BELOW)).toBe(-1);
    expect(g.neighbor(g.index(0, 0, 0), DIR6.LEFT)).toBe(-1);
  });

  it('wraps in all three axes when periodic and stays symmetric', () => {
    const g = grid3d(3, 2, 2, { periodic: true });
    expect(g.neighbor(g.index(0, 0, 1), DIR6.ABOVE)).toBe(g.index(0, 0, 0));
    expect(g.neighbor(g.index(0, 0, 0), DIR6.LEFT)).toBe(g.index(2, 0, 0));
    for (let c = 0; c < g.size; c++) {
      for (let d = 0; d < 6; d++) {
        expect(g.neighbor(g.neighbor(c, d), g.opposite(d))).toBe(c);
      }
    }
  });

  it('rejects non-positive dimensions', () => {
    expect(() => grid3d(2, 2, 0)).toThrow(/positive/);
  });
});

describe('graphTopology', () => {
  // A 3-cell path using two directions: 0 = forward, 1 = backward.
  const opposite = (d: number) => 1 - d;

  it('exposes neighbors from the edge table, -1 for missing entries', () => {
    const topo = graphTopology({
      size: 3,
      directionCount: 2,
      opposite,
      edges: [[1], [2, 0], [-1, 1]],
    });
    expect(topo.size).toBe(3);
    expect(topo.directionCount).toBe(2);
    expect(topo.neighbor(0, 0)).toBe(1);
    expect(topo.neighbor(1, 0)).toBe(2);
    expect(topo.neighbor(0, 1)).toBe(-1);
    expect(topo.neighbor(2, 0)).toBe(-1);
    expect(topo.neighbor(2, 1)).toBe(1);
    expect(topo.opposite(0)).toBe(1);
  });

  it('throws when an edge lacks its reverse edge', () => {
    expect(() =>
      graphTopology({ size: 2, directionCount: 2, opposite, edges: [[1, -1], [-1, -1]] }),
    ).toThrow(/no matching reverse edge/);
  });

  it('throws when the reverse edge points to a different cell', () => {
    expect(() =>
      graphTopology({ size: 3, directionCount: 2, opposite, edges: [[1, -1], [-1, 2], [-1, -1]] }),
    ).toThrow(/edge 0 -\[0\]-> 1/);
  });
});
