import { ApplicationFailure, Context } from '@temporalio/activity';
import { SUPPLIER_BASE_URL } from './config';
import { Hotel, SearchInput, SupplierName } from './types';

/**
 * Calls one supplier over HTTP. Throwing a normal Error makes Temporal retry it
 * (see the retry policy in workflows.ts). It heartbeats so that a cancellation
 * (slow supplier / user cancel) reaches the activity and aborts the HTTP request.
 */
export async function fetchSupplier(supplier: SupplierName, input: SearchInput): Promise<Hotel[]> {
  const ctx = Context.current();
  const beat = setInterval(() => ctx.heartbeat(), 1000);
  try {
    const url = new URL(`${SUPPLIER_BASE_URL}/supplier${supplier}/hotels`);
    url.searchParams.set('city', input.city);
    url.searchParams.set('checkIn', input.checkIn);
    url.searchParams.set('checkOut', input.checkOut);
    url.searchParams.set('scenario', (supplier === 'A' ? input.scenarioA : input.scenarioB) ?? 'auto');

    const res = await fetch(url, { signal: ctx.cancellationSignal });
    if (res.status >= 500) throw new Error(`responded with HTTP ${res.status}`); // retryable
    if (!res.ok) throw ApplicationFailure.nonRetryable(`rejected the request (HTTP ${res.status})`);
    const body = (await res.json()) as { hotels?: Hotel[] };
    return body.hotels ?? [];
  } finally {
    clearInterval(beat);
  }
}
