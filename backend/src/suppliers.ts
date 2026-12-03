import { Router } from 'express';
import { Hotel, SupplierName } from './types';

/** Mock supplier APIs. Behaviour is chosen with ?scenario=auto|slow|timeout|empty|error|flaky */
export const suppliers = Router();

const NAMES = ['Grand Plaza', 'Riverside Inn', 'City Lights Suites', 'Harbor View Hotel', 'The Courtyard'];
const flakyCalls = new Map<string, number>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

function catalog(supplier: SupplierName, city: string, checkIn: string, checkOut: string): Hotel[] {
  const nights = Math.max(1, Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 864e5));
  const slug = city.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return NAMES.map((n, i) => ({
    hotelId: `${slug}-${i + 1}`,
    name: `${title(city)} ${n}`,
    price: (70 + (hash(`${supplier}:${slug}:${i}`) % 90)) * nights,
  }));
}

for (const supplier of ['A', 'B'] as const) {
  suppliers.get(`/supplier${supplier}/hotels`, async (req, res) => {
    const { city, checkIn, checkOut, scenario = 'auto' } = req.query as Record<string, string>;
    if (!city || !checkIn || !checkOut) {
      return res.status(400).json({ error: 'city, checkIn and checkOut are required' });
    }
    let gone = false;
    res.on('close', () => (gone = !res.writableFinished));

    switch (scenario) {
      case 'timeout': // never answers (until the caller gives up)
        await wait(60_000);
        return;
      case 'slow':
        await wait(7000);
        break;
      case 'empty':
        await wait(200);
        return res.json({ hotels: [] });
      case 'error':
        await wait(200);
        return res.status(500).json({ error: 'Simulated supplier failure' });
      case 'flaky': {
        const key = `${supplier}|${city}|${checkIn}|${checkOut}`;
        const n = (flakyCalls.get(key) ?? 0) + 1;
        if (n <= 2) {
          flakyCalls.set(key, n);
          await wait(150);
          return res.status(503).json({ error: `Simulated failure #${n}` });
        }
        flakyCalls.delete(key);
        await wait(200);
        break;
      }
      default:
        await wait(200 + Math.random() * 1000);
    }
    if (!gone) res.json({ hotels: catalog(supplier, city, checkIn, checkOut) });
  });
}
