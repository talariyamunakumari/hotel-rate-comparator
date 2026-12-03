export type SupplierName = 'A' | 'B';
export type Scenario = 'auto' | 'slow' | 'timeout' | 'empty' | 'error' | 'flaky';
export const SCENARIOS: Scenario[] = ['auto', 'slow', 'timeout', 'empty', 'error', 'flaky'];

export interface SearchInput {
  city: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  /** Demo only: ask a mock supplier to misbehave. */
  scenarioA?: Scenario;
  scenarioB?: Scenario;
  /** Per-supplier time budget (default 5000ms). Overridable so tests run fast. */
  supplierTimeoutMs?: number;
}

export interface Hotel {
  hotelId: string;
  name: string;
  price: number; // total for the stay, USD
}

export interface Quote extends Hotel {
  supplier: SupplierName;
}

export interface SupplierOutcome {
  supplier: SupplierName;
  status: 'ok' | 'empty' | 'error';
  hotels: Hotel[];
  error?: string;
}

export interface SearchResult {
  status: 'ok' | 'no_hotels' | 'error';
  message: string;
  best?: Quote;
  /** Cheapest offer from each supplier that answered. */
  quotes?: Quote[];
  /** Human-readable problems (timeouts, failures) that did not stop the search. */
  issues: string[];
}
