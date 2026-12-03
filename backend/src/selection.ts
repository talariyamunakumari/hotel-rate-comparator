import { Quote, SearchResult, SupplierOutcome } from './types';

/**
 * Pure, deterministic selection logic (no Temporal imports, so it is safe inside the
 * workflow sandbox and trivial to unit test).
 * Order: lowest price, then Supplier A before B, then hotelId.
 */
export function pickBest(outcomes: SupplierOutcome[]): SearchResult {
  const issues = outcomes
    .filter((o) => o.status === 'error')
    .map((o) => `Supplier ${o.supplier}: ${o.error ?? 'failed'}`);

  if (outcomes.length > 0 && outcomes.every((o) => o.status === 'error')) {
    return { status: 'error', message: 'Both suppliers failed. Please try again.', issues };
  }

  const quotes: Quote[] = outcomes
    .flatMap((o) => o.hotels.map((h) => ({ ...h, supplier: o.supplier })))
    .sort(
      (a, b) =>
        a.price - b.price ||
        a.supplier.localeCompare(b.supplier) ||
        a.hotelId.localeCompare(b.hotelId),
    );

  if (quotes.length === 0) {
    return { status: 'no_hotels', message: 'No hotels found', issues };
  }

  const bySupplier = (['A', 'B'] as const)
    .map((s) => quotes.find((q) => q.supplier === s))
    .filter((q): q is Quote => !!q)
    .sort((a, b) => a.price - b.price || a.supplier.localeCompare(b.supplier));

  return { status: 'ok', message: 'Best rate found', best: quotes[0], quotes: bySupplier, issues };
}
