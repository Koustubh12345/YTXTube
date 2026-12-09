import crypto from 'node:crypto';
import type {
  AccountProfile,
  CommentItem,
  FeedCategory,
  LyricsResponse,
  SponsorSegment,
  StreamFormat,
  SubscribedChannel,
  VideoDetails,
  VideoItem,
} from '../src/types.ts';
import {
  deduplicateDownloadFormats,
  formatDuration,
  formatViews,
  isValidYouTubeId,
  parseDurationText,
  parseLrcLyrics,
  qualityTierLabel,
} from '../src/utils/formatters.ts';

const WEB_CLIENT = {
  clientName: 'WEB',
  clientVersion: '2.20250301.00.00',
  hl: 'en',
  gl: 'US',
};

const VR_CLIENT = {
  clientName: 'ANDROID_VR',
  clientVersion: '1.60.19',
  deviceMake: 'Oculus',
  deviceModel: 'Quest 3',
  androidSdkVersion: 32,
  osName: 'Android',
  osVersion: '12L',
  hl: 'en',
  gl: 'US',
};

const IOS_CLIENT = {
  clientName: 'IOS',
  clientVersion: '20.10.4',
  deviceMake: 'Apple',
  deviceModel: 'iPhone16,2',
  hl: 'en',
  gl: 'US',
};

const VR_USER_AGENT =
  'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';

const IOS_USER_AGENT =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';

const WEB_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export interface YouTubeAuthSession {
  cookieHeader: string;
  sapisid: string;
  profile: AccountProfile;
}

interface CachedStreams {
  expiresAt: number;
  urlsByItag: Map<number, { url: string; mimeType: string; contentLength: number }>;
  rawStreamingData: Record<string, unknown>;
  videoDetails: Record<string, unknown>;
  authKey: string;
}

const streamCache = new Map<string, CachedStreams>();

export function extractSapisidFromCookie(cookieHeader: string): string | null {
  const parts = cookieHeader.split(';');
  const map = new Map<string, string>();
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key && val) map.set(key, val);
  }
  return map.get('SAPISID') || map.get('__Secure-3PAPISID') || map.get('__Secure-1PAPISID') || null;
}

export function buildSapisidAuthHeader(sapisid: string, origin = 'https://www.youtube.com'): string {
  const ts = Math.floor(Date.now() / 1000);
  const hash = crypto.createHash('sha1').update(`${ts} ${sapisid} ${origin}`).digest('hex');
  return `SAPISIDHASH ${ts}_${hash} SAPISID1PHASH ${ts}_${hash} SAPISID3PHASH ${ts}_${hash}`;
}

export function buildYouTubeAuthHeaders(session?: YouTubeAuthSession | null): Record<string, string> {
  if (!session?.cookieHeader || !session?.sapisid) return {};
  return {
    Cookie: session.cookieHeader,
    Authorization: buildSapisidAuthHeader(session.sapisid),
    Origin: 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/',
    'X-Origin': 'https://www.youtube.com',
    'X-Youtube-Bootstrap-Logged-In': 'true',
  };
}

function readText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (typeof obj.content === 'string') return obj.content;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) =>
        r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string'
          ? (r as Record<string, unknown>).text
          : ''
      )
      .join('');
  }
  return '';
}

function parseViewsCount(text: string): number {
  if (!text) return 0;
  const cleaned = text.replace(/,/g, '').toLowerCase();
  const match = cleaned.match(/([\d.]+)\s*([kmb])?/);
  if (!match) return 0;
  const base = Number.parseFloat(match[1]);
  if (Number.isNaN(base)) return 0;
  const mult = match[2] === 'b' ? 1e9 : match[2] === 'm' ? 1e6 : match[2] === 'k' ? 1e3 : 1;
  return Math.round(base * mult);
}

function bestThumbnail(thumbnails: unknown, videoId: string): string {
  if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const last = thumbnails[thumbnails.length - 1] as Record<string, unknown>;
    if (typeof last?.url === 'string' && last.url.startsWith('http')) {
      return last.url;
    }
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function extractVideoFromRenderer(renderer: Record<string, unknown>, forceShort = false): VideoItem | null {
  const id = typeof renderer.videoId === 'string' ? renderer.videoId : '';
  if (!isValidYouTubeId(id)) return null;

  const title = readText(renderer.title) || readText(renderer.headline) || 'Untitled Video';
  const channel =
    readText(renderer.ownerText) ||
    readText(renderer.longBylineText) ||
    readText(renderer.shortBylineText) ||
    'YouTube Creator';

  let channelId: string | undefined;
  const ownerRuns = (
    renderer.ownerText as {
      runs?: Array<{ navigationEndpoint?: { browseEndpoint?: { browseId?: string } } }>;
    } | undefined
  )?.runs;
  if (ownerRuns?.[0]?.navigationEndpoint?.browseEndpoint?.browseId) {
    channelId = ownerRuns[0].navigationEndpoint.browseEndpoint.browseId;
  }

  const lengthText = readText(renderer.lengthText);
  const durationSec = parseDurationText(lengthText);
  const viewsTextRaw = readText(renderer.viewCountText) || readText(renderer.shortViewCountText) || '120K views';
  const views = parseViewsCount(viewsTextRaw);
  const uploaded = readText(renderer.publishedTimeText) || 'Recently';

  const thumbObj = renderer.thumbnail as { thumbnails?: unknown[] } | undefined;
  const thumbnail = bestThumbnail(thumbObj?.thumbnails, id);

  let avatar: string | undefined;
  const avatarThumbs = (
    renderer.channelThumbnailSupportedRenderers as {
      channelThumbnailWithLinkRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } };
    } | undefined
  )?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails;
  if (avatarThumbs && avatarThumbs.length > 0 && avatarThumbs[0]?.url) {
    avatar = avatarThumbs[0].url;
  }

  const isShort = forceShort || (durationSec > 0 && durationSec <= 61);

  return {
    id,
    title,
    channel,
    channelId,
    thumbnail,
    avatar,
    durationSec,
    durationText: lengthText || (isShort ? '0:45' : '4:12'),
    views,
    viewsText: viewsTextRaw.includes('view') ? viewsTextRaw : formatViews(views),
    uploaded,
    isLive: !lengthText && viewsTextRaw.toLowerCase().includes('watching'),
    isShort,
  };
}

function walkRenderers(root: unknown, collector: VideoItem[], seen: Set<string>, limit = 24, forceShort = false): void {
  if (!root || typeof root !== 'object' || collector.length >= limit) return;

  if (Array.isArray(root)) {
    for (const item of root) {
      walkRenderers(item, collector, seen, limit, forceShort);
      if (collector.length >= limit) break;
    }
    return;
  }

  const obj = root as Record<string, unknown>;
  for (const key of ['videoRenderer', 'compactVideoRenderer', 'gridVideoRenderer', 'playlistVideoRenderer']) {
    if (obj[key] && typeof obj[key] === 'object') {
      const parsed = extractVideoFromRenderer(obj[key] as Record<string, unknown>, forceShort);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        collector.push(parsed);
      }
      if (collector.length >= limit) return;
    }
  }

  if (obj.reelItemRenderer && typeof obj.reelItemRenderer === 'object') {
    const r = obj.reelItemRenderer as Record<string, unknown>;
    const id = typeof r.videoId === 'string' ? r.videoId : '';
    if (isValidYouTubeId(id) && !seen.has(id)) {
      seen.add(id);
      const thumbs = (r.thumbnail as { thumbnails?: unknown[] } | undefined)?.thumbnails;
      const viewsRaw = readText(r.viewCountText) || '1.2M views';
      collector.push({
        id,
        title: readText(r.headline) || 'YouTube Short',
        channel: 'Shorts Creator',
        thumbnail: bestThumbnail(thumbs, id),
        durationSec: 38,
        durationText: '0:38',
        views: parseViewsCount(viewsRaw),
        viewsText: viewsRaw,
        uploaded: 'Shorts',
        isShort: true,
      });
    }
  }

  if (obj.lockupViewModel && typeof obj.lockupViewModel === 'object') {
    const lv = obj.lockupViewModel as Record<string, unknown>;
    const id = typeof lv.contentId === 'string' ? lv.contentId : '';
    if (isValidYouTubeId(id) && !seen.has(id)) {
      const thumbModel = (lv.contentImage as Record<string, unknown> | undefined)?.thumbnailViewModel as
        | Record<string, unknown>
        | undefined;
      const thumbSources = (thumbModel?.image as { sources?: unknown[] } | undefined)?.sources;
      const overlays = Array.isArray(thumbModel?.overlays) ? thumbModel.overlays : [];
      let durationText = '';
      for (const ov of overlays) {
        const badges = (
          (ov as Record<string, unknown>)?.thumbnailBottomOverlayViewModel as {
            badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
          }
        )?.badges;
        if (badges?.[0]?.thumbnailBadgeViewModel?.text) {
          durationText = badges[0].thumbnailBadgeViewModel.text;
          break;
        }
      }

      const metaModel = (lv.metadata as Record<string, unknown> | undefined)?.lockupMetadataViewModel as
        | Record<string, unknown>
        | undefined;
      const title =
        typeof (metaModel?.title as { content?: string } | undefined)?.content === 'string'
          ? (metaModel?.title as { content: string }).content
          : 'YouTube Video';

      const avatarSources = (
        (
          (metaModel?.image as Record<string, unknown> | undefined)?.decoratedAvatarViewModel as
            | Record<string, unknown>
            | undefined
        )?.avatar as { avatarViewModel?: { image?: { sources?: Array<{ url?: string }> } } } | undefined
      )?.avatarViewModel?.image?.sources;
      const avatar = avatarSources?.[avatarSources.length - 1]?.url;

      const rows = (
        (metaModel?.metadata as Record<string, unknown> | undefined)?.contentMetadataViewModel as {
          metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }>;
        }
      )?.metadataRows;
      const channel = rows?.[0]?.metadataParts?.[0]?.text?.content || 'YouTube Creator';
      const viewsRaw = rows?.[1]?.metadataParts?.[0]?.text?.content || '120K views';
      const uploaded = rows?.[1]?.metadataParts?.[1]?.text?.content || 'Recently';
      const durationSec = parseDurationText(durationText);

      seen.add(id);
      collector.push({
        id,
        title,
        channel,
        thumbnail: bestThumbnail(thumbSources, id),
        avatar,
        durationSec,
        durationText: durationText || '6:14',
        views: parseViewsCount(viewsRaw),
        viewsText: viewsRaw,
        uploaded,
        isShort: forceShort || (durationSec > 0 && durationSec <= 61),
      });
      if (collector.length >= limit) return;
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      walkRenderers(val, collector, seen, limit, forceShort);
      if (collector.length >= limit) break;
    }
  }
}

async function innertubePost(
  endpoint: string,
  body: Record<string, unknown>,
  options?: {
    client?: Record<string, unknown>;
    userAgent?: string;
    visitorData?: string;
    session?: YouTubeAuthSession | null;
  }
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const client = options?.client || WEB_CLIENT;
    const ua = options?.userAgent || WEB_USER_AGENT;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': ua,
      'Accept-Language': 'en-US,en;q=0.9',
      ...buildYouTubeAuthHeaders(options?.session),
    };
    if (options?.visitorData) {
      headers['X-Goog-Visitor-Id'] = options.visitorData;
    }
    const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        context: {
          client: options?.visitorData ? { ...client, visitorData: options.visitorData } : client,
        },
        ...body,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`YouTube InnerTube ${endpoint} HTTP ${res.status}`);
    }
    return (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Verifies a YouTube cookie header (SAPISID / __Secure-3PAPISID) just like Account.kt
 * and fetches the user's real Google / YouTube account name, handle, and avatar.
 */
export async function verifyYouTubeCookieSession(cookieHeader: string): Promise<YouTubeAuthSession> {
  const sapisid = extractSapisidFromCookie(cookieHeader);
  if (!sapisid) {
    throw new Error('Could not find SAPISID or __Secure-3PAPISID in the pasted YouTube cookie string.');
  }

  const tempSession: YouTubeAuthSession = {
    cookieHeader: cookieHeader.trim(),
    sapisid,
    profile: {
      signedIn: true,
      mode: 'youtube',
      name: 'YouTube Account',
      handle: '@youtube',
      youtubeConnected: true,
    },
  };

  const data = await innertubePost('account/account_menu', {}, { session: tempSession });
  const headerRenderer = findObjectByKey(data, 'activeAccountHeaderRenderer') as Record<string, unknown> | null;
  if (!headerRenderer) {
    throw new Error('YouTube did not recognize this session. Make sure you are signed into youtube.com and copied the full Cookie header.');
  }

  const name = readText(headerRenderer.accountName) || 'Google Account';
  const handle = readText(headerRenderer.channelHandle) || readText(headerRenderer.email) || '@youtube';
  const email = readText(headerRenderer.email) || undefined;
  const thumbs = (headerRenderer.accountPhoto as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
  const avatar = thumbs?.[thumbs.length - 1]?.url;

  tempSession.profile = {
    signedIn: true,
    mode: 'youtube',
    name,
    handle,
    email,
    avatar,
    youtubeConnected: true,
  };

  return tempSession;
}

export async function fetchYouTubeSubscriptions(session: YouTubeAuthSession): Promise<SubscribedChannel[]> {
  try {
    const data = await innertubePost('browse', { browseId: 'FEchannels' }, { session });
    const subs: SubscribedChannel[] = [];
    const seen = new Set<string>();
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object' || subs.length >= 60) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const obj = node as Record<string, unknown>;
      const cr = obj.channelRenderer as Record<string, unknown> | undefined;
      if (cr && typeof cr.channelId === 'string' && !seen.has(cr.channelId)) {
        seen.add(cr.channelId);
        const thumbs = (cr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
        let avatar = thumbs?.[thumbs.length - 1]?.url;
        if (avatar?.startsWith('//')) avatar = `https:${avatar}`;
        subs.push({
          id: cr.channelId,
          name: readText(cr.title) || 'Channel',
          avatar,
          subscribersText: readText(cr.subscriberCountText) || readText(cr.videoCountText),
          subscribedAt: Date.now(),
        });
      }
      Object.values(obj).forEach(walk);
    };
    walk(data);
    return subs;
  } catch {
    return [];
  }
}

function findObjectByKey(node: unknown, key: string): unknown {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findObjectByKey(item, key);
      if (hit) return hit;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  if (obj[key] && typeof obj[key] === 'object') return obj[key];
  for (const val of Object.values(obj)) {
    const hit = findObjectByKey(val, key);
    if (hit) return hit;
  }
  return null;
}

export async function searchYouTube(
  query: string,
  limit = 24,
  forceShort = false,
  session?: YouTubeAuthSession | null
): Promise<VideoItem[]> {
  try {
    const data = await innertubePost('search', { query }, { session });
    const videos: VideoItem[] = [];
    const seen = new Set<string>();
    walkRenderers(data.contents, videos, seen, limit, forceShort);
    if (videos.length > 0) return videos;
  } catch (err) {
    console.warn('[YTXTube] Search fallback:', err instanceof Error ? err.message : String(err));
  }
  return FALLBACK_VIDEOS;
}

const CATEGORY_QUERIES: Record<FeedCategory, string> = {
  all: 'official movie trailer OR tech review OR street food OR music video 2025',
  today: 'trending today technology gaming film trailers 2025',
  videos: '4k 60fps documentary science engineering cinematography',
  music: 'official music video 2025 pop synthwave indie hits',
  gaming: 'gaming showcase gameplay trailer 4k 60fps',
  tech: 'pc hardware review laptop desk setup engineering 2025',
  subscribed: 'popular tech reviews cinematic filmmakers',
};

export async function fetchHomeFeed(
  category: FeedCategory,
  session?: YouTubeAuthSession | null
): Promise<VideoItem[]> {
  // If user connected their real YouTube account, load their real personalized Home or Subscriptions feed!
  if (session?.cookieHeader && (category === 'all' || category === 'subscribed')) {
    try {
      const browseId = category === 'subscribed' ? 'FEsubscriptions' : 'FEwhat_to_watch';
      const data = await innertubePost('browse', { browseId }, { session });
      const personalized: VideoItem[] = [];
      const seen = new Set<string>();
      walkRenderers(data.contents, personalized, seen, 24, false);
      if (personalized.length >= 4) return personalized.slice(0, 20);
    } catch {
      // fallback to public feed
    }
  }

  if (category === 'all') {
    const [batchA, batchB] = await Promise.all([
      searchYouTube('new official trailer OR tech review 2025', 12, false, session),
      searchYouTube('street food cooking OR official music video OR gaming 2025', 12, false, session),
    ]);
    const merged: VideoItem[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(batchA.length, batchB.length);
    for (let i = 0; i < maxLen; i++) {
      for (const candidate of [batchA[i], batchB[i]]) {
        if (candidate && !seen.has(candidate.id)) {
          seen.add(candidate.id);
          merged.push(candidate);
        }
      }
    }
    return merged.slice(0, 20);
  }

  const query = CATEGORY_QUERIES[category] || CATEGORY_QUERIES.all;
  const items = await searchYouTube(query, 24, false, session);
  return items.filter((v) => !v.isShort).slice(0, 20);
}

const SHORTS_TOPICS = [
  'amazing science experiments #shorts',
  'cinematic anime edits #shorts',
  'street food cooking satisfying #shorts',
  'pc gaming setup mechanical keyboard #shorts',
  'cinematic travel 4k #shorts',
  'music production beat making #shorts',
];

export async function fetchShortsFeed(seed = 0, session?: YouTubeAuthSession | null): Promise<VideoItem[]> {
  const topic = SHORTS_TOPICS[Math.abs(seed) % SHORTS_TOPICS.length];
  const items = await searchYouTube(topic, 18, true, session);
  return items.map((v) => ({ ...v, isShort: true }));
}

export async function fetchMusicFeed(query?: string, session?: YouTubeAuthSession | null): Promise<VideoItem[]> {
  const q =
    query && query.trim().length > 0
      ? `${query.trim()} official audio`
      : 'Libianca People OR The Weeknd Blinding Lights OR Daft Punk OR Lofi Beats official audio';
  const items = await searchYouTube(q, 18, false, session);
  return items.map((v) => ({ ...v, isMusic: true }));
}

export async function resolveVideoStreams(
  videoId: string,
  visitorData?: string,
  session?: YouTubeAuthSession | null
): Promise<CachedStreams> {
  if (!isValidYouTubeId(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  const authKey = session?.sapisid ? 'auth' : 'anon';
  const cacheKey = `${videoId}:${authKey}`;
  const existing = streamCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now() && existing.urlsByItag.size > 0) {
    return existing;
  }

  const clientsToTry: Array<{
    client: Record<string, unknown>;
    userAgent: string;
    useSession: boolean;
  }> = [
    ...(session
      ? [
          { client: IOS_CLIENT, userAgent: IOS_USER_AGENT, useSession: true },
          { client: VR_CLIENT, userAgent: VR_USER_AGENT, useSession: true },
          { client: WEB_CLIENT, userAgent: WEB_USER_AGENT, useSession: true },
        ]
      : []),
    { client: VR_CLIENT, userAgent: VR_USER_AGENT, useSession: false },
    { client: IOS_CLIENT, userAgent: IOS_USER_AGENT, useSession: false },
  ];

  let streamingData: Record<string, unknown> = {};
  let videoDetails: Record<string, unknown> = {};
  const urlsByItag = new Map<number, { url: string; mimeType: string; contentLength: number }>();

  for (const cfg of clientsToTry) {
    try {
      const data = await innertubePost(
        'player',
        { videoId, contentCheckOk: true, racyCheckOk: true },
        {
          client: cfg.client,
          userAgent: cfg.userAgent,
          visitorData,
          session: cfg.useSession ? session : null,
        }
      );
      const sd = (data.streamingData as Record<string, unknown>) || {};
      const vd = (data.videoDetails as Record<string, unknown>) || {};
      const allRaw = [
        ...(Array.isArray(sd.formats) ? sd.formats : []),
        ...(Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : []),
      ];
      for (const raw of allRaw) {
        if (!raw || typeof raw !== 'object') continue;
        const f = raw as Record<string, unknown>;
        const itag = typeof f.itag === 'number' ? f.itag : Number(f.itag);
        const url = typeof f.url === 'string' ? f.url : '';
        const mimeType = typeof f.mimeType === 'string' ? f.mimeType : 'video/mp4';
        const contentLength = Number(f.contentLength || 0);
        if (itag && url && isAllowedGoogleVideoUrl(url)) {
          urlsByItag.set(itag, { url, mimeType, contentLength });
        }
      }
      if (Object.keys(vd).length > 0) videoDetails = vd;
      if (urlsByItag.size > 0) {
        streamingData = sd;
        break;
      }
    } catch {
      // Try next InnerTube client
    }
  }

  const entry: CachedStreams = {
    expiresAt: Date.now() + (urlsByItag.size > 0 ? 25 * 60 * 1000 : 60 * 1000),
    urlsByItag,
    rawStreamingData: streamingData,
    videoDetails,
    authKey,
  };
  streamCache.set(cacheKey, entry);
  return entry;
}

export function isAllowedGoogleVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.googlevideo.com') || host === 'googlevideo.com';
  } catch {
    return false;
  }
}

async function fetchNextMetadata(
  videoId: string,
  session?: YouTubeAuthSession | null
): Promise<{
  title?: string;
  channel?: string;
  viewsText?: string;
  uploaded?: string;
  visitorData?: string;
  likesText: string;
  subscriberCountText: string;
  description: string;
  related: VideoItem[];
  comments: CommentItem[];
  channelAvatar?: string;
}> {
  try {
    const data = await innertubePost('next', { videoId }, { session });
    const visitorData =
      typeof (data.responseContext as { visitorData?: string } | undefined)?.visitorData === 'string'
        ? (data.responseContext as { visitorData: string }).visitorData
        : undefined;

    const related: VideoItem[] = [];
    const seen = new Set<string>([videoId]);
    walkRenderers(
      (data.contents as Record<string, unknown>)?.twoColumnWatchNextResults,
      related,
      seen,
      14,
      false
    );

    let title: string | undefined;
    let channel: string | undefined;
    let viewsText: string | undefined;
    let uploaded: string | undefined;
    let likesText = '42K';
    let subscriberCountText = '1.2M subscribers';
    let description = '';
    let channelAvatar: string | undefined;

    const results = (
      (data.contents as Record<string, unknown>)?.twoColumnWatchNextResults as Record<string, unknown>
    )?.results as Record<string, unknown> | undefined;
    const primaryContents = (results?.results as Record<string, unknown>)?.contents as
      | Array<Record<string, unknown>>
      | undefined;

    if (Array.isArray(primaryContents)) {
      for (const item of primaryContents) {
        const primary = item.videoPrimaryInfoRenderer as Record<string, unknown> | undefined;
        if (primary) {
          const t = readText(primary.title);
          if (t) title = t;
          const v =
            readText(
              (
                primary.viewCount as
                  | { videoViewCountRenderer?: { viewCount?: unknown; shortViewCount?: unknown } }
                  | undefined
              )?.videoViewCountRenderer?.shortViewCount
            ) ||
            readText(
              (primary.viewCount as { videoViewCountRenderer?: { viewCount?: unknown } } | undefined)
                ?.videoViewCountRenderer?.viewCount
            );
          if (v) viewsText = v;
          const dt = readText(primary.dateText) || readText(primary.relativeDateText);
          if (dt) uploaded = dt;

          const buttons = (
            (primary.videoActions as Record<string, unknown>)?.menuRenderer as Record<string, unknown>
          )?.topLevelButtons as Array<Record<string, unknown>> | undefined;
          if (Array.isArray(buttons)) {
            for (const btn of buttons) {
              const seg = btn.segmentedLikeDislikeButtonViewModel as Record<string, unknown> | undefined;
              const likeTitle = (
                (
                  (seg?.likeButtonViewModel as Record<string, unknown>)?.likeButtonViewModel as Record<
                    string,
                    unknown
                  >
                )?.toggleButtonViewModel as Record<string, unknown>
              )?.toggleButtonViewModel as Record<string, unknown> | undefined;
              const txt = (
                (likeTitle?.defaultButtonViewModel as Record<string, unknown>)?.buttonViewModel as Record<
                  string,
                  unknown
                >
              )?.title;
              if (typeof txt === 'string' && txt.trim()) likesText = txt.trim();
            }
          }
        }
        const secondary = item.videoSecondaryInfoRenderer as Record<string, unknown> | undefined;
        if (secondary) {
          const owner = (secondary.owner as Record<string, unknown>)?.videoOwnerRenderer as
            | Record<string, unknown>
            | undefined;
          if (owner) {
            const ownerName = readText(owner.title);
            if (ownerName) channel = ownerName;
            const subTxt = readText(owner.subscriberCountText);
            if (subTxt) subscriberCountText = subTxt;
            const thumbs = (owner.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
            if (thumbs?.[0]?.url) channelAvatar = thumbs[0].url;
          }
          const descTxt = readText(secondary.attributedDescription) || readText(secondary.description);
          if (descTxt) description = descTxt;
        }
      }
    }

    const comments: CommentItem[] = [];
    const panels = Array.isArray(data.engagementPanels) ? data.engagementPanels : [];
    for (const p of panels) {
      const panel = (p as Record<string, unknown>).engagementPanelSectionListRenderer as
        | Record<string, unknown>
        | undefined;
      if (panel?.panelIdentifier === 'engagement-panel-comments-section') {
        const header = (panel.header as Record<string, unknown>)?.engagementPanelTitleHeaderRenderer as
          | Record<string, unknown>
          | undefined;
        const countTxt = readText(header?.contextualInfo);
        if (countTxt) {
          comments.push({
            id: `summary-${videoId}`,
            author: 'Community Discussion',
            text: `Live YouTube thread (${countTxt} comments). Join the conversation or post a local timestamp note above.`,
            published: 'Pinned',
            likes: countTxt,
          });
        }
      }
    }

    return {
      title,
      channel,
      viewsText,
      uploaded,
      visitorData,
      likesText,
      subscriberCountText,
      description,
      related,
      comments,
      channelAvatar,
    };
  } catch {
    return {
      likesText: '24K',
      subscriberCountText: '850K subscribers',
      description: '',
      related: FALLBACK_VIDEOS.filter((v) => v.id !== videoId).slice(0, 10),
      comments: [],
    };
  }
}

export async function fetchSponsorSegments(videoId: string): Promise<SponsorSegment[]> {
  if (!isValidYouTubeId(videoId)) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2800);
  try {
    const res = await fetch(
      `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=["sponsor","intro","outro","selfpromo"]`,
      { signal: controller.signal }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{ category?: string; segment?: [number, number] }>;
    if (!Array.isArray(json)) return [];
    return json
      .filter((s) => Array.isArray(s.segment) && s.segment.length === 2)
      .map((s) => ({
        category: s.category || 'sponsor',
        startSec: Number(s.segment![0]),
        endSec: Number(s.segment![1]),
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchVideoDetails(
  videoId: string,
  session?: YouTubeAuthSession | null
): Promise<VideoDetails> {
  if (!isValidYouTubeId(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }

  const [nextMeta, sponsorSegments] = await Promise.all([
    fetchNextMetadata(videoId, session),
    fetchSponsorSegments(videoId),
  ]);
  const streams = await resolveVideoStreams(videoId, nextMeta.visitorData, session);

  const vd = streams.videoDetails;
  const durationSec = Number(vd.lengthSeconds || 0);
  const views = Number(vd.viewCount || parseViewsCount(nextMeta.viewsText || ''));
  const thumbs = (vd.thumbnail as { thumbnails?: unknown[] } | undefined)?.thumbnails;

  const video: VideoItem = {
    id: videoId,
    title:
      (typeof vd.title === 'string' && vd.title.trim()) ||
      nextMeta.title ||
      'YouTube Video',
    channel:
      (typeof vd.author === 'string' && vd.author.trim()) ||
      nextMeta.channel ||
      'YouTube Creator',
    channelId: typeof vd.channelId === 'string' ? vd.channelId : undefined,
    thumbnail: bestThumbnail(thumbs, videoId),
    avatar: nextMeta.channelAvatar,
    durationSec,
    durationText: durationSec > 0 ? formatDuration(durationSec) : 'HD',
    views,
    viewsText: nextMeta.viewsText || (views > 0 ? formatViews(views) : ''),
    uploaded: nextMeta.uploaded || 'YouTube',
    isLive: Boolean(vd.isLiveContent),
    isShort: durationSec > 0 && durationSec <= 61,
  };

  const rawFormats = Array.isArray(streams.rawStreamingData.formats)
    ? (streams.rawStreamingData.formats as Array<Record<string, unknown>>)
    : [];
  const rawAdaptive = Array.isArray(streams.rawStreamingData.adaptiveFormats)
    ? (streams.rawStreamingData.adaptiveFormats as Array<Record<string, unknown>>)
    : [];

  const audioFormats: StreamFormat[] = [];
  for (const f of rawAdaptive) {
    const mimeType = typeof f.mimeType === 'string' ? f.mimeType : '';
    const url = typeof f.url === 'string' ? f.url : '';
    if (!mimeType.startsWith('audio/') || !isAllowedGoogleVideoUrl(url)) continue;
    const itag = Number(f.itag);
    const bitrate = Number(f.bitrate || 128000);
    const contentLength = Number(f.contentLength || Math.round((bitrate / 8) * Math.max(durationSec, 120)));
    const isM4a = mimeType.includes('mp4');
    audioFormats.push({
      itag,
      qualityLabel: `${Math.round(bitrate / 1000)} kbps`,
      tierLabel: isM4a ? 'HQ Audio' : 'Opus Audio',
      container: isM4a ? 'M4A' : 'WebM',
      mimeType,
      bitrate,
      contentLength,
      hasVideo: false,
      hasAudio: true,
      estimatedBytes: contentLength,
    });
  }
  audioFormats.sort((a, b) => {
    if (a.container === 'M4A' && b.container !== 'M4A') return -1;
    if (b.container === 'M4A' && a.container !== 'M4A') return 1;
    return b.bitrate - a.bitrate;
  });

  const bestAudio = audioFormats[0];

  const progressiveFormats: StreamFormat[] = [];
  for (const f of rawFormats) {
    const mimeType = typeof f.mimeType === 'string' ? f.mimeType : '';
    const url = typeof f.url === 'string' ? f.url : '';
    if (!isAllowedGoogleVideoUrl(url)) continue;
    const height = Number(f.height || 360);
    const bitrate = Number(f.bitrate || 600000);
    const contentLength = Number(f.contentLength || Math.round((bitrate / 8) * Math.max(durationSec, 120)));
    progressiveFormats.push({
      itag: Number(f.itag),
      qualityLabel: typeof f.qualityLabel === 'string' ? f.qualityLabel : `${height}p`,
      tierLabel: qualityTierLabel(height),
      container: mimeType.includes('webm') ? 'WebM' : 'MP4',
      mimeType,
      height,
      fps: Number(f.fps || 30),
      bitrate,
      contentLength,
      hasVideo: true,
      hasAudio: true,
      estimatedBytes: contentLength,
    });
  }

  const adaptiveVideoFormats: StreamFormat[] = [];
  for (const f of rawAdaptive) {
    const mimeType = typeof f.mimeType === 'string' ? f.mimeType : '';
    const url = typeof f.url === 'string' ? f.url : '';
    if (!mimeType.startsWith('video/') || !isAllowedGoogleVideoUrl(url)) continue;
    const height = Number(f.height || 0);
    if (height < 360) continue;
    const qualityLabel = typeof f.qualityLabel === 'string' ? f.qualityLabel : `${height}p`;
    const isHdr = qualityLabel.toUpperCase().includes('HDR') || mimeType.includes('vp9.2');
    const bitrate = Number(f.bitrate || 2000000);
    const contentLength = Number(f.contentLength || Math.round((bitrate / 8) * Math.max(durationSec, 120)));
    const container = mimeType.includes('mp4') ? 'MP4' : 'WebM';
    adaptiveVideoFormats.push({
      itag: Number(f.itag),
      qualityLabel: `${height}p`,
      tierLabel: qualityTierLabel(height, isHdr),
      container,
      mimeType,
      height,
      fps: Number(f.fps || 30),
      bitrate,
      contentLength,
      hasVideo: true,
      hasAudio: false,
      isHdr,
      audioItag: bestAudio?.itag,
      estimatedBytes: contentLength + (bestAudio?.contentLength || 0),
    });
  }

  let downloadFormats = deduplicateDownloadFormats([...adaptiveVideoFormats, ...progressiveFormats]);

  if (bestAudio) {
    downloadFormats.push({
      ...bestAudio,
      qualityLabel: 'Audio HQ',
      tierLabel: `${Math.round(bestAudio.bitrate / 1000)} kbps · audio only`,
    });
  }

  const bestPlayable =
    progressiveFormats.find((f) => f.container === 'MP4') ||
    progressiveFormats[0] ||
    downloadFormats.find((f) => f.height && f.height <= 1080 && f.container === 'MP4') ||
    downloadFormats[0];

  if (downloadFormats.length === 0) {
    downloadFormats = await fetchFallbackDownloadFormats(videoId, durationSec || 180);
  }

  return {
    video,
    description:
      nextMeta.description ||
      (typeof vd.shortDescription === 'string' ? vd.shortDescription : 'Watch ad-free in YTXTube.'),
    likesText: nextMeta.likesText,
    subscriberCountText: nextMeta.subscriberCountText,
    progressiveFormats,
    downloadFormats,
    audioFormats,
    related: nextMeta.related,
    comments: nextMeta.comments,
    sponsorSegments,
    playableStreamUrl: bestPlayable
      ? `/api/stream?videoId=${encodeURIComponent(videoId)}&itag=${bestPlayable.itag}`
      : undefined,
    audioStreamUrl: bestAudio
      ? `/api/stream?videoId=${encodeURIComponent(videoId)}&itag=${bestAudio.itag}`
      : undefined,
  };
}

async function fetchFallbackDownloadFormats(videoId: string, fallbackDurationSec: number): Promise<StreamFormat[]> {
  const results: StreamFormat[] = [];
  let durationSec = fallbackDurationSec;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch('https://www.clipto.com/api/youtube', {
      method: 'POST',
      headers: {
        'User-Agent': WEB_USER_AGENT,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${videoId}` }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      const json = (await res.json()) as {
        success?: boolean;
        duration?: number;
        medias?: Array<{
          itag?: number;
          quality?: string;
          ext?: string;
          type?: string;
          width?: number;
          height?: number;
          fps?: number;
          contentLength?: string | number;
          bitrate?: number;
        }>;
      };
      if (json.duration && Number(json.duration) > 0) durationSec = Number(json.duration);

      const medias = Array.isArray(json.medias) ? json.medias : [];
      const seenHeights = new Set<number>();
      let bestAudioBytes = Math.round(16_000 * Math.max(durationSec, 90));

      for (const m of medias) {
        if (m.type === 'audio' && Number(m.contentLength) > 0) {
          bestAudioBytes = Math.max(bestAudioBytes, Number(m.contentLength));
        }
      }

      for (const h of [1080, 720, 480, 360]) {
        const match =
          medias.find((m) => m.type === 'video' && Number(m.height) === h && m.ext === 'mp4') ||
          medias.find((m) => m.type === 'video' && Number(m.height) === h);
        if (match && !seenHeights.has(h)) {
          seenHeights.add(h);
          const rawLen = Number(match.contentLength || 0);
          const est =
            rawLen > 0
              ? rawLen + (h > 360 ? bestAudioBytes : 0)
              : Math.round((h >= 1080 ? 220_000 : h >= 720 ? 110_000 : h >= 480 ? 60_000 : 38_000) * Math.max(durationSec, 90));
          results.push({
            itag: Number(match.itag || h),
            qualityLabel: `${h}p`,
            tierLabel: qualityTierLabel(h),
            container: 'MP4',
            mimeType: 'video/mp4',
            height: h,
            fps: Number(match.fps || 30),
            bitrate: Number(match.bitrate || h * 1500),
            contentLength: est,
            hasVideo: true,
            hasAudio: true,
            estimatedBytes: est,
            needsClientExtractor: true,
          });
        }
      }

      if (results.length > 0) {
        results.push({
          itag: 140,
          qualityLabel: 'Audio HQ',
          tierLabel: '128 kbps · MP3 Audio',
          container: 'MP3',
          mimeType: 'audio/mpeg',
          bitrate: 128000,
          contentLength: bestAudioBytes,
          hasVideo: false,
          hasAudio: true,
          estimatedBytes: bestAudioBytes,
          needsClientExtractor: true,
        });
        return results;
      }
    }
  } catch {
    // Fall through to standard SaveTube quality ladder
  }

  const dur = Math.max(durationSec, 120);
  return [
    {
      itag: 137,
      qualityLabel: '1080p',
      tierLabel: 'Full HD',
      container: 'MP4',
      mimeType: 'video/mp4',
      height: 1080,
      fps: 30,
      bitrate: 2400000,
      contentLength: Math.round(240_000 * dur),
      hasVideo: true,
      hasAudio: true,
      estimatedBytes: Math.round(240_000 * dur),
      needsClientExtractor: true,
    },
    {
      itag: 136,
      qualityLabel: '720p',
      tierLabel: 'HD',
      container: 'MP4',
      mimeType: 'video/mp4',
      height: 720,
      fps: 30,
      bitrate: 1200000,
      contentLength: Math.round(120_000 * dur),
      hasVideo: true,
      hasAudio: true,
      estimatedBytes: Math.round(120_000 * dur),
      needsClientExtractor: true,
    },
    {
      itag: 135,
      qualityLabel: '480p',
      tierLabel: 'SD',
      container: 'MP4',
      mimeType: 'video/mp4',
      height: 480,
      fps: 30,
      bitrate: 650000,
      contentLength: Math.round(65_000 * dur),
      hasVideo: true,
      hasAudio: true,
      estimatedBytes: Math.round(65_000 * dur),
      needsClientExtractor: true,
    },
    {
      itag: 18,
      qualityLabel: '360p',
      tierLabel: 'Standard',
      container: 'MP4',
      mimeType: 'video/mp4',
      height: 360,
      fps: 30,
      bitrate: 400000,
      contentLength: Math.round(40_000 * dur),
      hasVideo: true,
      hasAudio: true,
      estimatedBytes: Math.round(40_000 * dur),
      needsClientExtractor: true,
    },
    {
      itag: 140,
      qualityLabel: 'Audio HQ',
      tierLabel: '128 kbps · MP3 Audio',
      container: 'MP3',
      mimeType: 'audio/mpeg',
      bitrate: 128000,
      contentLength: Math.round(16_000 * dur),
      hasVideo: false,
      hasAudio: true,
      estimatedBytes: Math.round(16_000 * dur),
      needsClientExtractor: true,
    },
  ];
}

export async function fetchSyncedLyrics(title: string, artist: string): Promise<LyricsResponse> {
  const cleanTitle = title
    .replace(/\(official.*?\)/gi, '')
    .replace(/\[official.*?\]/gi, '')
    .replace(/\(lyrics.*?\)/gi, '')
    .replace(/official\s+(music\s+)?video/gi, '')
    .replace(/ft\..*$/i, '')
    .replace(/feat\..*$/i, '')
    .replace(/\|.*$/, '')
    .trim();

  const cleanArtist = artist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  const queries = [`${cleanTitle} ${cleanArtist}`.trim(), cleanTitle].filter(Boolean);

  for (const q of queries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
        headers: { 'User-Agent': 'YTXTubeDesktop/2.2.0' },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const items = (await res.json()) as Array<{
        syncedLyrics?: string;
        plainLyrics?: string;
        trackName?: string;
        artistName?: string;
      }>;
      if (!Array.isArray(items) || items.length === 0) continue;

      const withSynced = items.find((i) => typeof i.syncedLyrics === 'string' && i.syncedLyrics.trim().length > 20);
      if (withSynced && withSynced.syncedLyrics) {
        const lines = parseLrcLyrics(withSynced.syncedLyrics);
        if (lines.length > 0) {
          return {
            synced: true,
            lines,
            plainText: withSynced.plainLyrics,
            source: 'LRCLIB Synced',
            trackName: withSynced.trackName,
            artistName: withSynced.artistName,
          };
        }
      }

      const withPlain = items.find((i) => typeof i.plainLyrics === 'string' && i.plainLyrics.trim().length > 20);
      if (withPlain && withPlain.plainLyrics) {
        const plainLines = withPlain.plainLyrics
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((text, idx) => ({ timeSec: idx * 4, text }));
        return {
          synced: false,
          lines: plainLines,
          plainText: withPlain.plainLyrics,
          source: 'LRCLIB',
          trackName: withPlain.trackName,
          artistName: withPlain.artistName,
        };
      }
    } catch {
      // Try next query
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    synced: false,
    lines: [],
    source: 'Unavailable',
  };
}

export const FALLBACK_VIDEOS: VideoItem[] = [
  {
    id: 'dQw4w9WgXcQ',
    title: 'Rick Astley - Never Gonna Give You Up (Official 4K Remaster)',
    channel: 'Rick Astley',
    channelId: 'UCuAXFkgsw1L7xaCfnd5JJOw',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    durationSec: 213,
    durationText: '3:33',
    views: 1_600_000_000,
    viewsText: '1.6B views',
    uploaded: '15 years ago',
    isMusic: true,
  },
  {
    id: 'LXb3EKWsInQ',
    title: 'COSTA RICA IN 4K 60fps HDR (ULTRA HD)',
    channel: 'Jacob + Katie Schwarz',
    channelId: 'UCU6cE7pdJPc6DU2jSrKEsdQ',
    thumbnail: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
    durationSec: 314,
    durationText: '5:14',
    views: 158_000_000,
    viewsText: '158M views',
    uploaded: '6 years ago',
  },
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K - Official Blender Open Movie',
    channel: 'Blender',
    channelId: 'UCSMOQeBJ2RAnuFungnQOxLg',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    durationSec: 635,
    durationText: '10:35',
    views: 34_000_000,
    viewsText: '34M views',
    uploaded: '9 years ago',
  },
];
