import { describe, expect, it } from 'vitest';
import { overlappingModel, sampleFromText } from './overlapping.js';

describe('sampleFromText', () => {
  it('strips common indentation and ignores blank lines', () => {
    const s = sampleFromText(`
      ab

      cd
    `);
    expect(s.width).toBe(2);
    expect(s.height).toBe(2);
    expect(Array.from(s.data)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('pads short rows with spaces and handles CRLF', () => {
    const s = sampleFromText('abc\r\nd\r\n');
    expect(s.width).toBe(3);
    expect(s.height).toBe(2);
    expect(Array.from(s.data)).toEqual(['a', 'b', 'c', 'd', ' ', ' ']);
  });

  it('keeps relative indentation beyond the common prefix', () => {
    const s = sampleFromText('  a\n    b');
    expect(s.width).toBe(3);
    expect(Array.from(s.data)).toEqual(['a', ' ', ' ', ' ', ' ', 'b']);
  });

  it('throws on empty or whitespace-only input', () => {
    expect(() => sampleFromText('')).toThrow('empty sample');
    expect(() => sampleFromText('  \n\n   ')).toThrow('empty sample');
  });
});

describe('overlappingModel', () => {
  const checker = sampleFromText(`
    ab
    ba
  `);

  it('validates its inputs', () => {
    expect(() => overlappingModel({ sample: checker, n: 0, width: 2, height: 2 })).toThrow('n must be >= 1');
    expect(() =>
      overlappingModel({ sample: { width: 2, height: 2, data: [1, 2, 3] }, n: 2, width: 2, height: 2 }),
    ).toThrow('does not match');
    expect(() => overlappingModel({ sample: checker, n: 3, periodicInput: false, width: 2, height: 2 })).toThrow(
      'smaller than pattern size',
    );
  });

  it('defaults n to 3 and extracts colors in first-seen order', () => {
    const model = overlappingModel({ sample: sampleFromText('ba\nab'), width: 3, height: 3 });
    expect(model.n).toBe(3);
    expect(model.colors).toEqual(['b', 'a']);
    expect(model.patterns.every((p) => p.length === 9)).toBe(true);
  });

  it('counts window occurrences as weights', () => {
    const flat = sampleFromText('aa\naa');
    const model = overlappingModel({ sample: flat, n: 2, width: 3, height: 3, symmetry: 1 });
    expect(model.patterns).toEqual([[0, 0, 0, 0]]);
    expect(model.weights).toEqual([4]);

    const sym = overlappingModel({ sample: flat, n: 2, width: 3, height: 3 });
    expect(sym.weights).toEqual([32]);
  });

  it('only reads in-bounds windows when the input is not periodic', () => {
    const sample = sampleFromText('abc\nbca\ncab');
    const wrapped = overlappingModel({ sample, n: 2, width: 3, height: 3, symmetry: 1 });
    const flat = overlappingModel({ sample, n: 2, width: 3, height: 3, symmetry: 1, periodicInput: false });
    expect(wrapped.weights.reduce((a, b) => a + b, 0)).toBe(9);
    expect(flat.weights.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('adds more patterns when symmetry variants are enabled', () => {
    const sample = sampleFromText('abc\naab\nbbc');
    const one = overlappingModel({ sample, n: 2, width: 3, height: 3, symmetry: 1 });
    const eight = overlappingModel({ sample, n: 2, width: 3, height: 3, symmetry: 8 });
    expect(eight.patterns.length).toBeGreaterThan(one.patterns.length);
  });

  it('shares a color index between values with the same key and keeps the first value', () => {
    const sample = {
      width: 2,
      height: 2,
      data: [{ id: 1 }, { id: 2 }, { id: 2 }, { id: 1 }],
    };
    const model = overlappingModel({ sample, n: 2, width: 4, height: 4, symmetry: 1, key: (v) => v.id });
    expect(model.colors).toHaveLength(2);
    expect(model.colors[0]).toBe(sample.data[0]);
    expect(model.colors[1]).toBe(sample.data[1]);
  });

  it('decodes solver results and maps uncollapsed cells to undefined', () => {
    const model = overlappingModel({ sample: checker, n: 2, width: 2, height: 1, symmetry: 1 });
    const p0 = model.patternsWithColor(0)[0];
    const p1 = model.patternsWithColor(1)[0];
    expect(model.decode([p0, p1, -1])).toEqual(['a', 'b', undefined]);
  });

  it('patternsWithColor returns patterns whose top-left pixel has that color', () => {
    const model = overlappingModel({ sample: sampleFromText('aab\naab\nbbb'), n: 2, width: 4, height: 4 });
    for (let c = 0; c < model.colors.length; c++) {
      const ids = model.patternsWithColor(c);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(model.patterns[id][0]).toBe(c);
    }
    const all = model.colors.flatMap((_, c) => model.patternsWithColor(c));
    expect(all.sort((a, b) => a - b)).toEqual(model.patterns.map((_, i) => i));
    expect(model.patternsWithColor(99)).toEqual([]);
  });

  it('builds solvers that reproduce a checkerboard and are deterministic per seed', () => {
    const model = overlappingModel({ sample: checker, n: 2, width: 6, height: 4, periodicOutput: true, symmetry: 1 });
    const a = model.createSolver({ seed: 7 });
    expect(a.run()).toBe('done');
    const out = model.decode(a.result());
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 6; x++) expect(out[x + y * 6]).not.toBe(out[(x + 1) % 6 + y * 6]);

    const b = model.createSolver({ seed: 7 });
    b.run();
    expect(Array.from(b.result())).toEqual(Array.from(a.result()));
  });

  it('colorDistribution reflects constraints applied to the solver', () => {
    const model = overlappingModel({ sample: checker, n: 2, width: 4, height: 4, symmetry: 1 });
    const wfc = model.createSolver({ seed: 1 });
    const before = model.colorDistribution(wfc, 0);
    expect(before[0] + before[1]).toBeCloseTo(1);
    expect(before).toHaveLength(2);

    wfc.set(0, model.patternsWithColor(1)[0]);
    const after = model.colorDistribution(wfc, 0);
    expect(after[1]).toBeCloseTo(1);
    expect(after[0]).toBe(0);
  });
});
