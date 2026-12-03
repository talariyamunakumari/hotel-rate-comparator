import { validateSearch } from '../src/validate';

const good = { city: ' Paris ', checkIn: '2030-01-10', checkOut: '2030-01-12', searchId: 'abcd1234-ef' };

describe('validateSearch', () => {
  it('accepts valid input and trims the city', () => {
    const v = validateSearch(good);
    expect(v.ok && v.value.city).toBe('Paris');
  });
  it('rejects a missing city', () => expect(validateSearch({ ...good, city: ' ' }).ok).toBe(false));
  it('rejects bad dates', () => expect(validateSearch({ ...good, checkIn: 'tomorrow' }).ok).toBe(false));
  it('rejects check-out on/before check-in', () => {
    expect(validateSearch({ ...good, checkOut: '2030-01-10' }).ok).toBe(false);
    expect(validateSearch({ ...good, checkOut: '2030-01-01' }).ok).toBe(false);
  });
  it('rejects stays over 30 nights', () => expect(validateSearch({ ...good, checkOut: '2030-03-01' }).ok).toBe(false));
  it('rejects a bad searchId', () => expect(validateSearch({ ...good, searchId: '../x' }).ok).toBe(false));
  it('ignores unknown scenarios', () => {
    const v = validateSearch({ ...good, scenarioA: 'nope', scenarioB: 'slow' });
    expect(v.ok && [v.value.scenarioA, v.value.scenarioB]).toEqual([undefined, 'slow']);
  });
});
