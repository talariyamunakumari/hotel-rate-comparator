import {
  ActivityCancellationType,
  CancellationScope,
  isCancellation,
  log,
  proxyActivities,
  sleep,
} from '@temporalio/workflow';
import type * as activities from './activities';
import { pickBest } from './selection';
import { Hotel, SearchInput, SearchResult, SupplierName, SupplierOutcome } from './types';

const DEFAULT_SUPPLIER_TIMEOUT_MS = 5000;

const { fetchSupplier } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  // Don't wait for a slow activity to acknowledge cancellation - just move on.
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  // Up to 3 attempts: "fails 2x, then succeeds" still succeeds.
  retry: { maximumAttempts: 3, initialInterval: '300ms', backoffCoefficient: 2 },
});

const reason = (e: unknown): string => {
  const err = e as { cause?: { message?: string }; message?: string };
  return err?.cause?.message ?? err?.message ?? 'unknown error';
};

/** Runs one supplier with a hard time budget; never throws except on workflow cancellation. */
async function runSupplier(supplier: SupplierName, input: SearchInput): Promise<SupplierOutcome> {
  const budget = input.supplierTimeoutMs ?? DEFAULT_SUPPLIER_TIMEOUT_MS;
  const work = new CancellationScope();
  const timer = new CancellationScope();
  const call = work.run(() => fetchSupplier(supplier, input));
  const timeout = timer.run(() => sleep(budget)).then(() => 'timeout' as const);
  try {
    const r: Hotel[] | 'timeout' = await Promise.race([call, timeout]);
    if (r === 'timeout') {
      work.cancel(); // cancel the slow activity and carry on without it
      call.catch(() => undefined);
      return { supplier, status: 'error', hotels: [], error: `timed out after ${budget / 1000}s` };
    }
    return { supplier, status: r.length ? 'ok' : 'empty', hotels: r };
  } catch (e) {
    if (isCancellation(e)) throw e; // user cancelled the whole search
    return { supplier, status: 'error', hotels: [], error: reason(e) };
  } finally {
    timer.cancel();
    timeout.catch(() => undefined);
  }
}

export async function searchHotels(input: SearchInput): Promise<SearchResult> {
  try {
    const outcomes = await Promise.all([runSupplier('A', input), runSupplier('B', input)]);
    return pickBest(outcomes);
  } catch (e) {
    if (isCancellation(e)) log.info('Search cancelled by user; stopping');
    throw e; // child activities/timers are already cancelled by Temporal
  }
}
