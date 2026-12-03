import { FormEvent, useEffect, useRef, useState } from 'react';
import { cancelSearch, searchHotels } from './api';
import type { Quote, Scenario, SearchForm, SearchResult } from './types';

type View = 'form' | 'loading' | 'result';

const STEPS = ['Search', 'Compare', 'Result'];
const SCENARIOS: { value: Scenario; label: string }[] = [
  { value: 'auto', label: 'Normal' },
  { value: 'slow', label: 'Very slow (7s)' },
  { value: 'timeout', label: 'Never responds' },
  { value: 'empty', label: 'Empty response' },
  { value: 'error', label: 'Server error' },
  { value: 'flaky', label: 'Fails twice, then works' },
];

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const nightsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const newId = () =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const initialForm: SearchForm = {
  city: '',
  checkIn: iso(14),
  checkOut: iso(17),
  scenarioA: 'auto',
  scenarioB: 'auto',
};

export default function App() {
  const [view, setView] = useState<View>('form');
  const [form, setForm] = useState<SearchForm>(initialForm);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [formError, setFormError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef('');

  useEffect(() => {
    if (view !== 'loading') return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [view]);

  const set = <K extends keyof SearchForm>(key: K, value: SearchForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const setCheckIn = (v: string) =>
    setForm((f) => ({ ...f, checkIn: v, checkOut: f.checkOut <= v && v ? nextDay(v) : f.checkOut }));

  async function run() {
    const err = validate(form);
    if (err) return setFormError(err);
    setFormError('');
    const controller = new AbortController();
    abortRef.current = controller;
    idRef.current = newId();
    setView('loading');
    try {
      const data = await searchHotels(form, idRef.current, controller.signal);
      if (data.status === 'cancelled') return;
      setResult(data);
      setView('result');
    } catch (e) {
      if (controller.signal.aborted) return;
      setResult({
        status: 'error',
        message: 'We could not reach the search service. Check that the backend is running, then try again.',
        issues: [],
      });
      setView('result');
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void run();
  }

  function cancel() {
    abortRef.current?.abort();
    void cancelSearch(idRef.current).catch(() => undefined);
    setView('form');
  }

  const stepIndex = view === 'form' ? 0 : view === 'loading' ? 1 : 2;
  const nights = nightsBetween(form.checkIn, form.checkOut);

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden>H</span>
          <div>
            <h1>Hotel rate comparator</h1>
            <p>We check two suppliers and show you the cheapest rate.</p>
          </div>
        </div>
        <nav aria-label="Progress">
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s} className={i === stepIndex ? 'current' : i < stepIndex ? 'done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
                {i === 0 && view !== 'loading' && view !== 'form' ? (
                  <button className="link" onClick={() => setView('form')}>{s}</button>
                ) : (
                  <span>{s}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      </header>

      <main className="card">
        {view === 'form' && (
          <form onSubmit={submit} noValidate>
            <h2>Where are you going?</h2>
            <label>
              City
              <input value={form.city} onChange={(e) => set('city', e.target.value)} placeholder="e.g. Paris" autoFocus />
            </label>
            <div className="row">
              <label>
                Check-in
                <input type="date" value={form.checkIn} min={iso(0)} onChange={(e) => setCheckIn(e.target.value)} />
              </label>
              <label>
                Check-out
                <input type="date" value={form.checkOut} min={form.checkIn ? nextDay(form.checkIn) : iso(1)} onChange={(e) => set('checkOut', e.target.value)} />
              </label>
            </div>
            {nights > 0 && <p className="hint">{nights} night{nights > 1 ? 's' : ''}</p>}

            <details className="demo">
              <summary>Demo: make a supplier misbehave</summary>
              <p className="hint">Try these to see how the workflow retries, times out and recovers.</p>
              <div className="row">
                <label>
                  Supplier A
                  <select value={form.scenarioA} onChange={(e) => set('scenarioA', e.target.value as Scenario)}>
                    {SCENARIOS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </label>
                <label>
                  Supplier B
                  <select value={form.scenarioB} onChange={(e) => set('scenarioB', e.target.value as Scenario)}>
                    {SCENARIOS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </label>
              </div>
            </details>

            {formError && <p className="alert" role="alert">{formError}</p>}
            <button className="primary" type="submit">Find best rate</button>
          </form>
        )}

        {view === 'loading' && (
          <div className="loading" role="status" aria-live="polite">
            <h2>Comparing rates for {form.city.trim()}</h2>
            <p className="hint">{form.checkIn} to {form.checkOut}</p>
            <ul className="suppliers">
              {['A', 'B'].map((s) => (
                <li key={s}><span className="spinner" aria-hidden /> Asking Supplier {s}…</li>
              ))}
            </ul>
            <p className="hint">{elapsed}s elapsed. A supplier that takes more than 5 seconds is skipped.</p>
            <button className="secondary" onClick={cancel}>Cancel search</button>
          </div>
        )}

        {view === 'result' && result && <Result result={result} nights={nights} onEdit={() => setView('form')} onRetry={run} onNew={() => { setForm({ ...initialForm }); setResult(null); setView('form'); }} />}
      </main>

      <footer className="foot">Prices are totals for the whole stay in USD. Supplier data is simulated.</footer>
    </div>
  );
}

function Result({ result, nights, onEdit, onRetry, onNew }: {
  result: SearchResult; nights: number; onEdit: () => void; onRetry: () => void; onNew: () => void;
}) {
  if (result.status === 'error') {
    return (
      <div>
        <h2>Search failed</h2>
        <p className="alert" role="alert">{result.message}</p>
        {result.issues.length > 0 && <ul className="issues">{result.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        <div className="actions">
          <button className="primary" onClick={onRetry}>Try again</button>
          <button className="secondary" onClick={onEdit}>Edit search</button>
        </div>
      </div>
    );
  }
  if (result.status === 'no_hotels' || !result.best) {
    return (
      <div>
        <h2>No hotels found</h2>
        <p>Neither supplier has rooms for these dates. Try different dates or another city.</p>
        {result.issues.length > 0 && <ul className="issues">{result.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        <div className="actions">
          <button className="primary" onClick={onEdit}>Change search</button>
        </div>
      </div>
    );
  }
  const best = result.best;
  return (
    <div>
      <h2>Best rate</h2>
      <section className="best" aria-label="Best rate">
        <div>
          <p className="name">{best.name}</p>
          <p className="hint">via Supplier {best.supplier}</p>
        </div>
        <div className="price">
          <strong>{money(best.price)}</strong>
          {nights > 0 && <span>{money(Math.round(best.price / nights))} per night</span>}
        </div>
      </section>

      {result.quotes && result.quotes.length > 1 && (
        <>
          <h3>Compared offers</h3>
          <ul className="quotes">
            {result.quotes.map((q: Quote) => (
              <li key={q.supplier} className={q.supplier === best.supplier ? 'win' : ''}>
                <span>Supplier {q.supplier}: {q.name}</span>
                <strong>{money(q.price)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}

      {result.issues.length > 0 && (
        <div className="note">
          <p>We used the supplier that answered. The other one had a problem:</p>
          <ul className="issues">{result.issues.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      )}

      <div className="actions">
        <button className="primary" onClick={onEdit}>Edit search</button>
        <button className="secondary" onClick={onNew}>New search</button>
      </div>
    </div>
  );
}

function nextDay(d: string) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

function validate(f: SearchForm): string {
  if (!f.city.trim()) return 'Enter a city.';
  if (!f.checkIn || !f.checkOut) return 'Choose check-in and check-out dates.';
  if (nightsBetween(f.checkIn, f.checkOut) < 1) return 'Check-out must be after check-in.';
  if (nightsBetween(f.checkIn, f.checkOut) > 30) return 'Stays are limited to 30 nights.';
  return '';
}
