export const PIPED_API_BASES = [
  'https://api.piped.private.coffee',
  'https://api.piped.projectsegfau.lt',
];

let preferredPipedBase = PIPED_API_BASES[0];

export function getPreferredPipedBase(): string {
  return preferredPipedBase;
}

export async function fetchPipedFromBase<T>(base: string, path: string, timeoutMs = 9000): Promise<T> {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`Piped request failed: ${res.status}`);
  return (await res.json()) as T;
}

export function racePipedJson<T>(path: string, timeoutMs = 9000): Promise<{ data: T; base: string }> {
  const ordered = [
    preferredPipedBase,
    ...PIPED_API_BASES.filter((b) => b !== preferredPipedBase),
  ];
  return new Promise<{ data: T; base: string }>((resolve, reject) => {
    let remaining = ordered.length;
    let finished = false;
    const controllers: AbortController[] = [];
    ordered.forEach((base, i) => {
      const controller = new AbortController();
      controllers.push(controller);
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      fetch(`${base}${path}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Piped request failed: ${res.status}`);
          return (await res.json()) as T;
        })
        .then((data) => {
          window.clearTimeout(timer);
          if (finished) return;
          finished = true;
          preferredPipedBase = base;
          controllers.forEach((c, j) => {
            if (j !== i) c.abort();
          });
          resolve({ data, base });
        })
        .catch(() => {
          window.clearTimeout(timer);
          if (finished) return;
          remaining -= 1;
          if (remaining === 0) {
            reject(new Error('All Piped instances are unavailable'));
          }
        });
    });
  });
}
