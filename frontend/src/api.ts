import type { SearchForm, SearchResult } from './types';

export type SearchResponse = SearchResult | { status: 'cancelled' };

export async function searchHotels(
  form: SearchForm,
  searchId: string,
  signal: AbortSignal,
): Promise<SearchResponse> {
  const res = await fetch('/api/search-hotels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...form, searchId }),
    signal,
  });
  const body = await res.json().catch(() => null);
  // 200 (ok / no hotels) and 502 (both suppliers failed) carry a SearchResult.
  if (body && typeof body.status === 'string') return body as SearchResponse;
  throw new Error(`Unexpected response (HTTP ${res.status}).`);
}

export function cancelSearch(searchId: string): Promise<unknown> {
  return fetch(`/api/search-hotels/${searchId}/cancel`, { method: 'POST' });
}
