import { pickBest } from '../src/selection';
import { SupplierOutcome } from '../src/types';

const ok = (supplier: 'A' | 'B', price: number, id = 'h1'): SupplierOutcome => ({
  supplier,
  status: 'ok',
  hotels: [{ hotelId: id, name: `Hotel ${id}`, price }],
});
const empty = (supplier: 'A' | 'B'): SupplierOutcome => ({ supplier, status: 'empty', hotels: [] });
const failed = (supplier: 'A' | 'B'): SupplierOutcome => ({ supplier, status: 'error', hotels: [], error: 'boom' });

describe('pickBest (basic scenarios)', () => {
  it('Supplier A cheaper -> A', () => {
    expect(pickBest([ok('A', 100), ok('B', 120)]).best?.supplier).toBe('A');
  });
  it('Supplier B cheaper -> B', () => {
    expect(pickBest([ok('A', 150), ok('B', 120)]).best?.supplier).toBe('B');
  });
  it('same rate -> deterministic pick of A (regardless of input order)', () => {
    expect(pickBest([ok('A', 100), ok('B', 100)]).best?.supplier).toBe('A');
    expect(pickBest([ok('B', 100), ok('A', 100)]).best?.supplier).toBe('A');
  });
  it('A fails, B succeeds -> B, with an issue noted', () => {
    const r = pickBest([failed('A'), ok('B', 90)]);
    expect(r.status).toBe('ok');
    expect(r.best?.supplier).toBe('B');
    expect(r.issues).toEqual(['Supplier A: boom']);
  });
  it('both fail -> error', () => {
    const r = pickBest([failed('A'), failed('B')]);
    expect(r.status).toBe('error');
    expect(r.issues).toHaveLength(2);
  });
  it('one empty -> uses the available result', () => {
    expect(pickBest([empty('A'), ok('B', 80)]).best?.supplier).toBe('B');
    expect(pickBest([ok('A', 80), empty('B')]).best?.supplier).toBe('A');
  });
  it('both empty -> "No hotels found"', () => {
    const r = pickBest([empty('A'), empty('B')]);
    expect(r.status).toBe('no_hotels');
    expect(r.message).toBe('No hotels found');
  });
  it('one empty + one failed -> "No hotels found" (not an error)', () => {
    expect(pickBest([empty('A'), failed('B')]).status).toBe('no_hotels');
  });
  it('picks the cheapest hotel across all hotels of both suppliers', () => {
    const a: SupplierOutcome = {
      supplier: 'A',
      status: 'ok',
      hotels: [
        { hotelId: 'a1', name: 'A1', price: 300 },
        { hotelId: 'a2', name: 'A2', price: 110 },
      ],
    };
    const r = pickBest([a, ok('B', 120, 'b1')]);
    expect(r.best?.hotelId).toBe('a2');
    expect(r.quotes?.map((q) => q.supplier)).toEqual(['A', 'B']);
  });
});
