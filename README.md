# Hotel Rate Comparator (Temporal + React)

Search a city and dates; a Temporal workflow asks two mock suppliers in parallel, handles
failures/timeouts, and returns the cheapest rate.

```
React (Vite, :5173) --/api--> Express (:4000) --starts--> Temporal workflow
                                   |                          |
                         /supplierA, /supplierB  <--HTTP-- activities (Worker)
```

## Prerequisites
- Node.js 18+ (uses built-in `fetch`)
- [Temporal CLI](https://docs.temporal.io/cli) for a local dev server (`brew install temporal`)

## Setup and run
```bash
npm run install:all        # root + backend + frontend

# Terminal 1 - Temporal server (UI at http://localhost:8233)
npm run temporal

# Terminal 2 - API + mock suppliers
npm run backend

# Terminal 3 - Temporal worker
npm run worker

# Terminal 4 - frontend -> http://localhost:5173
npm run frontend
```
Shortcut for terminals 2-4: `npm run dev` (Temporal server still runs separately).

Env vars (optional): `TEMPORAL_ADDRESS` (localhost:7233), `TEMPORAL_NAMESPACE`, `TASK_QUEUE`, `PORT` (4000), `SUPPLIER_BASE_URL`.

## API
| Endpoint | Purpose |
|---|---|
| `POST /api/search-hotels` | Body: `{city, checkIn, checkOut, searchId, scenarioA?, scenarioB?}`. Starts the workflow, waits, returns result. 200 = ok / no hotels, 400 = invalid input, 502 = both suppliers failed. |
| `POST /api/search-hotels/:id/cancel` | Cancels a running search (the frontend's "Cancel search" button). |
| `GET /supplierA/hotels`, `/supplierB/hotels` | Mock suppliers: `?city&checkIn&checkOut&scenario=` |

Mock `scenario` values: `auto` (200ms-1.2s delay), `slow` (7s), `timeout` (never answers),
`empty`, `error` (HTTP 500), `flaky` (fails twice, then succeeds). The frontend exposes these under
"Demo: make a supplier misbehave".

## How the workflow behaves (`backend/src/workflows.ts`)
- Supplier A and B run in parallel (`Promise.all`).
- Each activity retries up to 3 times (300ms backoff x2), so "fails 2x then succeeds" works.
- Each supplier has a 5s budget. When it expires the activity is cancelled (`TRY_CANCEL`, the
  activity heartbeats and aborts its HTTP request) and the search continues with the other result.
- Selection (`selection.ts`): lowest price; ties go to Supplier A, then lowest hotelId.
- Both failed -> `status: "error"`; both empty (or one empty, one failed) -> `"No hotels found"`.
- Cancelling the workflow (button, or browser disconnect) cancels in-flight activities and ends it as Cancelled.

## Tests
```bash
npm test
```
The workflow tests use `@temporalio/testing` (time-skipping server). The first run downloads the test
server binary, so it needs internet access.

| File | Covers |
|---|---|
| `tests/selection.test.ts` | A cheaper, B cheaper, same rate -> A, A fails, both fail, one empty, both empty |
| `tests/workflow.test.ts` | Same scenarios end-to-end, plus >5s supplier cancelled, A fails 2x then succeeds, retries exhausted, user cancel |
| `tests/validate.test.ts` | Request validation |

## Assumptions and known limitations
- `POST /api/search-hotels` is synchronous (holds the request until the workflow ends, max ~15s). A production
  version would return a workflow id and poll or stream progress.
- Prices are deterministic fake totals per stay in USD; only the cheapest hotel overall is returned,
  plus the cheapest per supplier for comparison.
- The test suite sets a 400ms supplier budget so tests run fast; production uses 5s.
- No auth, rate limiting or persistence; the `flaky` counter lives in server memory.
- Frontend has no automated tests; backend scenario tests are the focus.
