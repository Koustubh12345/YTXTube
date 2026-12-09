import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AccountProfile,
  type LocalPlaylist,
  type SubscribedChannel,
  type UserSettings,
  type VideoItem,
} from '../types';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {

  }
}

export function useYtxStorage() {
  const [settings, setSettingsState] = useState<UserSettings>(() => {
    const v2 = readStorage<Partial<UserSettings> | null>('ytx_settings_v2', null);
    if (v2) {
      return { ...DEFAULT_SETTINGS, ...v2 };
    }
    const v1 = readStorage<Partial<UserSettings> | null>('ytx_settings_v1', null);
    if (v1) {
      return { ...DEFAULT_SETTINGS, ...v1, themeMode: 'system' };
    }
    return { ...DEFAULT_SETTINGS };
  });

  const [localProfile, setLocalProfile] = useState<AccountProfile | null>(() =>
    readStorage<AccountProfile | null>('ytx_local_profile_v1', null)
  );

  const [history, setHistory] = useState<VideoItem[]>(() => readStorage<VideoItem[]>('ytx_history_v1', []));
  const [likedVideos, setLikedVideos] = useState<VideoItem[]>(() => readStorage<VideoItem[]>('ytx_liked_v1', []));
  const [dislikedIds, setDislikedIds] = useState<string[]>(() => readStorage<string[]>('ytx_disliked_v1', []));
  const [subscriptions, setSubscriptions] = useState<SubscribedChannel[]>(() =>
    readStorage<SubscribedChannel[]>('ytx_subs_v1', [])
  );
  const [playlists, setPlaylists] = useState<LocalPlaylist[]>(() =>
    readStorage<LocalPlaylist[]>('ytx_playlists_v1', [
      {
        id: 'watch-later',
        name: 'Watch Later',
        videoIds: [],
        videos: [],
        createdAt: Date.now(),
      },
    ])
  );
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    readStorage<string[]>('ytx_search_history_v1', ['4K HDR OLED Demo', 'Lo-fi Synthwave Mix', 'Libianca People'])
  );

  useEffect(() => writeStorage('ytx_settings_v2', settings), [settings]);
  useEffect(() => writeStorage('ytx_local_profile_v1', localProfile), [localProfile]);
  useEffect(() => writeStorage('ytx_history_v1', history), [history]);
  useEffect(() => writeStorage('ytx_liked_v1', likedVideos), [likedVideos]);
  useEffect(() => writeStorage('ytx_disliked_v1', dislikedIds), [dislikedIds]);
  useEffect(() => writeStorage('ytx_subs_v1', subscriptions), [subscriptions]);
  useEffect(() => writeStorage('ytx_playlists_v1', playlists), [playlists]);
  useEffect(() => writeStorage('ytx_search_history_v1', searchHistory), [searchHistory]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettingsState((prev) => ({ ...prev, ...patch }));
  }, []);

  const recordWatch = useCallback((video: VideoItem) => {
    setHistory((prev) => [video, ...prev.filter((v) => v.id !== video.id)].slice(0, 80));
  }, []);

  const toggleLike = useCallback((video: VideoItem) => {
    setLikedVideos((prev) => {
      const exists = prev.some((v) => v.id === video.id);
      if (exists) return prev.filter((v) => v.id !== video.id);
      return [video, ...prev];
    });
    setDislikedIds((prev) => prev.filter((id) => id !== video.id));
  }, []);

  const toggleDislike = useCallback((videoId: string) => {
    setDislikedIds((prev) =>
      prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
    );
    setLikedVideos((prev) => prev.filter((v) => v.id !== videoId));
  }, []);

  const toggleSubscribe = useCallback((channel: { id?: string; name: string; avatar?: string; subscribersText?: string }) => {
    const channelId = channel.id || channel.name.toLowerCase().replace(/\s+/g, '-');
    setSubscriptions((prev) => {
      const exists = prev.some((s) => s.id === channelId || s.name.toLowerCase() === channel.name.toLowerCase());
      if (exists) {
        return prev.filter((s) => s.id !== channelId && s.name.toLowerCase() !== channel.name.toLowerCase());
      }
      return [
        {
          id: channelId,
          name: channel.name,
          avatar: channel.avatar,
          subscribersText: channel.subscribersText,
          subscribedAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, []);

  const mergeSubscriptions = useCallback((incoming: SubscribedChannel[]) => {
    if (!incoming.length) return;
    setSubscriptions((prev) => {
      const existingKeys = new Set(prev.map((s) => s.name.toLowerCase()));
      const additions = incoming.filter((s) => !existingKeys.has(s.name.toLowerCase()));
      return [...additions, ...prev];
    });
  }, []);

  const toggleWatchLater = useCallback((video: VideoItem) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== 'watch-later') return pl;
        const exists = pl.videoIds.includes(video.id);
        return exists
          ? {
              ...pl,
              videoIds: pl.videoIds.filter((id) => id !== video.id),
              videos: pl.videos.filter((v) => v.id !== video.id),
            }
          : {
              ...pl,
              videoIds: [video.id, ...pl.videoIds],
              videos: [video, ...pl.videos],
            };
      })
    );
  }, []);

  const createPlaylist = useCallback((name: string, initialVideo?: VideoItem) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newPl: LocalPlaylist = {
      id: `pl-${Date.now()}`,
      name: trimmed,
      videoIds: initialVideo ? [initialVideo.id] : [],
      videos: initialVideo ? [initialVideo] : [],
      createdAt: Date.now(),
    };
    setPlaylists((prev) => [...prev, newPl]);
  }, []);

  const addSearchQuery = useCallback((q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearchHistory((prev) => [trimmed, ...prev.filter((x) => x.toLowerCase() !== trimmed.toLowerCase())].slice(0, 10));
  }, []);

  const removeSearchQuery = useCallback((q: string) => {
    setSearchHistory((prev) => prev.filter((x) => x !== q));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
  }, []);

  return {
    settings,
    updateSettings,
    localProfile,
    setLocalProfile,
    history,
    recordWatch,
    clearHistory,
    likedVideos,
    dislikedIds,
    toggleLike,
    toggleDislike,
    subscriptions,
    toggleSubscribe,
    mergeSubscriptions,
    playlists,
    toggleWatchLater,
    createPlaylist,
    searchHistory,
    addSearchQuery,
    removeSearchQuery,
    clearSearchHistory,
  };
}
