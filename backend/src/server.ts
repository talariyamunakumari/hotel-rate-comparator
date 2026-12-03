import { CancelledFailure } from '@temporalio/common';
import { Client, Connection, WorkflowFailedError } from '@temporalio/client';
import cors from 'cors';
import express from 'express';
import { PORT, TASK_QUEUE, TEMPORAL_ADDRESS, TEMPORAL_NAMESPACE } from './config';
import { suppliers } from './suppliers';
import { validateSearch } from './validate';
import type { SearchResult } from './types';

const wfId = (searchId: string) => `hotel-search-${searchId}`;

async function main() {
  const connection = await Connection.connect({ address: TEMPORAL_ADDRESS });
  const client = new Client({ connection, namespace: TEMPORAL_NAMESPACE });

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(suppliers); // /supplierA/hotels, /supplierB/hotels

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // Starts the workflow and waits for the best rate.
  app.post('/api/search-hotels', async (req, res) => {
    const v = validateSearch(req.body);
    if (!v.ok) return res.status(400).json({ status: 'error', message: v.error, issues: [] });

    const handle = await client.workflow
      .start('searchHotels', { taskQueue: TASK_QUEUE, workflowId: wfId(v.searchId), args: [v.value] })
      .catch((e) => {
        console.error(e);
        return null;
      });
    if (!handle) {
      return res.status(503).json({ status: 'error', message: 'Could not reach the search service.', issues: [] });
    }

    // If the browser disconnects before we answer, stop the workflow.
    res.on('close', () => {
      if (!res.writableFinished) handle.cancel().catch(() => undefined);
    });

    try {
      const result = (await handle.result()) as SearchResult;
      res.status(result.status === 'error' ? 502 : 200).json(result);
    } catch (e) {
      if (e instanceof WorkflowFailedError && e.cause instanceof CancelledFailure) {
        return res.json({ status: 'cancelled' });
      }
      console.error(e);
      res.status(500).json({ status: 'error', message: 'The search failed unexpectedly.', issues: [] });
    }
  });

  // Cancels a running search.
  app.post('/api/search-hotels/:id/cancel', async (req, res) => {
    try {
      await client.workflow.getHandle(wfId(req.params.id)).cancel();
      res.status(202).json({ status: 'cancelling' });
    } catch {
      res.status(404).json({ status: 'error', message: 'Search not found or already finished.' });
    }
  });

  app.listen(PORT, () => console.log(`API + mock suppliers on http://localhost:${PORT}`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
