import type { FeedCategory, VideoItem } from '../types';

const PROFILE_STORAGE_KEY = 'ytxtube_algo_profile_v1';

export interface TastePillar {
  id: string;
  homeQueries: string[];
  shortsQueries: string[];
}

export const TASTE_PILLARS: TastePillar[] = [
  {
    id: 'tech',
    homeQueries: ['tech review smartphones gadgets 2026', 'ai engineering coding explained', 'future technology documentary'],
    shortsQueries: ['#shorts tech', '#shorts gadgets'],
  },
  {
    id: 'gaming',
    homeQueries: ['gaming gameplay 4k highlights', 'minecraft gta open world gameplay', 'esports pro gaming moments'],
    shortsQueries: ['#shorts gaming', '#shorts challenge'],
  },
  {
    id: 'music',
    homeQueries: ['official music video top hits', 'live concert acoustic session', 'hip hop pop indie music video'],
    shortsQueries: ['#shorts music', '#shorts trending'],
  },
  {
    id: 'science',
    homeQueries: ['space physics documentary 4k', 'veritasium kurzgesagt science explained', 'mind blowing engineering'],
    shortsQueries: ['#shorts space', '#shorts science'],
  },
  {
    id: 'cinema',
    homeQueries: ['official movie trailer 4k 2026', 'sci fi short film 4k', 'filmmaking vfx breakdown'],
    shortsQueries: ['#shorts magic', '#shorts trending'],
  },
  {
    id: 'sports',
    homeQueries: ['football cricket basketball highlights', 'formula 1 racing best moments', 'extreme sports red bull 4k'],
    shortsQueries: ['#shorts challenge', '#shorts trending'],
  },
  {
    id: 'food',
    homeQueries: ['street food chef cooking 4k', 'gordon ramsay cooking recipe', 'japanese ramen dessert cooking'],
    shortsQueries: ['#shorts food', '#shorts nature'],
  },
  {
    id: 'cars',
    homeQueries: ['supercar review hypercar 4k', 'car restoration custom build', 'electric car vs supercar drag race'],
    shortsQueries: ['#shorts cars', '#shorts tech'],
  },
  {
    id: 'nature',
    homeQueries: ['planet earth wildlife 4k hdr', 'travel vlog japan switzerland 4k', 'deep ocean documentary 4k'],
    shortsQueries: ['#shorts nature', '#shorts space'],
  },
  {
    id: 'comedy',
    homeQueries: ['stand up comedy funniest moments', 'sketch comedy viral funny', 'podcast hilarious clips'],
    shortsQueries: ['#shorts funny', '#shorts magic'],
  },
  {
    id: 'anime',
    homeQueries: ['anime opening best fights 4k', '3d animation blender short film', 'japanese art digital painting'],
    shortsQueries: ['#shorts magic', '#shorts music'],
  },
  {
    id: 'fitness',
    homeQueries: ['calisthenics workout transformation', 'boxing mma training highlights', 'productivity habits documentary'],
    shortsQueries: ['#shorts challenge', '#shorts nature'],
  },
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are', 'was',
  'were', 'what', 'when', 'where', 'how', 'why', 'who', 'all', 'new', 'best', 'top',
  'official', 'video', 'full', 'hd', '4k', 'uhd', 'hdr', '60fps', '2024', '2025',
  '2026', '2027', 'part', 'episode', 'live', 'watch', 'youtube', 'shorts', 'short',
  'viral', 'trending', 'ft', 'feat', 'vs', 'in', 'on', 'of', 'to', 'at', 'by', 'is',
  'it', 'my', 'me', 'we', 'you', 'our', 'his', 'her', 'its', 'out', 'off', 'one',
  'two', 'first', 'most', 'more', 'very', 'just', 'like', 'into', 'over', 'after',
  'about', 'ultra', 'clip', 'clips', 'movie', 'videos',
]);

export interface RecommendationProfile {
  visitorSeed: number;
  starterPillars: string[];
  topicScores: Record<string, number>;
  channelScores: Record<string, number>;
  recentSearches: string[];
  watchedIds: string[];
  dislikedIds: string[];
  totalInteractions: number;
  updatedAt: number;
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function extractKeywords(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && w.length <= 24 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  return Array.from(new Set(cleaned)).slice(0, 8);
}

export function createFreshProfile(seedOverride?: number): RecommendationProfile {
  const seed =
    typeof seedOverride === 'number' && Number.isFinite(seedOverride)
      ? Math.abs(Math.floor(seedOverride))
      : Math.floor(Math.random() * 1_000_000_000) + 1;

  const pool = [...TASTE_PILLARS];
  const chosen: string[] = [];
  let state = seed || 1337;
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const idx = state % pool.length;
    chosen.push(pool[idx].id);
    pool.splice(idx, 1);
  }

  return {
    visitorSeed: seed,
    starterPillars: chosen,
    topicScores: {},
    channelScores: {},
    recentSearches: [],
    watchedIds: [],
    dislikedIds: [],
    totalInteractions: 0,
    updatedAt: Date.now(),
  };
}

export function loadRecommendationProfile(): RecommendationProfile {
  if (typeof window === 'undefined') return createFreshProfile(42);
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RecommendationProfile>;
      if (parsed && typeof parsed.visitorSeed === 'number' && Array.isArray(parsed.starterPillars)) {
        return {
          visitorSeed: parsed.visitorSeed,
          starterPillars: parsed.starterPillars.length > 0 ? parsed.starterPillars : ['tech', 'music', 'science'],
          topicScores: parsed.topicScores || {},
          channelScores: parsed.channelScores || {},
          recentSearches: Array.isArray(parsed.recentSearches) ? parsed.recentSearches : [],
          watchedIds: Array.isArray(parsed.watchedIds) ? parsed.watchedIds : [],
          dislikedIds: Array.isArray(parsed.dislikedIds) ? parsed.dislikedIds : [],
          totalInteractions: parsed.totalInteractions || 0,
          updatedAt: parsed.updatedAt || Date.now(),
        };
      }
    }
  } catch {

  }

  const fresh = createFreshProfile();
  saveRecommendationProfile(fresh);
  return fresh;
}

export function saveRecommendationProfile(profile: RecommendationProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {

  }
}

function decayMap(map: Record<string, number>, factor = 0.96, maxKeys = 60): Record<string, number> {
  const entries = Object.entries(map)
    .map(([k, v]) => [k, Number((v * factor).toFixed(3))] as const)
    .filter(([, v]) => Math.abs(v) >= 0.15)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, maxKeys);
  return Object.fromEntries(entries);
}

export function applyVideoSignal(
  profile: RecommendationProfile,
  video: Pick<VideoItem, 'id' | 'title' | 'channel'>,
  weight: number,
  options: { markWatched?: boolean; markDisliked?: boolean } = {}
): RecommendationProfile {
  const topicScores = decayMap(profile.topicScores, 0.97, 64);
  const channelScores = decayMap(profile.channelScores, 0.97, 48);

  const keywords = extractKeywords(video.title);
  for (const kw of keywords) {
    topicScores[kw] = Number(((topicScores[kw] || 0) + weight).toFixed(3));
  }

  const chKey = (video.channel || '').trim().toLowerCase();
  if (chKey && chKey !== 'youtube' && chKey !== 'youtube creator') {
    channelScores[chKey] = Number(((channelScores[chKey] || 0) + weight * 1.4).toFixed(3));
  }

  const watchedIds = options.markWatched
    ? [video.id, ...profile.watchedIds.filter((id) => id !== video.id)].slice(0, 140)
    : profile.watchedIds;

  const dislikedIds = options.markDisliked
    ? [video.id, ...profile.dislikedIds.filter((id) => id !== video.id)].slice(0, 100)
    : profile.dislikedIds.filter((id) => !(weight > 0 && id === video.id));

  return {
    ...profile,
    topicScores,
    channelScores,
    watchedIds,
    dislikedIds,
    totalInteractions: profile.totalInteractions + 1,
    updatedAt: Date.now(),
  };
}

export function applySearchSignal(profile: RecommendationProfile, rawQuery: string): RecommendationProfile {
  const q = rawQuery.trim();
  if (!q || q.length < 2 || q.startsWith('http')) return profile;

  const topicScores = decayMap(profile.topicScores, 0.97, 64);
  const keywords = extractKeywords(q);
  for (const kw of keywords) {
    topicScores[kw] = Number(((topicScores[kw] || 0) + 5.5).toFixed(3));
  }

  const recentSearches = [q, ...profile.recentSearches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(
    0,
    12
  );

  return {
    ...profile,
    topicScores,
    recentSearches,
    totalInteractions: profile.totalInteractions + 1,
    updatedAt: Date.now(),
  };
}

export function recordWatchInteraction(video: Pick<VideoItem, 'id' | 'title' | 'channel'>, weight = 3.5): void {
  const next = applyVideoSignal(loadRecommendationProfile(), video, weight, { markWatched: true });
  saveRecommendationProfile(next);
}

export function recordLikeInteraction(video: Pick<VideoItem, 'id' | 'title' | 'channel'>, liked: boolean): void {
  const next = applyVideoSignal(loadRecommendationProfile(), video, liked ? 5.5 : -2);
  saveRecommendationProfile(next);
}

export function recordDislikeInteraction(video: Pick<VideoItem, 'id' | 'title' | 'channel'>): void {
  const next = applyVideoSignal(loadRecommendationProfile(), video, -7.5, { markDisliked: true });
  saveRecommendationProfile(next);
}

export function recordSubscribeInteraction(channel: string, subscribed: boolean): void {
  const profile = loadRecommendationProfile();
  const chKey = channel.trim().toLowerCase();
  if (!chKey) return;
  const channelScores = { ...profile.channelScores };
  channelScores[chKey] = Number(((channelScores[chKey] || 0) + (subscribed ? 8 : -5)).toFixed(3));
  saveRecommendationProfile({
    ...profile,
    channelScores,
    totalInteractions: profile.totalInteractions + 1,
    updatedAt: Date.now(),
  });
}

export function recordSearchInteraction(query: string): void {
  const next = applySearchSignal(loadRecommendationProfile(), query);
  saveRecommendationProfile(next);
}

export function buildPersonalizedHomeQueries(
  category: FeedCategory,
  profile: RecommendationProfile,
  refreshNonce = 0
): string[] {
  const seedOffset = (profile.visitorSeed + refreshNonce * 7) >>> 0;

  const categoryPools: Record<Exclude<FeedCategory, 'all'>, string[]> = {
    today: ['new viral videos today', 'trending tech music cinema', 'popular creators new upload'],
    videos: ['documentary 4k cinema', 'deep dive video essay', 'science engineering explained'],
    music: ['official music video hits', 'live acoustic performance', 'pop hip hop electronic music'],
    gaming: ['gaming gameplay 4k highlights', 'open world gaming review', 'esports pro plays'],
    tech: ['smartphone laptop review 2026', 'ai hardware tech breakdown', 'coding setup gadgets'],
    subscribed: ['popular creators documentary', 'tech science entertainment', 'featured creator channel'],
  };

  if (category !== 'all') {
    const pool = categoryPools[category];
    const primary = pool[seedOffset % pool.length];
    const secondary = pool[(seedOffset + 1) % pool.length];
    const topChannel = Object.entries(profile.channelScores)
      .filter(([, s]) => s > 2)
      .sort((a, b) => b[1] - a[1])[0]?.[0];

    if (category === 'subscribed' && topChannel) {
      return [topChannel, primary];
    }
    return [primary, secondary];
  }

  const queries: string[] = [];

  const topChannels = Object.entries(profile.channelScores)
    .filter(([, score]) => score >= 2.5)
    .sort((a, b) => b[1] - a[1])
    .map(([ch]) => ch);

  const topTopics = Object.entries(profile.topicScores)
    .filter(([, score]) => score >= 2.2)
    .sort((a, b) => b[1] - a[1])
    .map(([kw]) => kw);

  if (profile.recentSearches.length > 0) {
    const searchPick = profile.recentSearches[refreshNonce % Math.min(3, profile.recentSearches.length)];
    queries.push(searchPick);
  }

  if (topChannels.length > 0 && queries.length < 2) {
    const ch = topChannels[refreshNonce % Math.min(3, topChannels.length)];
    queries.push(`${ch} videos`);
  }

  if (topTopics.length >= 2 && queries.length < 3) {
    const idx = (refreshNonce * 2) % Math.min(6, topTopics.length);
    const pair = [topTopics[idx], topTopics[(idx + 1) % topTopics.length]].filter(Boolean).join(' ');
    if (pair) queries.push(pair);
  }

  for (let i = 0; i < profile.starterPillars.length && queries.length < 3; i++) {
    const pillarId = profile.starterPillars[(i + refreshNonce) % profile.starterPillars.length];
    const pillar = TASTE_PILLARS.find((p) => p.id === pillarId) || TASTE_PILLARS[seedOffset % TASTE_PILLARS.length];
    const q = pillar.homeQueries[(seedOffset + i) % pillar.homeQueries.length];
    if (!queries.includes(q)) queries.push(q);
  }

  const discoveryPillar = TASTE_PILLARS[(seedOffset + 5) % TASTE_PILLARS.length];
  const discoveryQuery = discoveryPillar.homeQueries[seedOffset % discoveryPillar.homeQueries.length];
  if (!queries.includes(discoveryQuery) && queries.length < 4) {
    queries.push(discoveryQuery);
  }

  return queries.slice(0, 3);
}

export function buildPersonalizedShortsQueries(
  profile: RecommendationProfile,
  batchSeed = 0
): string[] {
  const highYieldBase = [
    '#shorts tech',
    '#shorts space',
    '#shorts magic',
    '#shorts nature',
    '#shorts music',
    '#shorts challenge',
    '#shorts science',
    '#shorts food',
    '#shorts cars',
    '#shorts trending',
  ];

  const queries: string[] = [];

  const topTopics = Object.entries(profile.topicScores)
    .filter(([, score]) => score >= 2.5)
    .sort((a, b) => b[1] - a[1])
    .map(([kw]) => kw);

  if (topTopics.length > 0) {
    const topic = topTopics[batchSeed % Math.min(4, topTopics.length)];
    queries.push(`#shorts ${topic}`);
  }

  const start = (profile.visitorSeed + batchSeed * 3) % highYieldBase.length;
  for (let i = 0; queries.length < 4 && i < highYieldBase.length; i++) {
    const candidate = highYieldBase[(start + i * 2) % highYieldBase.length];
    if (!queries.includes(candidate)) {
      queries.push(candidate);
    }
  }

  return queries;
}

export function rankAndDiversifyFeed(
  candidates: VideoItem[],
  profile: RecommendationProfile,
  options: {
    subscribedChannels?: string[];
    excludeIds?: string[];
    refreshNonce?: number;
  } = {}
): VideoItem[] {
  const dislikedSet = new Set(profile.dislikedIds);
  const watchedSet = new Set(profile.watchedIds);
  const excludeSet = new Set(options.excludeIds || []);
  const subSet = new Set((options.subscribedChannels || []).map((c) => c.toLowerCase()));
  const nonce = options.refreshNonce || 0;

  const seenIds = new Set<string>();
  const scored: Array<{ video: VideoItem; score: number }> = [];

  for (const video of candidates) {
    if (!video || !video.id || seenIds.has(video.id)) continue;
    seenIds.add(video.id);
    if (dislikedSet.has(video.id) || excludeSet.has(video.id)) continue;

    let score = 0;
    const chKey = (video.channel || '').trim().toLowerCase();

    if (chKey && profile.channelScores[chKey]) {
      score += profile.channelScores[chKey] * 2.5;
    }
    if (chKey && subSet.has(chKey)) {
      score += 12;
    }

    const kws = extractKeywords(video.title);
    for (const kw of kws) {
      if (profile.topicScores[kw]) {
        score += profile.topicScores[kw] * 1.8;
      }
    }

    const views = Math.max(1, video.views || 1000);
    score += Math.min(8, Math.log10(views) * 0.9);

    const jitterHash = hashString(`${profile.visitorSeed}:${nonce}:${video.id}`) % 1000;
    score += (jitterHash / 1000) * 6.5;

    if (watchedSet.has(video.id)) {
      score -= 1000;
    }

    scored.push({ video, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const result: VideoItem[] = [];
  const deferred: VideoItem[] = [];
  let lastChannel = '';

  for (const entry of scored) {
    const ch = (entry.video.channel || '').trim().toLowerCase();
    if (ch && ch === lastChannel && result.length < 18) {
      deferred.push(entry.video);
    } else {
      result.push(entry.video);
      lastChannel = ch;
    }
  }

  return [...result, ...deferred];
}
