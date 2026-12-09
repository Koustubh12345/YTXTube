import type {
  CommentItem,
  DownloadJob,
  FeedCategory,
  LyricsResponse,
  SponsorSegment,
  StreamFormat,
  VideoDetails,
  VideoItem,
} from '../types';
import {
  decodeHtmlText,
  extractYouTubeId,
  formatDuration,
  formatViews,
  parseLrcLyrics,
} from './formatters';
import {
  buildPersonalizedHomeQueries,
  buildPersonalizedShortsQueries,
  extractKeywords,
  loadRecommendationProfile,
  rankAndDiversifyFeed,
} from './recommendationEngine';
import { fetchPipedFromBase, racePipedJson } from './pipedInstances';

function encodePageToken(base: string, token: string | null): string | null {
  return token ? `${base}|${token}` : null;
}

function decodePageToken(encoded: string): { base: string; token: string } | null {
  const idx = encoded.indexOf('|');
  if (idx <= 0) return null;
  return { base: encoded.slice(0, idx), token: encoded.slice(idx + 1) };
}

let detectedStaticMode: boolean | null =
  typeof window !== 'undefined' &&
  (/\.github\.io$/i.test(window.location.hostname) ||
    window.location.protocol === 'file:')
    ? true
    : null;

async function tryBackendJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  if (detectedStaticMode === true) return null;
  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      if (res.status === 404 || contentType.includes('text/html')) {
        detectedStaticMode = true;
      }
      return null;
    }
    detectedStaticMode = false;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function isStaticHostingMode(): boolean {
  return detectedStaticMode === true;
}

interface PipedItem {
  url?: string;
  type?: string;
  title?: string;
  thumbnail?: string;
  uploaderName?: string;
  uploaderUrl?: string;
  uploaderAvatar?: string;
  uploadedDate?: string;
  shortDescription?: string;
  duration?: number;
  views?: number;
  isShort?: boolean;
}

function mapPipedItem(item: PipedItem, forceShort = false, forceMusic = false): VideoItem | null {
  if (!item.url || (item.type && item.type !== 'stream')) return null;
  const id = extractYouTubeId(`https://www.youtube.com${item.url}`) || extractYouTubeId(item.url);
  if (!id) return null;
  const durationSec = typeof item.duration === 'number' && item.duration > 0 ? item.duration : 0;
  const views = typeof item.views === 'number' && item.views >= 0 ? item.views : 0;
  return {
    id,
    title: item.title || 'YouTube Video',
    channel: item.uploaderName || 'YouTube',
    channelId: item.uploaderUrl?.split('/').pop(),
    avatar: item.uploaderAvatar || undefined,
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSec,
    durationText: durationSec > 0 ? formatDuration(durationSec) : 'LIVE',
    views,
    viewsText: views > 0 ? formatViews(views) : '',
    uploaded: item.uploadedDate || '',
    description: item.shortDescription ? decodeHtmlText(item.shortDescription) : undefined,
    isShort: forceShort || Boolean(item.isShort) || (durationSec > 0 && durationSec <= 62),
    isMusic: forceMusic,
  };
}

function buildStandardClientDownloadFormats(durationSec: number): StreamFormat[] {
  const secs = Math.max(60, durationSec || 210);
  const b1080 = Math.round((2_600_000 / 8) * secs);
  const b720 = Math.round((1_350_000 / 8) * secs);
  const b480 = Math.round((720_000 / 8) * secs);
  const b360 = Math.round((440_000 / 8) * secs);
  const bAudio = Math.round((128_000 / 8) * secs);

  return [
    {
      itag: 901080,
      qualityLabel: '1080p',
      tierLabel: 'Full HD',
      mimeType: 'video/mp4',
      container: 'MP4',
      hasVideo: true,
      hasAudio: true,
      height: 1080,
      bitrate: 2_600_000,
      contentLength: b1080,
      estimatedBytes: b1080,
      needsClientExtractor: true,
    },
    {
      itag: 900720,
      qualityLabel: '720p',
      tierLabel: 'HD',
      mimeType: 'video/mp4',
      container: 'MP4',
      hasVideo: true,
      hasAudio: true,
      height: 720,
      bitrate: 1_350_000,
      contentLength: b720,
      estimatedBytes: b720,
      needsClientExtractor: true,
    },
    {
      itag: 900480,
      qualityLabel: '480p',
      tierLabel: 'SD',
      mimeType: 'video/mp4',
      container: 'MP4',
      hasVideo: true,
      hasAudio: true,
      height: 480,
      bitrate: 720_000,
      contentLength: b480,
      estimatedBytes: b480,
      needsClientExtractor: true,
    },
    {
      itag: 900360,
      qualityLabel: '360p',
      tierLabel: 'SD',
      mimeType: 'video/mp4',
      container: 'MP4',
      hasVideo: true,
      hasAudio: true,
      height: 360,
      bitrate: 440_000,
      contentLength: b360,
      estimatedBytes: b360,
      needsClientExtractor: true,
    },
    {
      itag: 900128,
      qualityLabel: 'Audio HQ',
      tierLabel: 'Audio',
      mimeType: 'audio/mpeg',
      container: 'MP3',
      hasVideo: false,
      hasAudio: true,
      bitrate: 128_000,
      contentLength: bAudio,
      estimatedBytes: bAudio,
      needsClientExtractor: true,
    },
  ];
}

const FALLBACK_HOME_VIDEOS: VideoItem[] = [
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K — Official Blender Open Movie',
    channel: 'Blender',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    durationSec: 634,
    durationText: '10:34',
    views: 19400000,
    viewsText: '19.4M views',
    uploaded: '4K HDR',
  },
  {
    id: '4NRXx6U8ABQ',
    title: 'The Weeknd - Blinding Lights (Official Video)',
    channel: 'The Weeknd',
    thumbnail: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg',
    durationSec: 263,
    durationText: '4:23',
    views: 874000000,
    viewsText: '874M views',
    uploaded: 'Official Video',
    isMusic: true,
  },
  {
    id: 'YQHsXMglC9A',
    title: 'Adele - Hello (Official Music Video)',
    channel: 'Adele',
    thumbnail: 'https://i.ytimg.com/vi/YQHsXMglC9A/hqdefault.jpg',
    durationSec: 367,
    durationText: '6:07',
    views: 3180000000,
    viewsText: '3.1B views',
    uploaded: 'Official Video',
    isMusic: true,
  },
  {
    id: 'LXb3EKWsInQ',
    title: 'COSTA RICA IN 4K 60fps HDR (Ultra HD)',
    channel: 'Jacob + Katie Schwarz',
    thumbnail: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
    durationSec: 313,
    durationText: '5:13',
    views: 175000000,
    viewsText: '175M views',
    uploaded: '4K HDR',
  },
  {
    id: 'dQw4w9WgXcQ',
    title: 'Rick Astley - Never Gonna Give You Up (Official 4K Remaster)',
    channel: 'Rick Astley',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    durationSec: 213,
    durationText: '3:33',
    views: 1620000000,
    viewsText: '1.6B views',
    uploaded: '4K Remaster',
    isMusic: true,
  },
  {
    id: 'kJQP7kiw5Fk',
    title: 'Luis Fonsi - Despacito ft. Daddy Yankee',
    channel: 'Luis Fonsi',
    thumbnail: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
    durationSec: 282,
    durationText: '4:42',
    views: 8600000000,
    viewsText: '8.6B views',
    uploaded: 'Official Video',
    isMusic: true,
  },
];

const FALLBACK_MUSIC_TRACKS: VideoItem[] = [
  {
    id: '4NRXx6U8ABQ',
    title: 'The Weeknd - Blinding Lights',
    channel: 'The Weeknd',
    thumbnail: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg',
    durationSec: 204,
    durationText: '3:24',
    views: 874000000,
    viewsText: '874M views',
    uploaded: 'Pop Hits',
    isMusic: true,
  },
  {
    id: 'rJWdfDPZ9Ck',
    title: 'Libianca - People (Official Video)',
    channel: 'Libianca',
    thumbnail: 'https://i.ytimg.com/vi/rJWdfDPZ9Ck/hqdefault.jpg',
    durationSec: 185,
    durationText: '3:05',
    views: 240000000,
    viewsText: '240M views',
    uploaded: 'Trending',
    isMusic: true,
  },
  {
    id: 'JGwWNGJdvx8',
    title: 'Ed Sheeran - Shape of You (Official Music Video)',
    channel: 'Ed Sheeran',
    thumbnail: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    durationSec: 263,
    durationText: '4:23',
    views: 6400000000,
    viewsText: '6.4B views',
    uploaded: 'Pop Hits',
    isMusic: true,
  },
  {
    id: 'dQw4w9WgXcQ',
    title: 'Rick Astley - Never Gonna Give You Up',
    channel: 'Rick Astley',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    durationSec: 213,
    durationText: '3:33',
    views: 1620000000,
    viewsText: '1.6B views',
    uploaded: 'Classic',
    isMusic: true,
  },
  {
    id: 'fHI8X4OXluQ',
    title: 'The Weeknd - Blinding Lights (Official Audio)',
    channel: 'The Weeknd',
    thumbnail: 'https://i.ytimg.com/vi/fHI8X4OXluQ/hqdefault.jpg',
    durationSec: 202,
    durationText: '3:22',
    views: 195000000,
    viewsText: '195M views',
    uploaded: 'Synthwave',
    isMusic: true,
  },
  {
    id: 'RgKAFK5djSk',
    title: 'Wiz Khalifa - See You Again ft. Charlie Puth',
    channel: 'Wiz Khalifa',
    thumbnail: 'https://i.ytimg.com/vi/RgKAFK5djSk/hqdefault.jpg',
    durationSec: 237,
    durationText: '3:57',
    views: 6500000000,
    viewsText: '6.5B views',
    uploaded: 'Official Video',
    isMusic: true,
  },
];

const FALLBACK_SHORTS: VideoItem[] = [
  {
    id: 'KUwRvvyc-n0',
    title: 'MOP or SKIP Challenge?! #shorts',
    channel: 'Shorts Spotlight',
    thumbnail: 'https://i.ytimg.com/vi/KUwRvvyc-n0/hqdefault.jpg',
    durationSec: 8,
    durationText: '0:08',
    views: 9400000,
    viewsText: '9.4M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'sRCKUww6SX4',
    title: 'Sibling Comedy Moments #shorts',
    channel: 'Family Shorts',
    thumbnail: 'https://i.ytimg.com/vi/sRCKUww6SX4/hqdefault.jpg',
    durationSec: 45,
    durationText: '0:45',
    views: 6800000,
    viewsText: '6.8M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'LcHVFrcov9Q',
    title: 'AI & RAG Explained in 60 Seconds #shorts',
    channel: 'Tech in 60s',
    thumbnail: 'https://i.ytimg.com/vi/LcHVFrcov9Q/hqdefault.jpg',
    durationSec: 61,
    durationText: '1:01',
    views: 1850000,
    viewsText: '1.8M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'oVM9R1eBNEU',
    title: 'How Do Rockets Fly in Space? #shorts',
    channel: 'Space Facts',
    thumbnail: 'https://i.ytimg.com/vi/oVM9R1eBNEU/hqdefault.jpg',
    durationSec: 11,
    durationText: '0:11',
    views: 5200000,
    viewsText: '5.2M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'Y2Sw--98HyU',
    title: 'Giant Spring vs Normal Card Trick #shorts',
    channel: 'Card Magic',
    thumbnail: 'https://i.ytimg.com/vi/Y2Sw--98HyU/hqdefault.jpg',
    durationSec: 60,
    durationText: '1:00',
    views: 4100000,
    viewsText: '4.1M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: '668nUCeBHyY',
    title: 'Breathtaking Nature Views #shorts',
    channel: 'Earth Shorts',
    thumbnail: 'https://i.ytimg.com/vi/668nUCeBHyY/hqdefault.jpg',
    durationSec: 19,
    durationText: '0:19',
    views: 3600000,
    viewsText: '3.6M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'HSDrEUsWNT0',
    title: 'You Just Traveled 16,000 Miles in Space #shorts',
    channel: 'Astro Shorts',
    thumbnail: 'https://i.ytimg.com/vi/HSDrEUsWNT0/hqdefault.jpg',
    durationSec: 45,
    durationText: '0:45',
    views: 7900000,
    viewsText: '7.9M views',
    uploaded: 'Shorts',
    isShort: true,
  },
  {
    id: 'DcCCFz6uN1M',
    title: 'Nature Really Knows How to Surprise Us #shorts',
    channel: 'Wild Earth',
    thumbnail: 'https://i.ytimg.com/vi/DcCCFz6uN1M/hqdefault.jpg',
    durationSec: 37,
    durationText: '0:37',
    views: 2900000,
    viewsText: '2.9M views',
    uploaded: 'Shorts',
    isShort: true,
  },
];

const pipedSearchCache = new Map<string, { items: VideoItem[]; nextpage: string | null; expiresAt: number }>();

async function fetchPipedSearchWithPage(
  query: string,
  filter = 'videos',
  forceShort = false,
  forceMusic = false,
  nextpage?: string | null
): Promise<{ items: VideoItem[]; nextpage: string | null }> {
  const cacheKey = `${filter}:${forceShort ? 1 : 0}:${forceMusic ? 1 : 0}:${query.trim().toLowerCase()}:${nextpage || ''}`;
  const cached = pipedSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { items: cached.items, nextpage: cached.nextpage };
  }

  let data: { items?: PipedItem[]; nextpage?: string | null };
  let usedBase: string;
  if (nextpage) {
    const decoded = decodePageToken(nextpage);
    const rawToken = decoded ? decoded.token : nextpage;
    const path = `/nextpage/search?nextpage=${encodeURIComponent(rawToken)}&q=${encodeURIComponent(query)}&filter=${encodeURIComponent(filter)}`;
    if (decoded) {
      data = await fetchPipedFromBase<{ items?: PipedItem[]; nextpage?: string | null }>(decoded.base, path, 9000);
      usedBase = decoded.base;
    } else {
      const raced = await racePipedJson<{ items?: PipedItem[]; nextpage?: string | null }>(path, 9000);
      data = raced.data;
      usedBase = raced.base;
    }
  } else {
    const path = `/search?q=${encodeURIComponent(query)}&filter=${encodeURIComponent(filter)}`;
    const raced = await racePipedJson<{ items?: PipedItem[]; nextpage?: string | null }>(path, 9000);
    data = raced.data;
    usedBase = raced.base;
  }
  const mapped = (data.items || [])
    .map((item) => mapPipedItem(item, forceShort, forceMusic))
    .filter((v): v is VideoItem => Boolean(v));
  const rawNext = typeof data.nextpage === 'string' && data.nextpage.length > 0 ? data.nextpage : null;
  const next = encodePageToken(usedBase, rawNext);

  if (mapped.length > 0) {
    if (pipedSearchCache.size > 90) {
      const oldestKey = pipedSearchCache.keys().next().value;
      if (oldestKey) pipedSearchCache.delete(oldestKey);
    }
    pipedSearchCache.set(cacheKey, {
      items: mapped,
      nextpage: next,
      expiresAt: Date.now() + 3 * 60 * 1000,
    });
  }
  return { items: mapped, nextpage: next };
}

async function fetchPipedSearch(
  query: string,
  filter = 'videos',
  forceShort = false,
  forceMusic = false
): Promise<VideoItem[]> {
  const res = await fetchPipedSearchWithPage(query, filter, forceShort, forceMusic, null);
  return res.items;
}

const searchPaginationTokens = new Map<string, string | null>();

export async function fetchFeedVideos(
  category: FeedCategory,
  query: string,
  options: {
    subscribedChannels?: string[];
    refreshNonce?: number;
    excludeIds?: string[];
    appendPage?: number;
  } = {}
): Promise<VideoItem[]> {
  const profile = loadRecommendationProfile();
  const refreshNonce = options.refreshNonce || 0;
  const excludeIds = options.excludeIds || [];
  const excludeSet = new Set(excludeIds);
  const appendPage = options.appendPage || 0;

  if (query.trim()) {
    const cleanQ = query.trim();
    const tokenKey = cleanQ.toLowerCase();

    if (appendPage === 0) {
      searchPaginationTokens.delete(tokenKey);
      const backendData = await tryBackendJson<{ items?: VideoItem[] }>(
        `/api/search?q=${encodeURIComponent(cleanQ)}`
      );
      if (backendData?.items && backendData.items.length > 0) {
        return backendData.items.filter((v) => (v.durationSec > 15 || v.durationSec === 0) && !excludeSet.has(v.id));
      }
      try {
        const res = await fetchPipedSearchWithPage(cleanQ, 'videos', false, false, null);
        searchPaginationTokens.set(tokenKey, res.nextpage);
        const filtered = res.items.filter((v) => v.durationSec > 15 && !excludeSet.has(v.id));
        return filtered.length > 0 ? filtered : FALLBACK_HOME_VIDEOS;
      } catch {
        return FALLBACK_HOME_VIDEOS;
      }
    }

    try {
      const existingToken = searchPaginationTokens.get(tokenKey);
      if (existingToken) {
        const nextRes = await fetchPipedSearchWithPage(cleanQ, 'videos', false, false, existingToken);
        searchPaginationTokens.set(tokenKey, nextRes.nextpage);
        const fresh = nextRes.items.filter((v) => v.durationSec > 15 && !excludeSet.has(v.id));
        if (fresh.length > 0) return fresh;
      }
      const suffixes = ['full video', 'best moments', 'explained', 'highlights', '2026', 'official'];
      const variantQ = `${cleanQ} ${suffixes[(appendPage - 1) % suffixes.length]}`;
      const res = await fetchPipedSearchWithPage(variantQ, 'videos', false, false, null);
      searchPaginationTokens.set(tokenKey, res.nextpage);
      return res.items.filter((v) => v.durationSec > 15 && !excludeSet.has(v.id));
    } catch {
      return [];
    }
  }

  const effectiveNonce = refreshNonce + appendPage * 3;
  const personalizedQueries = buildPersonalizedHomeQueries(category, profile, effectiveNonce);

  const fetchBatch = async (q: string): Promise<VideoItem[]> => {
    if (appendPage === 0) {
      const backendData = await tryBackendJson<{ items?: VideoItem[] }>(
        `/api/search?q=${encodeURIComponent(q)}`
      );
      if (backendData?.items && backendData.items.length > 0) {
        return backendData.items.filter((v) => v.durationSec > 20);
      }
    }
    const tokenKey = `home:${q.toLowerCase()}`;
    const nextToken = appendPage > 0 ? searchPaginationTokens.get(tokenKey) : null;
    const res = await fetchPipedSearchWithPage(q, 'videos', false, false, nextToken || null);
    searchPaginationTokens.set(tokenKey, res.nextpage);
    return res.items.filter((v) => v.durationSec > 20);
  };

  try {
    const settled = await Promise.allSettled(personalizedQueries.map((q) => fetchBatch(q)));
    const combined: VideoItem[] = [];
    for (const res of settled) {
      if (res.status === 'fulfilled') {
        combined.push(...res.value);
      }
    }

    if (combined.length > 0) {
      const ranked = rankAndDiversifyFeed(combined, profile, {
        subscribedChannels: options.subscribedChannels,
        excludeIds,
        refreshNonce: effectiveNonce,
      });
      if (ranked.length > 0) return ranked.slice(0, 24);
    }
  } catch {

  }

  if (appendPage > 0) {
    return [];
  }

  return rankAndDiversifyFeed(FALLBACK_HOME_VIDEOS, profile, {
    subscribedChannels: options.subscribedChannels,
    excludeIds,
    refreshNonce,
  });
}

function isGenuineShort(v: VideoItem): boolean {
  return v.durationSec >= 4 && v.durationSec <= 62;
}

export async function fetchShortsFeed(
  seed: number,
  options: { relatedTo?: VideoItem | null; excludeIds?: string[] } = {}
): Promise<VideoItem[]> {
  const profile = loadRecommendationProfile();
  const excludeIds = options.excludeIds || [];
  const baseQueries = buildPersonalizedShortsQueries(profile, seed);
  const queries: string[] = [];

  if (options.relatedTo) {
    const kws = extractKeywords(options.relatedTo.title);
    if (kws.length > 0) {
      queries.push(`#shorts ${kws.slice(0, 2).join(' ')}`);
    }
    if (options.relatedTo.channel && options.relatedTo.channel.toLowerCase() !== 'youtube') {
      queries.push(`#shorts ${options.relatedTo.channel}`);
    }
  }

  for (const q of baseQueries) {
    if (!queries.includes(q) && queries.length < 4) {
      queries.push(q);
    }
  }

  const fetchShortCandidates = async (q: string): Promise<VideoItem[]> => {
    const tokenKey = `shorts:${q.toLowerCase()}`;
    const existingToken = seed > 0 ? searchPaginationTokens.get(tokenKey) : null;
    if (!existingToken && seed === 0) {
      const backendData = await tryBackendJson<{ items?: VideoItem[] }>(
        `/api/search?q=${encodeURIComponent(q)}`
      );
      if (backendData?.items && backendData.items.length > 0) {
        return backendData.items
          .filter(isGenuineShort)
          .map((v) => ({ ...v, isShort: true }));
      }
    }
    const res = await fetchPipedSearchWithPage(q, 'videos', true, false, existingToken || null);
    searchPaginationTokens.set(tokenKey, res.nextpage);
    return res.items.filter(isGenuineShort).map((v) => ({ ...v, isShort: true }));
  };

  try {
    const settled = await Promise.allSettled(queries.map((q) => fetchShortCandidates(q)));
    const collected: VideoItem[] = [];
    for (const res of settled) {
      if (res.status === 'fulfilled') {
        collected.push(...res.value);
      }
    }

    const pool =
      collected.length >= 4 || excludeIds.length > 0
        ? collected
        : [...collected, ...FALLBACK_SHORTS];
    const ranked = rankAndDiversifyFeed(pool, profile, {
      refreshNonce: seed,
      excludeIds,
    });
    if (ranked.length > 0) return ranked.slice(0, 16);
  } catch {

  }

  return rankAndDiversifyFeed(FALLBACK_SHORTS, profile, {
    refreshNonce: seed,
    excludeIds,
  });
}

export async function fetchMusicFeed(query: string): Promise<VideoItem[]> {
  const backendData = await tryBackendJson<{ items?: VideoItem[] }>(
    `/api/music?q=${encodeURIComponent(query)}`
  );
  if (backendData?.items && backendData.items.length > 0) return backendData.items;

  try {
    const q = query.trim() || 'The Weeknd Blinding Lights pop hits official audio';
    const items = await fetchPipedSearch(q, 'music_songs', false, true);
    if (items.length > 0) return items;
  } catch {

  }
  return FALLBACK_MUSIC_TRACKS;
}

interface PipedCommentRaw {
  commentId?: string;
  author?: string;
  thumbnail?: string | null;
  commentText?: string;
  commentedTime?: string;
  likeCount?: number;
  replyCount?: number;
  pinned?: boolean;
}

export async function fetchVideoComments(
  videoId: string,
  nextPage?: string | null
): Promise<{ comments: CommentItem[]; nextpage: string | null; commentCount?: number }> {
  try {
    type CommentsData = {
      comments?: PipedCommentRaw[];
      nextpage?: string | null;
      commentCount?: number;
    };
    let data: CommentsData;
    let usedBase: string;
    if (nextPage) {
      const decoded = decodePageToken(nextPage);
      const rawToken = decoded ? decoded.token : nextPage;
      const path = `/nextpage/comments/${encodeURIComponent(videoId)}?nextpage=${encodeURIComponent(rawToken)}`;
      if (decoded) {
        data = await fetchPipedFromBase<CommentsData>(decoded.base, path, 7000);
        usedBase = decoded.base;
      } else {
        const raced = await racePipedJson<CommentsData>(path, 7000);
        data = raced.data;
        usedBase = raced.base;
      }
    } else {
      const raced = await racePipedJson<CommentsData>(`/comments/${encodeURIComponent(videoId)}`, 7000);
      data = raced.data;
      usedBase = raced.base;
    }

    const mapped: CommentItem[] = (data.comments || [])
      .filter((c) => Boolean(c.commentText))
      .map((c, idx) => ({
        id: c.commentId || `${videoId}-c-${idx}-${Date.now()}`,
        author: (c.author || '').trim() || 'YouTube Viewer',
        avatar: c.thumbnail || undefined,
        text: decodeHtmlText(c.commentText || ''),
        published: c.commentedTime || '',
        likes:
          typeof c.likeCount === 'number' && c.likeCount > 0
            ? formatViews(c.likeCount).replace(' views', '')
            : '',
        replyCount: typeof c.replyCount === 'number' ? c.replyCount : undefined,
        pinned: Boolean(c.pinned),
      }));

    return {
      comments: mapped,
      nextpage: encodePageToken(
        usedBase,
        typeof data.nextpage === 'string' && data.nextpage.length > 0 ? data.nextpage : null
      ),
      commentCount: typeof data.commentCount === 'number' && data.commentCount > 0 ? data.commentCount : undefined,
    };
  } catch {
    return { comments: [], nextpage: null };
  }
}

export async function fetchMoreRelatedVideos(
  video: VideoItem,
  excludeIds: string[],
  page = 1
): Promise<VideoItem[]> {
  const profile = loadRecommendationProfile();
  const kws = extractKeywords(video.title);
  const queries: string[] = [];

  if (page === 1 && video.channel && video.channel.toLowerCase() !== 'youtube') {
    queries.push(video.channel);
  }
  if (kws.length >= 2) {
    const start = ((page - 1) * 2) % kws.length;
    const pair = [kws[start], kws[(start + 1) % kws.length]].filter(Boolean).join(' ');
    if (pair) queries.push(pair);
  } else if (kws.length === 1) {
    queries.push(`${kws[0]} videos`);
  }

  const personalized = buildPersonalizedHomeQueries('all', profile, page + 2);
  for (const q of personalized) {
    if (!queries.includes(q) && queries.length < 3) {
      queries.push(q);
    }
  }

  const results = await Promise.allSettled(
    queries.map(async (q) => {
      const tokenKey = `rel:${video.id}:${q.toLowerCase()}`;
      const token = page > 1 ? searchPaginationTokens.get(tokenKey) : null;
      const res = await fetchPipedSearchWithPage(q, 'videos', false, false, token || null);
      searchPaginationTokens.set(tokenKey, res.nextpage);
      return res.items.filter((v) => v.durationSec > 15);
    })
  );

  const combined: VideoItem[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') combined.push(...r.value);
  }

  return rankAndDiversifyFeed(combined, profile, {
    excludeIds: [video.id, ...excludeIds],
    refreshNonce: page * 5,
  }).slice(0, 16);
}

export async function fetchVideoDetails(
  videoId: string,
  fallbackVideo?: VideoItem
): Promise<VideoDetails> {
  const commentsPromise = fetchVideoComments(videoId);

  const backendData = await tryBackendJson<VideoDetails>(`/api/video/${encodeURIComponent(videoId)}`);
  if (backendData) {
    if (fallbackVideo) {
      if (
        !backendData.video.title ||
        backendData.video.title === 'YouTube Video' ||
        backendData.video.title === 'Loading YouTube video...'
      ) {
        backendData.video.title = fallbackVideo.title;
      }
      if (
        !backendData.video.channel ||
        backendData.video.channel === 'YouTube' ||
        backendData.video.channel === 'YouTube Creator'
      ) {
        backendData.video.channel = fallbackVideo.channel;
      }
      if (!backendData.video.avatar && fallbackVideo.avatar) {
        backendData.video.avatar = fallbackVideo.avatar;
      }
    }
    if (!backendData.comments || backendData.comments.length === 0) {
      const cRes = await commentsPromise;
      backendData.comments = cRes.comments;
      backendData.commentsNextPage = cRes.nextpage;
      backendData.commentCount = cRes.commentCount;
    }
    return backendData;
  }

  const sponsorPromise: Promise<SponsorSegment[]> = fetch(
    `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}`,
    { signal: AbortSignal.timeout(4500) }
  )
    .then(async (r) => {
      if (!r.ok) return [];
      const arr = (await r.json()) as Array<{ category?: string; segment?: [number, number] }>;
      return arr
        .filter((s) => Array.isArray(s.segment) && s.segment.length === 2)
        .map((s) => ({
          category: s.category || 'sponsor',
          startSec: s.segment![0],
          endSec: s.segment![1],
        }));
    })
    .catch(() => []);

  const votesPromise = fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`, {
    signal: AbortSignal.timeout(4500),
  })
    .then(async (r) => {
      if (!r.ok) return null;
      return (await r.json()) as { likes?: number; viewCount?: number };
    })
    .catch(() => null);

  let title = fallbackVideo?.title || 'YouTube Video';
  let channel = fallbackVideo?.channel || 'YouTube';
  let channelId = fallbackVideo?.channelId;
  let avatar: string | undefined = fallbackVideo?.avatar;
  let description = fallbackVideo?.description || '';
  let durationSec = fallbackVideo?.durationSec || 210;
  let views = fallbackVideo?.views || 0;
  let likesText = '';
  let subscriberCountText = '';
  let uploaded = fallbackVideo?.uploaded || '';
  let related: VideoItem[] = [];
  let playableStreamUrl: string | undefined;
  let audioStreamUrl: string | undefined;

  const [streamsRes, searchMatchRes, votesData] = await Promise.all([
    racePipedJson<Record<string, unknown>>(`/streams/${encodeURIComponent(videoId)}`, 6000)
      .then((r) => r.data)
      .catch(() => null),
    fetchPipedSearch(videoId, 'videos').catch(() => [] as VideoItem[]),
    votesPromise,
  ]);

  if (streamsRes) {
    const data = streamsRes as {
      title?: string;
      description?: string;
      uploader?: string;
      uploaderUrl?: string;
      uploaderAvatar?: string;
      uploaderSubscriberCount?: number;
      uploadDate?: string;
      duration?: number;
      views?: number;
      likes?: number;
      videoStreams?: Array<{ url?: string; quality?: string; videoOnly?: boolean }>;
      audioStreams?: Array<{ url?: string; quality?: string }>;
      relatedStreams?: PipedItem[];
    };
    if (data.title) title = data.title;
    if (data.uploader) channel = data.uploader;
    if (data.uploaderUrl) channelId = data.uploaderUrl.split('/').pop();
    if (data.uploaderAvatar) avatar = data.uploaderAvatar;
    if (data.description) {
      description = decodeHtmlText(data.description);
    }
    if (typeof data.duration === 'number' && data.duration > 0) durationSec = data.duration;
    if (typeof data.views === 'number' && data.views > 0) views = data.views;
    if (typeof data.likes === 'number' && data.likes > 0) {
      likesText = formatViews(data.likes).replace(' views', '');
    }
    if (typeof data.uploaderSubscriberCount === 'number' && data.uploaderSubscriberCount > 0) {
      subscriberCountText = `${formatViews(data.uploaderSubscriberCount).replace(' views', '')} subscribers`;
    }
    if (data.uploadDate) uploaded = data.uploadDate;

    const proxiedMp4 = (data.videoStreams || []).find(
      (s) => !s.videoOnly && s.url && s.url.includes('proxy.piped')
    );
    if (proxiedMp4?.url) playableStreamUrl = proxiedMp4.url;

    const proxiedAudio = (data.audioStreams || []).find(
      (s) => s.url && s.url.includes('proxy.piped')
    );
    if (proxiedAudio?.url) audioStreamUrl = proxiedAudio.url;

    if (Array.isArray(data.relatedStreams)) {
      related = data.relatedStreams
        .map((r) => mapPipedItem(r))
        .filter((v): v is VideoItem => Boolean(v && v.durationSec > 15 && v.id !== videoId))
        .slice(0, 16);
    }
  }

  const exactMatch = searchMatchRes.find((v) => v.id === videoId);
  if (exactMatch) {
    if (!title || title === 'YouTube Video' || title === 'Loading YouTube video...') {
      title = exactMatch.title;
    }
    if (!channel || channel === 'YouTube' || channel === 'YouTube Creator') {
      channel = exactMatch.channel;
    }
    if (!channelId && exactMatch.channelId) channelId = exactMatch.channelId;
    if (!avatar && exactMatch.avatar) avatar = exactMatch.avatar;
    if (!description && exactMatch.description) description = exactMatch.description;
    if (durationSec <= 0 && exactMatch.durationSec > 0) durationSec = exactMatch.durationSec;
    if (views <= 0 && exactMatch.views > 0) views = exactMatch.views;
    if (!uploaded && exactMatch.uploaded) uploaded = exactMatch.uploaded;
  }

  if (votesData) {
    if (!likesText && typeof votesData.likes === 'number' && votesData.likes > 0) {
      likesText = formatViews(votesData.likes).replace(' views', '');
    }
    if (views <= 0 && typeof votesData.viewCount === 'number' && votesData.viewCount > 0) {
      views = votesData.viewCount;
    }
  }

  if (title === 'YouTube Video' || title === 'Loading YouTube video...') {
    try {
      const r = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (r.ok) {
        const meta = (await r.json()) as { title?: string; author_name?: string };
        if (meta.title) title = meta.title;
        if (meta.author_name) channel = meta.author_name;
      }
    } catch {

    }
  }

  let channelVideos: VideoItem[] = [];
  if (channelId && (!subscriberCountText || related.length < 6)) {
    try {
      const chData = await racePipedJson<{
        avatarUrl?: string;
        subscriberCount?: number;
        description?: string;
        relatedStreams?: PipedItem[];
      }>(`/channel/${encodeURIComponent(channelId)}`, 6000).then((r) => r.data);
      {
        if (!avatar && chData.avatarUrl) avatar = chData.avatarUrl;
        if (!subscriberCountText && typeof chData.subscriberCount === 'number' && chData.subscriberCount > 0) {
          subscriberCountText = `${formatViews(chData.subscriberCount).replace(' views', '')} subscribers`;
        }
        if (!description && chData.description) {
          description = decodeHtmlText(chData.description);
        }
        if (Array.isArray(chData.relatedStreams)) {
          channelVideos = chData.relatedStreams
            .map((r) => mapPipedItem(r))
            .filter((v): v is VideoItem => Boolean(v && v.durationSec > 15 && v.id !== videoId));
        }
      }
    } catch {

    }
  }

  const videoObj: VideoItem = {
    id: videoId,
    title,
    channel,
    channelId,
    avatar,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSec,
    durationText: formatDuration(durationSec),
    views,
    viewsText: views > 0 ? formatViews(views) : fallbackVideo?.viewsText || '',
    uploaded,
    description,
  };

  if (related.length < 10) {
    const extraRelated = await fetchMoreRelatedVideos(
      videoObj,
      [...related.map((v) => v.id), ...channelVideos.map((v) => v.id)],
      1
    ).catch(() => [] as VideoItem[]);
    const mergedMap = new Map<string, VideoItem>();
    for (const item of [...related, ...channelVideos.slice(0, 6), ...extraRelated]) {
      if (item.id !== videoId && !mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }
    related = Array.from(mergedMap.values());
  }

  const [sponsorSegments, commentsRes] = await Promise.all([sponsorPromise, commentsPromise]);

  const finalDescription =
    description.trim() ||
    [
      title,
      channel ? `Channel: ${channel}` : '',
      views > 0 ? `Views: ${formatViews(views)}` : '',
      uploaded ? `Published: ${uploaded}` : '',
      `https://www.youtube.com/watch?v=${videoId}`,
    ]
      .filter(Boolean)
      .join('\n');

  return {
    video: videoObj,
    description: finalDescription,
    likesText,
    subscriberCountText,
    progressiveFormats: [],
    downloadFormats: buildStandardClientDownloadFormats(durationSec),
    audioFormats: [],
    related: related.length > 0 ? related : FALLBACK_HOME_VIDEOS.filter((v) => v.id !== videoId),
    comments: commentsRes.comments,
    commentCount: commentsRes.commentCount,
    commentsNextPage: commentsRes.nextpage,
    sponsorSegments,
    playableStreamUrl,
    audioStreamUrl,
  };
}

export async function fetchTrackLyrics(title: string, artist: string): Promise<LyricsResponse> {
  const backendData = await tryBackendJson<LyricsResponse>(
    `/api/lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`
  );
  if (backendData) return backendData;

  const cleanTitle = title
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/official\s*(music\s*)?(video|audio|lyric)/gi, '')
    .replace(/ft\.?.*$/i, '')
    .replace(/^[^-]+-\s*/, '')
    .trim();

  const cleanArtist = artist.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();

  try {
    const params = new URLSearchParams();
    if (cleanTitle) params.set('track_name', cleanTitle);
    if (cleanArtist) params.set('artist_name', cleanArtist);
    let res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      signal: AbortSignal.timeout(7000),
    });
    let items = res.ok
      ? ((await res.json()) as Array<{
          syncedLyrics?: string;
          plainLyrics?: string;
          trackName?: string;
          artistName?: string;
        }>)
      : [];

    if (!items.length && cleanTitle) {
      res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`, {
        signal: AbortSignal.timeout(7000),
      });
      items = res.ok ? ((await res.json()) as typeof items) : [];
    }

    const best = items.find((i) => i.syncedLyrics) || items[0];
    if (best?.syncedLyrics) {
      return {
        synced: true,
        lines: parseLrcLyrics(best.syncedLyrics),
        source: 'LRCLIB Synced',
        trackName: best.trackName,
        artistName: best.artistName,
      };
    }
    if (best?.plainLyrics) {
      return {
        synced: false,
        lines: best.plainLyrics
          .split(/\r?\n/)
          .filter((l) => l.trim())
          .map((text, idx) => ({ timeSec: idx * 3, text })),
        plainText: best.plainLyrics,
        source: 'LRCLIB',
        trackName: best.trackName,
        artistName: best.artistName,
      };
    }
  } catch {

  }

  return { synced: false, lines: [], source: 'Unavailable' };
}

export async function fetchServerDownloadJobs(): Promise<DownloadJob[]> {
  const data = await tryBackendJson<{ jobs?: DownloadJob[] }>('/api/downloads');
  return data?.jobs || [];
}
