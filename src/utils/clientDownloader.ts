import { racePipedJson } from './pipedInstances';

const SAVETUBE_KEY_HEX = 'C5D58EF67A7584E4A29F6C35BBC4EB12';

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

async function decryptSaveTubePayload(base64Payload: string): Promise<Record<string, unknown>> {
  const clean = base64Payload.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const iv = bytes.slice(0, 16);
  const cipherText = bytes.slice(16);

  const keyBytes = hexToBytes(SAVETUBE_KEY_HEX);
  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'AES-CBC' },
    false,
    ['decrypt']
  );
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: iv.buffer as ArrayBuffer },
    cryptoKey,
    cipherText.buffer as ArrayBuffer
  );
  const text = new TextDecoder().decode(decrypted);
  return JSON.parse(text) as Record<string, unknown>;
}

function isNonIpLockedDirectUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('https://')) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.endsWith('googlevideo.com')) return false;
    return true;
  } catch {
    return false;
  }
}

export interface ClientDownloadResult {
  downloadUrl: string;
  container: string;
  qualityLabel: string;
  source: string;
  title?: string;
}

interface CachedInfo {
  cdn: string;
  mediaKey: string;
  title?: string;
  expiresAt: number;
}

const resolvedCache = new Map<string, { result: ClientDownloadResult; expiresAt: number }>();
const infoKeyCache = new Map<string, CachedInfo>();
const inflightStreams = new Map<string, Promise<ClientDownloadResult | null>>();

let cachedCdnHost: { host: string; expiresAt: number } | null = null;
let cdnFetchPromise: Promise<string | null> | null = null;

async function getFastSaveTubeCdn(forceFresh = false): Promise<string | null> {
  if (!forceFresh && cachedCdnHost && cachedCdnHost.expiresAt > Date.now()) {
    return cachedCdnHost.host;
  }
  if (!forceFresh && cdnFetchPromise) return cdnFetchPromise;

  const task = (async () => {
    try {
      const res = await fetch('https://media.savetube.vip/api/random-cdn', {
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { cdn?: string };
      const cdn = json.cdn;
      if (cdn && /^[a-z0-9.-]+\.savetube\.(vip|su|me)$/i.test(cdn)) {
        cachedCdnHost = { host: cdn, expiresAt: Date.now() + 15 * 60 * 1000 };
        return cdn;
      }
    } catch {

    }
    return null;
  })();

  if (!forceFresh) {
    cdnFetchPromise = task;
    task.finally(() => {
      cdnFetchPromise = null;
    });
  }
  return task;
}

export function warmMediaCdn(): void {
  void getFastSaveTubeCdn(false);
}

const inflightInfo = new Map<string, Promise<CachedInfo | null>>();

async function fetchSaveTubeMediaInfo(
  videoId: string,
  forceFreshCdn = false
): Promise<CachedInfo | null> {
  if (!forceFreshCdn) {
    const existing = infoKeyCache.get(videoId);
    if (existing && existing.expiresAt > Date.now()) {
      return existing;
    }
    const pending = inflightInfo.get(videoId);
    if (pending) return pending;
  }

  const task = (async (): Promise<CachedInfo | null> => {
    const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const cdn = await getFastSaveTubeCdn(forceFreshCdn || attempt > 0);
      if (!cdn) continue;
      try {
        const infoRes = await fetch(`https://${cdn}/v2/info`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: ytUrl }),
          signal: AbortSignal.timeout(8500),
        });
        if (!infoRes.ok) continue;
        const infoJson = (await infoRes.json()) as { status?: boolean; data?: unknown };
        if (!infoJson.status || !infoJson.data) continue;

        const parsed =
          typeof infoJson.data === 'string'
            ? await decryptSaveTubePayload(infoJson.data)
            : (infoJson.data as Record<string, unknown>);

        const mediaKey = typeof parsed.key === 'string' ? parsed.key : '';
        if (!mediaKey) continue;

        const entry: CachedInfo = {
          cdn,
          mediaKey,
          title: typeof parsed.title === 'string' ? parsed.title : undefined,
          expiresAt: Date.now() + 20 * 60 * 1000,
        };
        infoKeyCache.set(videoId, entry);
        return entry;
      } catch {

      }
    }
    return null;
  })();

  if (!forceFreshCdn) {
    inflightInfo.set(videoId, task);
    task.finally(() => {
      inflightInfo.delete(videoId);
    });
  }
  return task;
}

async function requestSaveTubeQuality(
  info: CachedInfo,
  isAudio: boolean,
  quality: string,
  timeoutMs = 14000
): Promise<ClientDownloadResult | null> {
  try {
    const dlRes = await fetch(`https://${info.cdn}/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        downloadType: isAudio ? 'audio' : 'video',
        quality,
        key: info.mediaKey,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!dlRes.ok) return null;
    const dlJson = (await dlRes.json()) as {
      status?: boolean;
      data?: { downloadUrl?: string };
    };
    const url = dlJson.data?.downloadUrl;
    if (dlJson.status && isNonIpLockedDirectUrl(url)) {
      return {
        downloadUrl: url,
        container: isAudio ? 'MP3' : 'MP4',
        qualityLabel: isAudio ? 'Audio HQ' : `${quality}p`,
        source: 'Direct HD CDN',
        title: info.title,
      };
    }
  } catch {

  }
  return null;
}

async function tryPipedProxyStream(
  videoId: string,
  isAudio: boolean
): Promise<ClientDownloadResult | null> {
  try {
    const data = await racePipedJson<{
      title?: string;
      videoStreams?: Array<{ url?: string; quality?: string; videoOnly?: boolean; mimeType?: string }>;
      audioStreams?: Array<{ url?: string; quality?: string; mimeType?: string }>;
    }>(`/streams/${encodeURIComponent(videoId)}`, 5500).then((r) => r.data);

    if (isAudio) {
      const audio = (data.audioStreams || []).find(
        (s) => s.url && s.url.includes('proxy.piped') && isNonIpLockedDirectUrl(s.url)
      );
      if (audio?.url) {
        return {
          downloadUrl: audio.url,
          container: audio.mimeType?.includes('mp4') ? 'M4A' : 'WEBM',
          qualityLabel: audio.quality || 'Audio HQ',
          source: 'Piped Proxy',
          title: data.title,
        };
      }
    } else {
      const prog = (data.videoStreams || []).find(
        (s) => !s.videoOnly && s.url && s.url.includes('proxy.piped') && isNonIpLockedDirectUrl(s.url)
      );
      if (prog?.url) {
        return {
          downloadUrl: prog.url,
          container: 'MP4',
          qualityLabel: prog.quality || '360p',
          source: 'Piped Proxy',
          title: data.title,
        };
      }
    }
  } catch {

  }
  return null;
}

function getCachedAnyVideoStream(videoId: string): ClientDownloadResult | null {
  for (const q of ['720', '480', '360', '1080']) {
    const c = resolvedCache.get(`${videoId}:${q}`);
    if (c && c.expiresAt > Date.now()) return c.result;
  }
  return null;
}

function firstResolved<T>(promises: Array<Promise<T | null>>): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    let remaining = promises.length;
    let done = false;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    promises.forEach((p) => {
      p.then((v) => {
        if (done) return;
        if (v) {
          done = true;
          resolve(v);
          return;
        }
        remaining -= 1;
        if (remaining === 0) resolve(null);
      }).catch(() => {
        if (done) return;
        remaining -= 1;
        if (remaining === 0) resolve(null);
      });
    });
  });
}

export async function resolveInstantAdFreeStream(
  videoId: string,
  options: {
    preferredHeight?: number;
    durationSec?: number;
    onHdUpgrade?: (hd: ClientDownloadResult) => void;
  } = {}
): Promise<ClientDownloadResult | null> {
  const cachedHd = resolvedCache.get(`${videoId}:720`);
  if (cachedHd && cachedHd.expiresAt > Date.now()) {
    return cachedHd.result;
  }
  const cachedAny = getCachedAnyVideoStream(videoId);
  if (cachedAny) {

    if (cachedAny.qualityLabel === '360p' && options.onHdUpgrade) {
      void resolveAdFreeDirectStream(videoId, { isAudio: false, height: 720 }).then((hd) => {
        if (hd && hd.downloadUrl !== cachedAny.downloadUrl) {
          options.onHdUpgrade?.(hd);
        }
      });
    }
    return cachedAny;
  }

  const isLongVideo = (options.durationSec || 0) > 600;
  const targetHd = String(Math.min(1080, Math.max(480, options.preferredHeight || 720)));
  const hdHolder: { promise: Promise<ClientDownloadResult | null> } = {
    promise: Promise.resolve(null),
  };

  const pipedPromise = tryPipedProxyStream(videoId, false).then((res) => {
    if (res) {
      resolvedCache.set(`${videoId}:360`, { result: res, expiresAt: Date.now() + 25 * 60 * 1000 });
    }
    return res;
  });

  const savetubePromise = (async (): Promise<ClientDownloadResult | null> => {
    const info = await fetchSaveTubeMediaInfo(videoId, false);
    if (!info) return null;

    const fastPromise = requestSaveTubeQuality(info, false, '360', 10000).then((res) => {
      if (res) {
        resolvedCache.set(`${videoId}:360`, { result: res, expiresAt: Date.now() + 25 * 60 * 1000 });
      }
      return res;
    });

    hdHolder.promise = requestSaveTubeQuality(
      info,
      false,
      targetHd,
      isLongVideo ? 20000 : 14000
    ).then((res) => {
      if (res) {
        resolvedCache.set(`${videoId}:${targetHd}`, {
          result: res,
          expiresAt: Date.now() + 25 * 60 * 1000,
        });
      }
      return res;
    });

    const first = await firstResolved([fastPromise, hdHolder.promise]);
    if (first && first.qualityLabel === '360p') {
      const hd = await Promise.race([
        hdHolder.promise,
        new Promise<null>((resolve) => {
          window.setTimeout(() => resolve(null), 1600);
        }),
      ]);
      if (hd) return hd;
    }
    return first;
  })();

  const firstWinner = await firstResolved([pipedPromise, savetubePromise]);

  if (firstWinner) {
    if (firstWinner.qualityLabel === '360p' && options.onHdUpgrade) {
      const onHdUpgrade = options.onHdUpgrade;
      void (async () => {
        const hd = await savetubePromise
          .then(() => hdHolder.promise)
          .catch(() => null);
        if (hd && hd.downloadUrl !== firstWinner.downloadUrl) {
          onHdUpgrade(hd);
          return;
        }
        for (let attempt = 0; attempt < 5; attempt++) {
          await new Promise((resolve) => {
            window.setTimeout(resolve, 8000);
          });
          const retry = await resolveAdFreeDirectStream(videoId, {
            isAudio: false,
            height: 720,
          }).catch(() => null);
          if (
            retry &&
            retry.downloadUrl !== firstWinner.downloadUrl &&
            retry.qualityLabel !== '360p'
          ) {
            onHdUpgrade(retry);
            return;
          }
        }
      })();
    }
    return firstWinner;
  }

  const freshInfo = await fetchSaveTubeMediaInfo(videoId, true);
  if (freshInfo) {
    const retryRes =
      (await requestSaveTubeQuality(freshInfo, false, '360', 12000)) ||
      (await requestSaveTubeQuality(freshInfo, false, '480', 12000));
    if (retryRes) {
      resolvedCache.set(`${videoId}:360`, {
        result: retryRes,
        expiresAt: Date.now() + 25 * 60 * 1000,
      });
      return retryRes;
    }
  }

  return null;
}

let activePrefetches = 0;
const MAX_CONCURRENT_PREFETCHES = 3;

export function prefetchAdFreeStream(videoId: string, height = 360): void {
  if (!videoId || activePrefetches >= MAX_CONCURRENT_PREFETCHES) return;
  const cacheKey = `${videoId}:${height}`;
  const existing = resolvedCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now()) return;
  if (inflightStreams.has(cacheKey)) return;

  activePrefetches += 1;
  const task = (async () => {
    try {
      const info = await fetchSaveTubeMediaInfo(videoId, false);
      if (!info) return null;
      const res = await requestSaveTubeQuality(info, false, String(height), 10000);
      if (res) {
        resolvedCache.set(cacheKey, { result: res, expiresAt: Date.now() + 25 * 60 * 1000 });
      }
      return res;
    } catch {
      return null;
    } finally {
      activePrefetches = Math.max(0, activePrefetches - 1);
      inflightStreams.delete(cacheKey);
    }
  })();
  inflightStreams.set(cacheKey, task);
}

export async function resolveClientDownloadUrl(
  videoId: string,
  options: { isAudio: boolean; height?: number },
  onStatus?: (detail: string, progress: number) => void
): Promise<ClientDownloadResult> {
  const requestedHeight = options.isAudio
    ? 128
    : Math.min(1080, Math.max(360, options.height || 720));
  const cacheKey = `${videoId}:${options.isAudio ? 'audio' : requestedHeight}`;
  const cached = resolvedCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    onStatus?.('Loaded from fast cache', 96);
    return cached.result;
  }

  const inflight = inflightStreams.get(cacheKey);
  if (inflight) {
    const res = await inflight;
    if (res) {
      onStatus?.('Ready', 96);
      return res;
    }
  }

  const qualityOrder = options.isAudio
    ? ['128', '256']
    : Array.from(new Set([String(requestedHeight), '720', '480', '360']));

  onStatus?.('Connecting to fast media CDN...', 24);
  for (let attempt = 0; attempt < 2; attempt++) {
    const info = await fetchSaveTubeMediaInfo(videoId, attempt > 0);
    if (!info) continue;
    for (const q of qualityOrder) {
      onStatus?.(options.isAudio ? 'Preparing HQ MP3 audio...' : `Preparing ${q}p MP4...`, 65);
      const res = await requestSaveTubeQuality(info, options.isAudio, q, 16000);
      if (res) {
        resolvedCache.set(cacheKey, { result: res, expiresAt: Date.now() + 25 * 60 * 1000 });
        return res;
      }
    }
  }

  onStatus?.('Checking alternate proxy mirror...', 80);
  const pipedResult = await tryPipedProxyStream(videoId, options.isAudio);
  if (pipedResult) {
    resolvedCache.set(cacheKey, { result: pipedResult, expiresAt: Date.now() + 25 * 60 * 1000 });
    return pipedResult;
  }

  try {
    onStatus?.('Checking backup CDN mirror...', 88);
    const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const ep = options.isAudio
      ? `https://apis.davidcyriltech.my.id/download/ytmp3?url=${encodeURIComponent(ytUrl)}`
      : `https://apis.davidcyriltech.my.id/download/ytmp4?url=${encodeURIComponent(ytUrl)}&quality=${encodeURIComponent(String(requestedHeight))}`;
    const res = await fetch(ep, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const json = (await res.json()) as {
        success?: boolean;
        result?: { download_url?: string; title?: string };
      };
      if (json.success && isNonIpLockedDirectUrl(json.result?.download_url)) {
        const result: ClientDownloadResult = {
          downloadUrl: json.result!.download_url!,
          container: options.isAudio ? 'MP3' : 'MP4',
          qualityLabel: options.isAudio ? 'Audio HQ' : `${requestedHeight}p`,
          source: 'Direct CDN Mirror',
          title: json.result?.title,
        };
        resolvedCache.set(cacheKey, { result, expiresAt: Date.now() + 25 * 60 * 1000 });
        return result;
      }
    }
  } catch {

  }

  throw new Error('Media CDN is temporarily busy for this video. Please tap Retry in a few seconds.');
}

export async function resolveAdFreeDirectStream(
  videoId: string,
  options: { isAudio: boolean; height?: number }
): Promise<ClientDownloadResult | null> {
  try {
    return await resolveClientDownloadUrl(videoId, options);
  } catch {
    return null;
  }
}

export function triggerBrowserDownload(
  url: string,
  filename: string,
  options?: { isStatic?: boolean }
): void {
  const triggerAnchor = (href: string, targetBlank: boolean) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    if (targetBlank) a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (!options?.isStatic) {
    const proxyUrl = `/api/proxy-download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`;
    triggerAnchor(proxyUrl, false);
    return;
  }

  void (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { mode: 'cors', signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) {
          const blobUrl = URL.createObjectURL(blob);
          triggerAnchor(blobUrl, false);
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
          return;
        }
      }
    } catch {

    }
    triggerAnchor(url, true);
  })();
}
