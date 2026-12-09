const VISITOR_COUNTED_KEY = 'ytxtube_counted_visit_v1';
const ABACUS_NAMESPACE = 'ytxtube-koustubh1245-web';
const ABACUS_KEY = 'total-visits';
const MILES_KEY = 'ytxtube-koustubh1245-total-visits';

let inflightVisitRequest: Promise<number | null> | null = null;
let lastKnownVisits: number | null = null;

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
      signal: AbortSignal.timeout(6000),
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

export async function recordOrFetchTotalVisits(): Promise<number | null> {
  if (inflightVisitRequest) return inflightVisitRequest;

  const shouldIncrement = !hasBeenCountedLocally();

  inflightVisitRequest = (async () => {
    const primaryUrl = shouldIncrement
      ? `https://abacus.jasoncameron.dev/hit/${ABACUS_NAMESPACE}/${ABACUS_KEY}`
      : `https://abacus.jasoncameron.dev/get/${ABACUS_NAMESPACE}/${ABACUS_KEY}`;

    const primaryVal = await callCounterEndpoint(primaryUrl);
    if (primaryVal !== null) {
      if (shouldIncrement) markCountedLocally();
      lastKnownVisits = primaryVal;
      return primaryVal;
    }

    const fallbackUrl = shouldIncrement
      ? `https://countapi.mileshilliard.com/api/v1/hit/${MILES_KEY}`
      : `https://countapi.mileshilliard.com/api/v1/get/${MILES_KEY}`;

    const fallbackVal = await callCounterEndpoint(fallbackUrl);
    if (fallbackVal !== null) {
      if (shouldIncrement) markCountedLocally();
      lastKnownVisits = fallbackVal;
      return fallbackVal;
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
  const primary = await callCounterEndpoint(
    `https://abacus.jasoncameron.dev/get/${ABACUS_NAMESPACE}/${ABACUS_KEY}`
  );
  if (primary !== null) {
    lastKnownVisits = primary;
    return primary;
  }

  const fallback = await callCounterEndpoint(
    `https://countapi.mileshilliard.com/api/v1/get/${MILES_KEY}`
  );
  if (fallback !== null) {
    lastKnownVisits = fallback;
    return fallback;
  }

  return lastKnownVisits;
}
