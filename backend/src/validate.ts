import { SCENARIOS, Scenario, SearchInput } from './types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{8,64}$/;

export type Validated =
  | { ok: true; value: SearchInput; searchId: string }
  | { ok: false; error: string };

const scenario = (v: unknown): Scenario | undefined =>
  typeof v === 'string' && (SCENARIOS as string[]).includes(v) ? (v as Scenario) : undefined;

export function validateSearch(body: any): Validated {
  const city = typeof body?.city === 'string' ? body.city.trim() : '';
  const { checkIn, checkOut, searchId } = body ?? {};
  if (!city) return { ok: false, error: 'Enter a city.' };
  if (city.length > 80) return { ok: false, error: 'City name is too long.' };
  if (!DATE.test(checkIn ?? '') || !DATE.test(checkOut ?? '') || isNaN(Date.parse(checkIn)) || isNaN(Date.parse(checkOut)))
    return { ok: false, error: 'Choose valid check-in and check-out dates.' };
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 864e5;
  if (nights < 1) return { ok: false, error: 'Check-out must be after check-in.' };
  if (nights > 30) return { ok: false, error: 'Stays are limited to 30 nights.' };
  if (typeof searchId !== 'string' || !ID.test(searchId)) return { ok: false, error: 'Missing or invalid searchId.' };
  return {
    ok: true,
    searchId,
    value: { city, checkIn, checkOut, scenarioA: scenario(body.scenarioA), scenarioB: scenario(body.scenarioB) },
  };
}
