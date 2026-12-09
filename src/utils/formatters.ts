import type { LyricLine, StreamFormat } from '../types';

export const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function isValidYouTubeId(id: string): boolean {
  return YOUTUBE_ID_REGEX.test(id);
}

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const candidate = url.pathname.slice(1).split('/')[0];
      return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID_REGEX.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return YOUTUBE_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s < 10 ? `0${s}` : `${s}`;
  if (h > 0) {
    const mm = m < 10 ? `0${m}` : `${m}`;
    return `${h}:${mm}:${ss}`;
  }
  return `${m}:${ss}`;
}

export function parseDurationText(text: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? 0;
}

export function formatViews(views: number): string {
  if (!Number.isFinite(views) || views <= 0) return '0 views';
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B views`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
  return `${Math.round(views)} views`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

export function parseLrcLyrics(lrc: string): LyricLine[] {
  if (!lrc) return [];
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = rawLine.trim().match(regex);
    if (!match) continue;
    const min = Number.parseInt(match[1], 10);
    const sec = Number.parseInt(match[2], 10);
    const fracRaw = match[3] || '0';
    const frac = Number.parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
    const text = match[4].trim();
    if (!text) continue;
    lines.push({
      timeSec: min * 60 + sec + frac,
      text,
    });
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export function findActiveLyricIndex(lines: LyricLine[], currentTimeSec: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeSec <= currentTimeSec + 0.25) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function qualityTierLabel(height?: number, isHdr?: boolean): string {
  if (!height) return 'Audio';
  const suffix = isHdr ? ' HDR' : '';
  if (height >= 2160) return `4K${suffix}`;
  if (height >= 1440) return `2K${suffix}`;
  if (height >= 1080) return `Full HD${suffix}`;
  if (height >= 720) return `HD${suffix}`;
  return `SD${suffix}`;
}

export function deduplicateDownloadFormats(formats: StreamFormat[]): StreamFormat[] {
  const byQuality = new Map<string, StreamFormat>();
  for (const fmt of formats) {
    const key = fmt.hasVideo ? `${fmt.height || 0}p` : `audio-${Math.round(fmt.bitrate / 1000)}`;
    const existing = byQuality.get(key);
    if (!existing) {
      byQuality.set(key, fmt);
      continue;
    }

    const preferNew =
      (fmt.height && fmt.height <= 1080 && fmt.container === 'MP4' && existing.container !== 'MP4') ||
      (fmt.container === existing.container && fmt.bitrate > existing.bitrate);
    if (preferNew) {
      byQuality.set(key, fmt);
    }
  }

  return Array.from(byQuality.values()).sort((a, b) => {
    if (a.hasVideo !== b.hasVideo) return a.hasVideo ? -1 : 1;
    return (b.height || 0) - (a.height || 0) || b.bitrate - a.bitrate;
  });
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return cleaned || 'ytxtube-video';
}

export function buildCleanDownloadFilename(title: string, ext = 'mp4'): string {
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4';
  const stripped = (title || '')
    .replace(/-?\d{3,4}p?-?ytshorts\.savetube\.(me|vip|su)(\.[a-z0-9]+)?$/i, '')
    .replace(/ytshorts\.savetube\.(me|vip|su)/gi, '')
    .replace(/savetube\.(me|vip|su)/gi, '')
    .replace(/\.(mp4|mp3|m4a|webm)$/i, '');
  const base = sanitizeFilename(stripped).replace(/\.+$/g, '').trim() || 'video';
  return `${base}.${cleanExt}`;
}

export function decodeHtmlText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
