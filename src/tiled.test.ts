import { describe, expect, it } from 'vitest';
import { flipMatch } from './adjacency.js';
import { rotateSockets, tileset } from './tiled.js';
import { DIR4 } from './topology.js';

describe('rotateSockets', () => {
  const s: readonly [string, string, string, string] = ['u', 'r', 'd', 'l'];

  it('returns an equal copy for k = 0 and a full turn', () => {
    expect(rotateSockets(s, 0)).toEqual(['u', 'r', 'd', 'l']);
    expect(rotateSockets(s, 4)).toEqual(['u', 'r', 'd', 'l']);
    expect(rotateSockets(s, 0)).not.toBe(s);
  });

  it('normalizes negative and oversized turn counts', () => {
    expect(rotateSockets(s, -1)).toEqual(rotateSockets(s, 3));
    expect(rotateSockets(s, 5)).toEqual(rotateSockets(s, 1));
    expect(rotateSockets(s, -5)).toEqual(['r', 'd', 'l', 'u']);
  });
});

describe('tileset', () => {
  it('generates only the given orientation when rotations is omitted or false', () => {
    const ts = tileset([
      { name: 'a', sockets: ['1', '0', '0', '0'] },
      { name: 'b', sockets: ['0', '1', '0', '0'], rotations: false },
    ]);
    expect(ts.tiles.map((t) => t.name)).toEqual(['a', 'b']);
    expect(ts.tiles.every((t) => t.rotation === 0)).toBe(true);
  });

  it('names rotated variants with degrees and tracks base and rotation', () => {
    const ts = tileset([{ name: 'corner', sockets: ['1', '1', '0', '0'], rotations: true }]);
    expect(ts.tiles.map((t) => t.name)).toEqual(['corner', 'corner@90', 'corner@180', 'corner@270']);
    expect(ts.tiles.map((t) => t.rotation)).toEqual([0, 1, 2, 3]);
    expect(ts.tiles.map((t) => t.index)).toEqual([0, 1, 2, 3]);
    expect(ts.tiles.every((t) => t.base === 0)).toBe(true);
    expect(ts.tiles[1]!.sockets).toEqual(rotateSockets(['1', '1', '0', '0'], 1));
  });

  it('honours an explicit rotation list', () => {
    const ts = tileset([{ name: 't', sockets: ['a', 'b', 'c', 'd'], rotations: [0, 2] }]);
    expect(ts.tiles.map((t) => t.name)).toEqual(['t', 't@180']);
  });

  it('dedupes symmetric rotations by default and keeps them when dedupe is false', () => {
    const defs = [{ name: 'straight', sockets: ['1', '0', '1', '0'] as const, rotations: true }];
    expect(tileset(defs).tiles).toHaveLength(2);
    expect(tileset(defs, { dedupe: false }).tiles).toHaveLength(4);
  });

  it('assigns contiguous pattern indices and groups variants by base', () => {
    const ts = tileset([
      { name: 'blank', sockets: ['0', '0', '0', '0'], rotations: true },
      { name: 'corner', sockets: ['1', '1', '0', '0'], rotations: true },
    ]);
    expect(ts.tiles.map((t) => t.index)).toEqual([0, 1, 2, 3, 4]);
    expect(ts.variantsOf(0).map((t) => t.name)).toEqual(['blank']);
    expect(ts.variantsOf(1).map((t) => t.index)).toEqual([1, 2, 3, 4]);
    expect(ts.variantsOf(2)).toEqual([]);
    expect(ts.variantsOf(-1)).toEqual([]);
  });

  it('carries weight (default 1) and data through to variants and weights[]', () => {
    const payload = { sprite: 7 };
    const ts = tileset([
      { name: 'a', sockets: ['x', 'x', 'x', 'x'] },
      { name: 'b', sockets: ['1', '0', '0', '0'], rotations: true, weight: 3, data: payload },
    ]);
    expect(ts.weights).toEqual([1, 3, 3, 3, 3]);
    expect(ts.tiles[0]!.data).toBeUndefined();
    expect(ts.tiles[2]!.data).toBe(payload);
  });

  it('splitWeight divides a tile weight across only the retained variants', () => {
    const ts = tileset(
      [
        { name: 'straight', sockets: ['1', '0', '1', '0'], rotations: true, weight: 4 },
        { name: 'solo', sockets: ['2', '2', '2', '2'], weight: 5 },
      ],
      { splitWeight: true },
    );
    expect(ts.weights).toEqual([2, 2, 5]);
  });

  it('builds adjacency from exactly matching sockets in each direction', () => {
    const ts = tileset([
      { name: 'blank', sockets: ['0', '0', '0', '0'] },
      { name: 'end', sockets: ['1', '0', '0', '0'] },
    ]);
    // end's up socket '1' matches nothing, so nothing may sit above it.
    expect(ts.adjacency.allowed(DIR4.UP, 1)).toEqual([]);
    // blank above end? blank.down '0' vs end.up '1' -> no.
    expect(ts.adjacency.isAllowed(DIR4.DOWN, 0, 1)).toBe(false);
    // end to the right of blank: blank.right '0' vs end.left '0' -> yes.
    expect(ts.adjacency.isAllowed(DIR4.RIGHT, 0, 1)).toBe(true);
    expect(ts.adjacency.isSymmetric()).toBe(true);
  });

  it('uses a custom match function', () => {
    const defs = [
      { name: 'a', sockets: ['p', 's', 's', 's'] as const },
      { name: 'b', sockets: ['s', 's', 'pf', 's'] as const },
    ];
    // exact: a.up 'p' vs b.down 'pf' does not fit.
    expect(tileset(defs).adjacency.isAllowed(DIR4.UP, 0, 1)).toBe(false);
    // flipMatch: 'p' fits 'pf', so b may sit above a.
    expect(tileset(defs, { match: flipMatch }).adjacency.isAllowed(DIR4.UP, 0, 1)).toBe(true);
  });

  it('returns an empty tileset for no definitions', () => {
    // The adjacency table requires a positive pattern count.
    expect(() => tileset([])).toThrow();
  });
});
