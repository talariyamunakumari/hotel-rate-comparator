export type Scenario = 'auto' | 'slow' | 'timeout' | 'empty' | 'error' | 'flaky';

export interface SearchForm {
  city: string;
  checkIn: string;
  checkOut: string;
  scenarioA: Scenario;
  scenarioB: Scenario;
}

export interface Quote {
  hotelId: string;
  name: string;
  price: number;
  supplier: 'A' | 'B';
}

export interface SearchResult {
  status: 'ok' | 'no_hotels' | 'error';
  message: string;
  best?: Quote;
  quotes?: Quote[];
  issues: string[];
}
