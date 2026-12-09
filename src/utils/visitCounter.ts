const VISITOR_COUNTED_KEY = 'ytxtube_counted_visit_v2';
const VISITS_CACHE_KEY = 'ytxtube_total_visits_cache_v2';
const ABACUS_NAMESPACE = 'ytxtube-web-af4fd091d7ccaf8d9ac0';
const ABACUS_KEY = 'total-visits';

let inflightVisitRequest: Promise<number | null> | null = null;
let lastKnownVisits: number | null = readCachedVisits();

function readCachedVisits(): number | null {
  try {
    const raw = window.localStorage.getItem(VISITS_CACHE_KEY);
    if (raw === null) return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

function cacheVisits(n: number): void {
  lastKnownVisits = n;
  try {
    window.localStorage.setItem(VISITS_CACHE_KEY, String(n));
  } catch {
    return;
  }
}

function hasBeenCountedLocally(): boolean {
  try {
    return window.localStorage.getItem(VISITOR_COUNTED_KEY) === '1';
  } catch {
    return false;
  }
}

function markCountedLocally(): void {
  try {
    window.localStorage.setItem(VISITOR_COUNTED_KEY, '1');
  } catch {
    return;
  }
}

async function callCounterEndpoint(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { value?: unknown; count?: unknown };
    const raw = typeof data.value === 'number' ? data.value : typeof data.count === 'number' ? data.count : null;
    if (raw !== null && Number.isFinite(raw) && raw >= 0) {
      return Math.floor(raw);
    }
  } catch {
    return null;
  }
  return null;
}

async function callWithRetry(url: string): Promise<number | null> {
  const first = await callCounterEndpoint(url);
  if (first !== null) return first;
  return callCounterEndpoint(url);
}

export async function recordOrFetchTotalVisits(): Promise<number | null> {
  if (inflightVisitRequest) return inflightVisitRequest;

  const shouldIncrement = !hasBeenCountedLocally();

  inflightVisitRequest = (async () => {
    const url = shouldIncrement
      ? `https://abacus.jasoncameron.dev/hit/${ABACUS_NAMESPACE}/${ABACUS_KEY}`
      : `https://abacus.jasoncameron.dev/get/${ABACUS_NAMESPACE}/${ABACUS_KEY}`;

    const val = await callWithRetry(url);
    if (val !== null) {
      if (shouldIncrement) markCountedLocally();
      cacheVisits(val);
      return val;
    }

    return lastKnownVisits;
  })();

  try {
    return await inflightVisitRequest;
  } finally {
    inflightVisitRequest = null;
  }
}

export async function fetchLiveTotalVisits(): Promise<number | null> {
  const val = await callWithRetry(
    `https://abacus.jasoncameron.dev/get/${ABACUS_NAMESPACE}/${ABACUS_KEY}`
  );
  if (val !== null) {
    cacheVisits(val);
    return val;
  }

  return lastKnownVisits;
}
