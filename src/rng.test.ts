import { describe, it, expect } from 'vitest';
import { createRng, hashSeed, weightedPick } from './rng.js';

describe('hashSeed', () => {
  it('coerces numbers to unsigned 32-bit values', () => {
    expect(hashSeed(42)).toBe(42);
    expect(hashSeed(-1)).toBe(0xffffffff);
    expect(hashSeed(2 ** 32 + 5)).toBe(5);
  });

  it('hashes strings with FNV-1a', () => {
    expect(hashSeed('')).toBe(0x811c9dc5);
    expect(hashSeed('a')).toBe(0xe40c292c);
    expect(hashSeed('abc')).not.toBe(hashSeed('abd'));
  });
});

describe('createRng', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = createRng(123);
    const b = createRng(123);
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('treats a string seed and its hash as equivalent', () => {
    const a = createRng('level-1');
    const b = createRng(hashSeed('level-1'));
    expect(a.next()).toBe(b.next());
  });

  it('produces different sequences for different seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('keeps next() within [0, 1)', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('returns integers in [0, n) from int()', () => {
    const rng = createRng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const v = rng.int(5);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(5);
      seen.add(v);
    }
    expect(seen.size).toBe(5);
    expect(rng.int(1)).toBe(0);
  });

  it('reseeding restarts the sequence', () => {
    const rng = createRng(5);
    const first = [rng.next(), rng.next(), rng.next()];
    rng.seed(5);
    expect([rng.next(), rng.next(), rng.next()]).toEqual(first);
    rng.seed('other');
    expect(rng.next()).toBe(createRng('other').next());
  });

  it('state() reflects the seed, does not advance, and changes after next()', () => {
    const rng = createRng(10);
    expect(rng.state()).toBe(10);
    expect(rng.state()).toBe(10);
    rng.next();
    expect(rng.state()).not.toBe(10);
    expect(rng.state()).toBe((10 + 0x6d2b79f5) >>> 0);
  });

  it('keeps independent state between generators', () => {
    const a = createRng(1);
    const b = createRng(1);
    a.next();
    a.next();
    expect(b.next()).toBe(createRng(1).next());
  });

  it('defaults to a time-based seed when none is given', () => {
    const rng = createRng();
    const v = rng.next();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});

describe('weightedPick', () => {
  const all = () => true;

  it('selects the index whose cumulative weight range contains r', () => {
    const weights = [1, 2, 1];
    expect(weightedPick(weights, all, 0)).toBe(0);
    expect(weightedPick(weights, all, 0.3)).toBe(1);
    expect(weightedPick(weights, all, 0.7)).toBe(1);
    expect(weightedPick(weights, all, 0.8)).toBe(2);
    expect(weightedPick(weights, all, 0.999)).toBe(2);
  });

  it('ignores masked-out indices', () => {
    const weights = [10, 1, 1];
    const mask = (i: number) => i !== 0;
    expect(weightedPick(weights, mask, 0)).toBe(1);
    expect(weightedPick(weights, mask, 0.99)).toBe(2);
  });

  it('never picks zero-weight entries when others are available', () => {
    const weights = [0, 5, 0];
    for (const r of [0.1, 0.3, 0.9999]) {
      expect(weightedPick(weights, all, r)).toBe(1);
    }
  });

  it('works with typed arrays', () => {
    expect(weightedPick(new Float64Array([1, 1]), all, 0.75)).toBe(1);
  });

  it('returns -1 when nothing is allowed or the list is empty', () => {
    expect(weightedPick([1, 2], () => false, 0.5)).toBe(-1);
    expect(weightedPick([], all, 0.5)).toBe(-1);
  });

  it('approximates the weight distribution with a seeded rng', () => {
    const rng = createRng(2024);
    const counts = [0, 0];
    for (let i = 0; i < 4000; i++) counts[weightedPick([1, 3], all, rng.next())]++;
    const ratio = counts[1] / 4000;
    expect(ratio).toBeGreaterThan(0.72);
    expect(ratio).toBeLessThan(0.78);
  });
});
