import { WorkflowFailedError, WorkflowHandle } from '@temporalio/client';
import { CancelledFailure } from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { DefaultLogger, Runtime, Worker } from '@temporalio/worker';
import { randomUUID } from 'crypto';
import { Hotel, SearchInput, SearchResult, SupplierName } from '../src/types';

type Impl = (supplier: SupplierName, input: SearchInput) => Promise<Hotel[]>;

const base: SearchInput = { city: 'Paris', checkIn: '2030-01-10', checkOut: '2030-01-12', supplierTimeoutMs: 400 };
const hotel = (price: number, id = 'h1'): Hotel[] => [{ hotelId: id, name: `Hotel ${id}`, price }];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let env: TestWorkflowEnvironment;

beforeAll(async () => {
  Runtime.install({ logger: new DefaultLogger('WARN') });
  env = await TestWorkflowEnvironment.createTimeSkipping();
});
afterAll(async () => {
  await env?.teardown();
});

/** Runs the real workflow against a worker whose supplier activity is mocked. */
async function execute(
  impl: Impl,
  input: SearchInput = base,
  afterStart?: (h: WorkflowHandle) => Promise<void>,
): Promise<SearchResult> {
  const taskQueue = `test-${randomUUID()}`;
  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue,
    workflowsPath: require.resolve('../src/workflows'),
    activities: { fetchSupplier: impl },
  });
  return worker.runUntil(async () => {
    const handle = await env.client.workflow.start('searchHotels', {
      taskQueue,
      workflowId: `wf-${randomUUID()}`,
      args: [input],
    });
    if (afterStart) await afterStart(handle);
    return (await handle.result()) as SearchResult;
  });
}

const prices = (a: number, b: number): Impl => async (s) => hotel(s === 'A' ? a : b);

describe('basic scenarios', () => {
  it('Supplier A cheaper -> A', async () => {
    const r = await execute(prices(100, 150));
    expect(r.best).toMatchObject({ supplier: 'A', price: 100 });
  });
  it('Supplier B cheaper -> B', async () => {
    const r = await execute(prices(150, 100));
    expect(r.best).toMatchObject({ supplier: 'B', price: 100 });
  });
  it('same rate -> A', async () => {
    const r = await execute(prices(100, 100));
    expect(r.best?.supplier).toBe('A');
  });
  it('A fails, B succeeds -> B', async () => {
    const r = await execute(async (s) => {
      if (s === 'A') throw new Error('supplier down');
      return hotel(120);
    });
    expect(r.status).toBe('ok');
    expect(r.best?.supplier).toBe('B');
    expect(r.issues[0]).toMatch(/Supplier A/);
  });
  it('both fail -> error', async () => {
    const r = await execute(async () => {
      throw new Error('supplier down');
    });
    expect(r.status).toBe('error');
    expect(r.issues).toHaveLength(2);
  });
  it('one empty -> uses the available result', async () => {
    const r = await execute(async (s) => (s === 'A' ? [] : hotel(99)));
    expect(r.best?.supplier).toBe('B');
  });
  it('both empty -> "No hotels found"', async () => {
    const r = await execute(async () => []);
    expect(r).toMatchObject({ status: 'no_hotels', message: 'No hotels found' });
  });
});

describe('advanced scenarios', () => {
  it('supplier slower than the time budget is cancelled; the other result is used', async () => {
    const started = Date.now();
    const r = await execute(async (s) => {
      if (s === 'A') {
        await sleep(2500); // far beyond the 400ms budget
        return hotel(50);
      }
      return hotel(200);
    });
    expect(r.best?.supplier).toBe('B');
    expect(r.issues[0]).toMatch(/Supplier A: timed out/);
    expect(Date.now() - started).toBeLessThan(2400); // did not wait for the slow supplier
  });

  it('A fails twice, then succeeds -> still succeeds within the retry policy', async () => {
    let calls = 0;
    const r = await execute(async (s) => {
      if (s === 'A' && ++calls <= 2) throw new Error(`transient #${calls}`);
      return hotel(s === 'A' ? 80 : 100);
    }, { ...base, supplierTimeoutMs: 5000 });
    expect(calls).toBe(3);
    expect(r.best).toMatchObject({ supplier: 'A', price: 80 });
    expect(r.issues).toEqual([]);
  });

  it('A fails on every attempt -> gives up after 3 attempts and uses B', async () => {
    let calls = 0;
    const r = await execute(async (s) => {
      if (s === 'A') {
        calls++;
        throw new Error('always failing');
      }
      return hotel(100);
    }, { ...base, supplierTimeoutMs: 5000 });
    expect(calls).toBe(3);
    expect(r.best?.supplier).toBe('B');
  });

  it('user cancels mid-way -> workflow stops gracefully as cancelled', async () => {
    const run = execute(
      async () => {
        await sleep(1500);
        return hotel(100);
      },
      { ...base, supplierTimeoutMs: 10000 },
      async (handle) => {
        await sleep(300);
        await handle.cancel();
      },
    );
    await expect(run).rejects.toBeInstanceOf(WorkflowFailedError);
    await run.catch((e) => expect(e.cause).toBeInstanceOf(CancelledFailure));
  });
});
