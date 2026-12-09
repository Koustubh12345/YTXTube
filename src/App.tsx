import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { DownloadQualityModal } from './components/DownloadQualityModal';
import { GlassNavBar } from './components/GlassNavBar';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { MusicView } from './components/MusicView';
import { SavedView } from './components/SavedView';
import { SettingsView } from './components/SettingsView';
import { ShortsView } from './components/ShortsView';
import { TopBar } from './components/TopBar';
import { WatchView } from './components/WatchView';
import { useYtxStorage } from './hooks/useLocalStore';
import {
  YTX_THEMES,
  type DownloadJob,
  type FeedCategory,
  type NavTab,
  type StreamFormat,
  type VideoDetails,
  type VideoItem,
} from './types';
import {
  prefetchAdFreeStream,
  resolveAdFreeDirectStream,
  resolveClientDownloadUrl,
  resolveInstantAdFreeStream,
  triggerBrowserDownload,
  warmMediaCdn,
} from './utils/clientDownloader';
import {
  recordDislikeInteraction,
  recordLikeInteraction,
  recordSearchInteraction,
  recordSubscribeInteraction,
  recordWatchInteraction,
} from './utils/recommendationEngine';
import { fetchLiveTotalVisits, recordOrFetchTotalVisits } from './utils/visitCounter';
import { buildCleanDownloadFilename, extractYouTubeId } from './utils/formatters';
import {
  fetchFeedVideos,
  fetchMusicFeed,
  fetchServerDownloadJobs,
  fetchShortsFeed,
  fetchVideoDetails,
  isStaticHostingMode,
} from './utils/ytxApi';
import { loadYouTubeIframeApi, type YTPlayerInstance } from './utils/ytIframeApi';

const CLIENT_DOWNLOADS_STORAGE_KEY = 'ytxtube_client_downloads_v1';

function loadSavedClientDownloads(): DownloadJob[] {
  try {
    const raw = window.localStorage.getItem(CLIENT_DOWNLOADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DownloadJob[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (j) =>
          j &&
          j.id &&
          j.status === 'completed' &&
          j.directUrl &&
          !j.directUrl.toLowerCase().includes('googlevideo.com')
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export default function App() {
  const storage = useYtxStorage();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [showSettings, setShowSettings] = useState(false);

  const [category, setCategory] = useState<FeedCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedVideos, setFeedVideos] = useState<VideoItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const feedRefreshNonceRef = useRef(Math.floor(Math.random() * 100000));
  const feedPageRef = useRef(0);
  const loadingMoreFeedRef = useRef(false);
  const needsPersonalizedRefreshRef = useRef(false);

  const [shorts, setShorts] = useState<VideoItem[]>([]);
  const [shortsSeed, setShortsSeed] = useState(0);
  const [shortsBatchKey, setShortsBatchKey] = useState(0);
  const [loadingShorts, setLoadingShorts] = useState(false);
  const [loadingMoreShorts, setLoadingMoreShorts] = useState(false);
  const loadingMoreShortsRef = useRef(false);
  const shortsPageRef = useRef(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicYtHostRef = useRef<HTMLDivElement | null>(null);
  const musicYtPlayerRef = useRef<YTPlayerInstance | null>(null);
  const musicEngineRef = useRef<'audio' | 'yt'>('audio');
  const handleNextMusicRef = useRef<() => void>(() => {});
  const [musicTracks, setMusicTracks] = useState<VideoItem[]>([]);
  const [loadingMusic, setLoadingMusic] = useState(false);
  const [musicTrack, setMusicTrack] = useState<VideoItem | null>(null);
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | undefined>(undefined);
  const [musicEngine, setMusicEngine] = useState<'audio' | 'yt'>('audio');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicTime, setMusicTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);

  const [activeWatchVideo, setActiveWatchVideo] = useState<VideoItem | null>(null);
  const [watchOpen, setWatchOpen] = useState(false);
  const [watchDetails, setWatchDetails] = useState<VideoDetails | null>(null);
  const [loadingWatch, setLoadingWatch] = useState(false);
  const [watchStreamUrl, setWatchStreamUrl] = useState<string | undefined>(undefined);
  const [watchResumeTime, setWatchResumeTime] = useState(0);
  const [loadingMiniStream, setLoadingMiniStream] = useState(false);
  const miniResolveIdRef = useRef<string | null>(null);
  const [videoPlayback, setVideoPlayback] = useState({ isPlaying: false, currentTime: 0, duration: 0 });

  const [downloadModalVideo, setDownloadModalVideo] = useState<VideoItem | null>(null);
  const [downloadFormats, setDownloadFormats] = useState<StreamFormat[]>([]);
  const [loadingFormats, setLoadingFormats] = useState(false);
  const [serverDownloadJobs, setServerDownloadJobs] = useState<DownloadJob[]>([]);
  const [clientDownloadJobs, setClientDownloadJobs] = useState<DownloadJob[]>(() => loadSavedClientDownloads());
  const [toast, setToast] = useState<string | null>(null);
  const [totalVisits, setTotalVisits] = useState<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  useEffect(() => {
    void recordOrFetchTotalVisits().then((count) => {
      if (count !== null) setTotalVisits(count);
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      void fetchLiveTotalVisits().then((count) => {
        if (count !== null) setTotalVisits(count);
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!showSettings) return;
    void fetchLiveTotalVisits().then((count) => {
      if (count !== null) setTotalVisits(count);
    });
  }, [showSettings]);

  useEffect(() => {
    try {
      const completed = clientDownloadJobs.filter((j) => j.status === 'completed' && j.directUrl);
      window.localStorage.setItem(CLIENT_DOWNLOADS_STORAGE_KEY, JSON.stringify(completed.slice(0, 30)));
    } catch {
      return;
    }
  }, [clientDownloadJobs]);

  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const prefersDark = mediaQuery ? mediaQuery.matches : true;
      const useDark =
        storage.settings.themeMode === 'dark' ||
        (storage.settings.themeMode === 'system' && prefersDark);
      root.classList.toggle('dark', useDark);
    };

    applyTheme();

    const palette = YTX_THEMES.find((t) => t.id === storage.settings.accentId) || YTX_THEMES[0];
    root.style.setProperty('--ytx-accent', palette.hex);
    root.style.setProperty('--ytx-accent-soft', `${palette.hex}26`);

    const blurPx =
      storage.settings.glassIntensity === 'subtle'
        ? '14px'
        : storage.settings.glassIntensity === 'balanced'
          ? '22px'
          : '28px';
    root.style.setProperty('--ytx-blur', blurPx);

    if (storage.settings.themeMode === 'system' && mediaQuery?.addEventListener) {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
  }, [storage.settings.themeMode, storage.settings.accentId, storage.settings.glassIntensity]);

  useEffect(() => {
    musicEngineRef.current = musicEngine;
    if (musicEngine !== 'yt' || !musicTrack) return;
    const id = window.setInterval(() => {
      const yt = musicYtPlayerRef.current;
      if (!yt) return;
      try {
        const t = yt.getCurrentTime?.() || 0;
        const d = yt.getDuration?.() || 0;
        if (Number.isFinite(t)) setMusicTime(t);
        if (d > 0 && Number.isFinite(d)) setMusicDuration(d);
      } catch {

      }
    }, 350);
    return () => window.clearInterval(id);
  }, [musicEngine, musicTrack]);

  useEffect(() => {
    return () => {
      try {
        musicYtPlayerRef.current?.destroy?.();
      } catch {

      }
      musicYtPlayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    warmMediaCdn();
  }, []);

  const loadFeed = useCallback(
    async (cat: FeedCategory, query: string, bumpNonce = false) => {
      if (bumpNonce) {
        feedRefreshNonceRef.current += 1;
      }
      feedPageRef.current = 0;
      setLoadingFeed(true);
      setFeedError(null);
      try {
        const items = await fetchFeedVideos(cat, query, {
          subscribedChannels: storage.subscriptions.map((s) => s.name),
          refreshNonce: feedRefreshNonceRef.current,
          appendPage: 0,
        });
        setFeedVideos(items);

        items.slice(0, 4).forEach((v) => {
          if (v.id) prefetchAdFreeStream(v.id, 360);
        });
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Failed to load videos');
      } finally {
        setLoadingFeed(false);
      }
    },
    [storage.subscriptions]
  );

  const handleLoadMoreFeed = useCallback(async () => {
    if (loadingMoreFeedRef.current || loadingFeed) return;
    loadingMoreFeedRef.current = true;
    setLoadingMoreFeed(true);
    try {
      const nextPage = feedPageRef.current + 1;
      feedPageRef.current = nextPage;
      const existingIds = feedVideos.map((v) => v.id);
      const more = await fetchFeedVideos(category, searchQuery, {
        subscribedChannels: storage.subscriptions.map((s) => s.name),
        refreshNonce: feedRefreshNonceRef.current,
        excludeIds: existingIds,
        appendPage: nextPage,
      });
      if (more.length > 0) {
        setFeedVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          const unique = more.filter((v) => !seen.has(v.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      }
    } catch {

    } finally {
      loadingMoreFeedRef.current = false;
      setLoadingMoreFeed(false);
    }
  }, [category, feedVideos, loadingFeed, searchQuery, storage.subscriptions]);

  useEffect(() => {
    void loadFeed(category, searchQuery, false);
  }, [category, searchQuery, loadFeed]);

  const loadShorts = useCallback(async (seed: number, resetBatch = true) => {
    setLoadingShorts(true);
    shortsPageRef.current = seed + 1;
    try {
      const items = await fetchShortsFeed(seed);
      setShorts(items);
      if (resetBatch) {
        setShortsBatchKey((k) => k + 1);
      }
      items.slice(0, 3).forEach((s) => {
        if (s.id) prefetchAdFreeStream(s.id, 360);
      });
    } catch {

    } finally {
      setLoadingShorts(false);
    }
  }, []);

  const handleLoadMoreShorts = useCallback(
    async (currentShort?: VideoItem) => {
      if (loadingMoreShortsRef.current || loadingShorts) return;
      loadingMoreShortsRef.current = true;
      setLoadingMoreShorts(true);
      try {
        const nextSeed = shortsPageRef.current;
        shortsPageRef.current += 1;
        const excludeIds = shorts.map((s) => s.id);
        const more = await fetchShortsFeed(nextSeed, {
          relatedTo: currentShort || shorts[shorts.length - 1] || null,
          excludeIds,
        });
        if (more.length > 0) {
          setShorts((prev) => {
            const seen = new Set(prev.map((s) => s.id));
            const unique = more.filter((s) => !seen.has(s.id));
            if (unique[0]?.id) prefetchAdFreeStream(unique[0].id, 360);
            return unique.length > 0 ? [...prev, ...unique] : prev;
          });
        }
      } catch {

      } finally {
        loadingMoreShortsRef.current = false;
        setLoadingMoreShorts(false);
      }
    },
    [loadingShorts, shorts]
  );

  useEffect(() => {
    if (activeTab === 'shorts' && shorts.length === 0) {
      void loadShorts(shortsSeed, true);
    }
  }, [activeTab, shorts.length, shortsSeed, loadShorts]);

  const loadMusic = useCallback(async (q = '') => {
    setLoadingMusic(true);
    try {
      const items = await fetchMusicFeed(q);
      setMusicTracks(items);
    } catch {

    } finally {
      setLoadingMusic(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'music' && musicTracks.length === 0) {
      void loadMusic('');
    }
  }, [activeTab, musicTracks.length, loadMusic]);

  const fetchServerDownloads = useCallback(async () => {
    try {
      const jobs = await fetchServerDownloadJobs();
      setServerDownloadJobs(jobs);
    } catch {

    }
  }, []);

  useEffect(() => {
    void fetchServerDownloads();
  }, [fetchServerDownloads]);

  const allDownloadJobs = useMemo(
    () => [...clientDownloadJobs, ...serverDownloadJobs].sort((a, b) => b.createdAt - a.createdAt),
    [clientDownloadJobs, serverDownloadJobs]
  );

  const activeServerDownloadsCount = useMemo(
    () => serverDownloadJobs.filter((j) => j.status !== 'completed' && j.status !== 'error').length,
    [serverDownloadJobs]
  );

  const activeDownloadsCount = useMemo(
    () => allDownloadJobs.filter((j) => j.status !== 'completed' && j.status !== 'error').length,
    [allDownloadJobs]
  );

  useEffect(() => {
    if (activeServerDownloadsCount === 0) return;
    const id = window.setInterval(() => {
      void fetchServerDownloads();
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeServerDownloadsCount, fetchServerDownloads]);

  const pauseAllMusic = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    try {
      musicYtPlayerRef.current?.pauseVideo?.();
    } catch {

    }
    setMusicPlaying(false);
  }, []);

  const resolveMiniPlayerStream = useCallback(async (video: VideoItem) => {
    miniResolveIdRef.current = video.id;
    setLoadingMiniStream(true);
    try {
      const res = await resolveInstantAdFreeStream(video.id, {
        preferredHeight: 480,
        durationSec: video.durationSec,
      });
      if (miniResolveIdRef.current === video.id && res?.downloadUrl) {
        setWatchStreamUrl(res.downloadUrl);
      }
    } catch {

    } finally {
      if (miniResolveIdRef.current === video.id) {
        setLoadingMiniStream(false);
      }
    }
  }, []);

  const openVideo = useCallback(
    async (video: VideoItem) => {
      pauseAllMusic();
      setShowSettings(false);
      const sameVideo = activeWatchVideo?.id === video.id;
      if (!sameVideo) {
        setWatchStreamUrl(undefined);
        setWatchResumeTime(0);
        setVideoPlayback({ isPlaying: true, currentTime: 0, duration: video.durationSec || 0 });
      }
      setActiveWatchVideo(video);
      setWatchOpen(true);
      setLoadingWatch(true);
      if (!sameVideo) {
        setWatchDetails(null);
      }
      storage.recordWatch(video);
      recordWatchInteraction(video, 3.8);
      needsPersonalizedRefreshRef.current = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const details = await fetchVideoDetails(video.id, video);
        setWatchDetails(details);
        if (details?.video?.title && details.video.title !== 'YouTube Video') {
          recordWatchInteraction(details.video, 1.5);
        }
      } catch {

      } finally {
        setLoadingWatch(false);
      }
    },
    [activeWatchVideo?.id, pauseAllMusic, storage]
  );

  const playNextVideoInMini = useCallback(async () => {
    const currentId = activeWatchVideo?.id;
    const relatedCandidate = (watchDetails?.related || []).find((v) => v.id !== currentId);
    let nextVideo = relatedCandidate;
    if (!nextVideo && feedVideos.length > 0) {
      const idx = feedVideos.findIndex((v) => v.id === currentId);
      nextVideo = feedVideos[(idx + 1) % feedVideos.length];
      if (nextVideo?.id === currentId) {
        nextVideo = feedVideos.find((v) => v.id !== currentId);
      }
    }
    if (!nextVideo) return;

    pauseAllMusic();
    setActiveWatchVideo(nextVideo);
    setWatchStreamUrl(undefined);
    setWatchResumeTime(0);
    setVideoPlayback({ isPlaying: true, currentTime: 0, duration: nextVideo.durationSec || 0 });
    storage.recordWatch(nextVideo);
    recordWatchInteraction(nextVideo, 3.2);
    needsPersonalizedRefreshRef.current = true;

    void resolveMiniPlayerStream(nextVideo);
    try {
      const details = await fetchVideoDetails(nextVideo.id, nextVideo);
      setWatchDetails(details);
    } catch {

    }
  }, [activeWatchVideo?.id, feedVideos, pauseAllMusic, resolveMiniPlayerStream, storage, watchDetails?.related]);

  const startMusicYtFallback = useCallback(
    async (videoId: string) => {
      setMusicEngine('yt');
      musicEngineRef.current = 'yt';
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }

      if (musicYtPlayerRef.current) {
        try {
          musicYtPlayerRef.current.loadVideoById(videoId);
          musicYtPlayerRef.current.playVideo();
          setMusicPlaying(true);
          return;
        } catch {

          try {
            musicYtPlayerRef.current.destroy();
          } catch {

          }
          musicYtPlayerRef.current = null;
        }
      }

      const YT = await loadYouTubeIframeApi();
      const host = musicYtHostRef.current;
      if (!host) return;
      host.innerHTML = '';
      const target = document.createElement('div');
      host.appendChild(target);

      musicYtPlayerRef.current = new YT.Player(target, {
        videoId,
        width: '1',
        height: '1',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            try {
              const d = ev.target.getDuration?.() || 0;
              if (d > 0) setMusicDuration(d);
              ev.target.playVideo();
            } catch {

            }
          },
          onStateChange: (ev) => {
            if (ev.data === 1) {
              setMusicPlaying(true);
            } else if (ev.data === 2) {
              setMusicPlaying(false);
            } else if (ev.data === 0) {
              if (storage.settings.autoplayEnabled) {
                handleNextMusicRef.current();
              } else {
                setMusicPlaying(false);
              }
            }
          },
        },
      });
    },
    [storage.settings.autoplayEnabled]
  );

  const playMusicTrack = useCallback(
    async (track: VideoItem, switchToMusicTab = true) => {
      setWatchOpen(false);
      setVideoPlayback((prev) => ({ ...prev, isPlaying: false }));
      setShowSettings(false);
      if (switchToMusicTab) setActiveTab('music');
      setMusicTrack(track);
      setMusicTime(0);
      setMusicDuration(track.durationSec || 0);
      storage.recordWatch({ ...track, isMusic: true });

      try {
        const details = await fetchVideoDetails(track.id, track);
        let stream = details?.audioStreamUrl || details?.playableStreamUrl;
        if (details?.video.durationSec) setMusicDuration(details.video.durationSec);

        if (!stream || stream.includes('googlevideo.com')) {
          const directAudio = await resolveAdFreeDirectStream(track.id, { isAudio: true });
          if (directAudio?.downloadUrl) {
            stream = directAudio.downloadUrl;
          }
        }

        if (audioRef.current && stream) {
          try {
            musicYtPlayerRef.current?.pauseVideo?.();
          } catch {

          }
          setMusicEngine('audio');
          musicEngineRef.current = 'audio';
          setMusicAudioUrl(stream);
          audioRef.current.src = stream;
          audioRef.current
            .play()
            .then(() => setMusicPlaying(true))
            .catch(() => {
              setMusicPlaying(false);
            });
        } else {
          setMusicAudioUrl(undefined);
          await startMusicYtFallback(track.id);
        }
      } catch {
        setMusicAudioUrl(undefined);
        await startMusicYtFallback(track.id);
      }
    },
    [startMusicYtFallback, storage]
  );

  const toggleMusicPlay = useCallback(() => {
    if (musicEngineRef.current === 'yt') {
      const yt = musicYtPlayerRef.current;
      if (!yt) {
        if (musicTrack) void startMusicYtFallback(musicTrack.id);
        return;
      }
      try {
        const state = yt.getPlayerState?.();
        if (state === 1) {
          yt.pauseVideo();
          setMusicPlaying(false);
        } else {
          yt.playVideo();
          setMusicPlaying(true);
        }
      } catch {

      }
      return;
    }

    const el = audioRef.current;
    if (!el || !musicAudioUrl) {
      if (musicTrack) void playMusicTrack(musicTrack, false);
      return;
    }
    if (el.paused) {
      el.play().then(() => setMusicPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setMusicPlaying(false);
    }
  }, [musicAudioUrl, musicTrack, playMusicTrack, startMusicYtFallback]);

  const seekMusic = useCallback((sec: number) => {
    setMusicTime(sec);
    if (musicEngineRef.current === 'yt') {
      try {
        musicYtPlayerRef.current?.seekTo(sec, true);
      } catch {

      }
    } else if (audioRef.current) {
      audioRef.current.currentTime = sec;
    }
  }, []);

  const handleNextMusic = useCallback(() => {
    if (musicTracks.length === 0) return;
    const idx = musicTrack ? musicTracks.findIndex((t) => t.id === musicTrack.id) : -1;
    const next = musicTracks[(idx + 1) % musicTracks.length];
    if (next) void playMusicTrack(next, false);
  }, [musicTrack, musicTracks, playMusicTrack]);

  useEffect(() => {
    handleNextMusicRef.current = handleNextMusic;
  }, [handleNextMusic]);

  const handlePrevMusic = useCallback(() => {
    if (musicTracks.length === 0) return;
    const idx = musicTrack ? musicTracks.findIndex((t) => t.id === musicTrack.id) : 0;
    const prev = musicTracks[(idx - 1 + musicTracks.length) % musicTracks.length];
    if (prev) void playMusicTrack(prev, false);
  }, [musicTrack, musicTracks, playMusicTrack]);

  const fetchFormatsForDownload = useCallback(
    async (video: VideoItem, forceReload = false) => {
      if (
        !forceReload &&
        watchDetails &&
        watchDetails.video.id === video.id &&
        watchDetails.downloadFormats.length > 0
      ) {
        setDownloadFormats(watchDetails.downloadFormats);
        setLoadingFormats(false);
        return;
      }
      setLoadingFormats(true);
      setDownloadFormats([]);
      try {
        const details = await fetchVideoDetails(video.id, video);
        setDownloadFormats(details.downloadFormats);
      } catch {
        setDownloadFormats([]);
      } finally {
        setLoadingFormats(false);
      }
    },
    [watchDetails]
  );

  const openDownloadModal = useCallback(
    async (video: VideoItem) => {
      setDownloadModalVideo(video);
      await fetchFormatsForDownload(video, false);
    },
    [fetchFormatsForDownload]
  );

  const runClientDownload = useCallback(
    async (video: VideoItem, format: StreamFormat) => {
      const jobId = `cdl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ext = format.hasVideo ? 'mp4' : 'mp3';
      const fileName = buildCleanDownloadFilename(video.title || video.id, ext);

      const initialJob: DownloadJob = {
        id: jobId,
        videoId: video.id,
        title: video.title,
        channel: video.channel,
        thumbnail: video.thumbnail,
        durationText: video.durationText,
        qualityLabel: format.qualityLabel,
        container: format.hasVideo ? 'MP4' : 'MP3',
        mediaType: format.hasVideo ? 'video' : 'music',
        status: 'fetching',
        progress: 12,
        downloadedBytes: 0,
        totalBytes: format.estimatedBytes,
        statusDetail: 'Connecting to media CDN...',
        fileName,
        createdAt: Date.now(),
      };

      setClientDownloadJobs((prev) => [initialJob, ...prev]);
      showToast(`Preparing ${format.qualityLabel} download · Check Saved tab`);

      try {
        const result = await resolveClientDownloadUrl(
          video.id,
          { isAudio: !format.hasVideo, height: format.height },
          (statusDetail, progress) => {
            setClientDownloadJobs((prev) =>
              prev.map((j) =>
                j.id === jobId
                  ? {
                      ...j,
                      status: progress >= 50 ? 'downloading' : 'fetching',
                      progress,
                      downloadedBytes: Math.round((format.estimatedBytes * progress) / 100),
                      statusDetail,
                    }
                  : j
              )
            );
          }
        );

        const resolvedTitle =
          video.title && video.title !== 'YouTube Video' && video.title !== 'Loading YouTube video...'
            ? video.title
            : result.title || video.title || video.id;
        const finalExt = result.container.toLowerCase();
        const finalQuality = result.qualityLabel || format.qualityLabel;
        const finalFileName = buildCleanDownloadFilename(resolvedTitle, finalExt);

        setClientDownloadJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  title: resolvedTitle,
                  qualityLabel: finalQuality,
                  status: 'completed',
                  progress: 100,
                  downloadedBytes: format.estimatedBytes,
                  statusDetail: `Ready (${result.source})`,
                  container: result.container,
                  fileName: finalFileName,
                  directUrl: result.downloadUrl,
                }
              : j
          )
        );

        triggerBrowserDownload(result.downloadUrl, finalFileName, {
          isStatic: isStaticHostingMode(),
        });
        showToast(`Download ready · ${finalFileName}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Download failed';
        setClientDownloadJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? { ...j, status: 'error', progress: 0, statusDetail: msg, error: msg }
              : j
          )
        );
        showToast('Download mirror busy — try another quality or retry');
      }
    },
    [showToast]
  );

  const handleStartDownload = useCallback(
    async (format: StreamFormat) => {
      if (!downloadModalVideo) return;
      const video = downloadModalVideo;
      recordWatchInteraction(video, 5);
      needsPersonalizedRefreshRef.current = true;

      if (format.needsClientExtractor || isStaticHostingMode()) {
        void runClientDownload(video, format);
        return;
      }

      try {
        const res = await fetch('/api/downloads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: video.id,
            title: video.title,
            channel: video.channel,
            thumbnail: video.thumbnail,
            durationText: video.durationText,
            itag: format.itag,
            audioItag: format.audioItag,
            qualityLabel: format.qualityLabel,
            container: format.container,
            estimatedBytes: format.estimatedBytes,
            mediaType: format.hasVideo ? 'video' : 'music',
          }),
        });
        if (res.ok) {
          await fetchServerDownloads();
          showToast(`Downloading ${format.qualityLabel} · Check Saved tab`);
          return;
        }
      } catch {

      }

      void runClientDownload(video, format);
    },
    [downloadModalVideo, fetchServerDownloads, runClientDownload, showToast]
  );

  const handleDeleteDownload = useCallback(
    async (jobId: string) => {
      if (clientDownloadJobs.some((j) => j.id === jobId)) {
        setClientDownloadJobs((prev) => prev.filter((j) => j.id !== jobId));
        return;
      }
      await fetch(`/api/downloads/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
      setServerDownloadJobs((prev) => prev.filter((j) => j.id !== jobId));
    },
    [clientDownloadJobs]
  );

  const handleSearchSubmit = useCallback(
    (q: string) => {
      const directId = extractYouTubeId(q);
      if (directId) {
        storage.addSearchQuery(q);
        void openVideo({
          id: directId,
          title: 'Loading YouTube video...',
          channel: 'YouTube',
          thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          durationSec: 0,
          durationText: '0:00',
          views: 0,
          viewsText: '',
          uploaded: '',
        });
        return;
      }
      if (q) {
        storage.addSearchQuery(q);
        recordSearchInteraction(q);
        needsPersonalizedRefreshRef.current = true;
      }
      setSearchQuery(q);
      setWatchOpen(false);
      setShowSettings(false);
      setActiveTab('home');
    },
    [openVideo, storage]
  );

  const handleSelectTab = (tab: NavTab) => {
    setShowSettings(false);
    setWatchOpen(false);
    setActiveTab(tab);
    if (tab === 'shorts' || tab === 'music') {
      setVideoPlayback((prev) => ({ ...prev, isPlaying: false }));
    }
    if (tab === 'home' && !searchQuery && needsPersonalizedRefreshRef.current) {
      needsPersonalizedRefreshRef.current = false;
      void loadFeed(category, '', true);
    }
  };

  const likedIds = useMemo(() => new Set(storage.likedVideos.map((v) => v.id)), [storage.likedVideos]);
  const dislikedIds = useMemo(() => new Set(storage.dislikedIds), [storage.dislikedIds]);
  const subscribedNames = useMemo(
    () => new Set(storage.subscriptions.map((s) => s.name.toLowerCase())),
    [storage.subscriptions]
  );
  const watchLaterIds = useMemo(() => {
    const wl = storage.playlists.find((p) => p.id === 'watch-later');
    return new Set(wl?.videoIds || []);
  }, [storage.playlists]);

  const showMusicMini = Boolean(musicTrack && (activeTab !== 'music' || showSettings || watchOpen));
  const showVideoMini = Boolean(
    activeWatchVideo && !watchOpen && !musicTrack && activeTab !== 'shorts'
  );
  const miniVideo = showMusicMini ? musicTrack : showVideoMini ? activeWatchVideo : null;
  const miniIsMusic = showMusicMini;
  const miniProgress = miniIsMusic
    ? musicDuration > 0
      ? musicTime / musicDuration
      : 0
    : videoPlayback.duration > 0
      ? videoPlayback.currentTime / videoPlayback.duration
      : 0;

  const hideTopBar = activeTab === 'shorts' && !showSettings && !watchOpen;

  return (
    <div className="min-h-screen bg-[var(--ytx-bg)] text-[var(--ytx-text)]">
      <LiquidGlassDefs />

      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          if (musicEngineRef.current !== 'audio') return;
          setMusicTime(e.currentTarget.currentTime);
          if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
            setMusicDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (musicEngineRef.current !== 'audio') return;
          if (storage.settings.autoplayEnabled) handleNextMusic();
          else setMusicPlaying(false);
        }}
        onPlay={() => {
          if (musicEngineRef.current === 'audio') setMusicPlaying(true);
        }}
        onPause={() => {
          if (musicEngineRef.current === 'audio') setMusicPlaying(false);
        }}
      />
      <div
        ref={musicYtHostRef}
        aria-hidden="true"
        className="pointer-events-none fixed -top-[9999px] -left-[9999px] h-px w-px opacity-0"
      />

      {!hideTopBar && (
        <TopBar
          searchQuery={searchQuery}
          searchHistory={storage.searchHistory}
          onSearchSubmit={handleSearchSubmit}
          onRemoveHistory={storage.removeSearchQuery}
          onLogoClick={() => {
            setSearchQuery('');
            setCategory('all');
            setWatchOpen(false);
            setShowSettings(false);
            setActiveTab('home');
          }}
          onOpenSettings={() => {
            setWatchOpen(false);
            setShowSettings((s) => !s);
          }}
          isSettingsOpen={showSettings}
        />
      )}

      <main>
        {showSettings ? (
          <SettingsView
            settings={storage.settings}
            totalVisits={totalVisits}
            historyCount={storage.history.length}
            likedCount={storage.likedVideos.length}
            downloadsCount={allDownloadJobs.length}
            onUpdateSettings={storage.updateSettings}
            onClearHistory={() => {
              storage.clearHistory();
              showToast('Watch history cleared');
            }}
            onClearSearchHistory={() => {
              storage.clearSearchHistory();
              showToast('Search history cleared');
            }}
            onBack={() => setShowSettings(false)}
          />
        ) : watchOpen && activeWatchVideo ? (
          <WatchView
            video={activeWatchVideo}
            details={watchDetails}
            isLoading={loadingWatch}
            settings={storage.settings}
            isLiked={likedIds.has(activeWatchVideo.id)}
            isDisliked={dislikedIds.has(activeWatchVideo.id)}
            isSubscribed={subscribedNames.has(
              (watchDetails?.video.channel || activeWatchVideo.channel).toLowerCase()
            )}
            isWatchLater={watchLaterIds.has(activeWatchVideo.id)}
            initialStreamUrl={watchStreamUrl}
            initialResumeTime={watchResumeTime}
            onStreamReady={(url) => {
              setWatchStreamUrl(url);
            }}
            onMinimize={(handoff) => {
              if (handoff.streamUrl) {
                setWatchStreamUrl(handoff.streamUrl);
              } else if (!watchStreamUrl && activeWatchVideo) {
                void resolveMiniPlayerStream(activeWatchVideo);
              }
              setVideoPlayback({
                isPlaying: handoff.isPlaying,
                currentTime: handoff.currentTime,
                duration: handoff.duration,
              });
              setWatchOpen(false);
            }}
            onSelectVideo={(v) => void openVideo(v)}
            onOpenDownload={() =>
              void openDownloadModal({
                ...activeWatchVideo,
                ...(watchDetails?.video || {}),
                title:
                  watchDetails?.video.title && watchDetails.video.title !== 'YouTube Video'
                    ? watchDetails.video.title
                    : activeWatchVideo.title,
                channel:
                  watchDetails?.video.channel &&
                  watchDetails.video.channel !== 'YouTube Creator' &&
                  watchDetails.video.channel !== 'YouTube'
                    ? watchDetails.video.channel
                    : activeWatchVideo.channel,
              })
            }
            onOpenInMusic={(v) => void playMusicTrack(v, true)}
            onToggleLike={() => {
              const target = watchDetails?.video || activeWatchVideo;
              const willLike = !likedIds.has(target.id);
              storage.toggleLike(target);
              recordLikeInteraction(target, willLike);
              needsPersonalizedRefreshRef.current = true;
            }}
            onToggleDislike={() => {
              const target = watchDetails?.video || activeWatchVideo;
              storage.toggleDislike(activeWatchVideo.id);
              if (!dislikedIds.has(activeWatchVideo.id)) {
                recordDislikeInteraction(target);
                needsPersonalizedRefreshRef.current = true;
              }
            }}
            onToggleSubscribe={() => {
              const chName = watchDetails?.video.channel || activeWatchVideo.channel;
              const willSub = !subscribedNames.has(chName.toLowerCase());
              storage.toggleSubscribe({
                id: watchDetails?.video.channelId || activeWatchVideo.channelId,
                name: chName,
                avatar: watchDetails?.video.avatar || activeWatchVideo.avatar,
                subscribersText: watchDetails?.subscriberCountText,
              });
              recordSubscribeInteraction(chName, willSub);
              needsPersonalizedRefreshRef.current = true;
            }}
            onToggleWatchLater={() => storage.toggleWatchLater(watchDetails?.video || activeWatchVideo)}
            onPlaybackSync={setVideoPlayback}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            videos={feedVideos}
            category={category}
            searchQuery={searchQuery}
            isLoading={loadingFeed}
            isLoadingMore={loadingMoreFeed}
            error={feedError}
            watchLaterIds={watchLaterIds}
            subscriptions={storage.subscriptions}
            onCategoryChange={(cat) => {
              setSearchQuery('');
              setCategory(cat);
            }}
            onSelectVideo={(v) => void openVideo(v)}
            onPlayAsMusic={(v) => void playMusicTrack(v, true)}
            onQuickDownload={(v) => void openDownloadModal(v)}
            onToggleWatchLater={(v) => {
              storage.toggleWatchLater(v);
              showToast(watchLaterIds.has(v.id) ? 'Removed from Watch Later' : 'Saved to Watch Later');
            }}
            onRefresh={() => void loadFeed(category, searchQuery, true)}
            onLoadMore={() => void handleLoadMoreFeed()}
            onClearSearch={() => setSearchQuery('')}
          />
        ) : activeTab === 'music' ? (
          <MusicView
            tracks={musicTracks}
            currentTrack={musicTrack}
            audioUrl={musicAudioUrl}
            isPlaying={musicPlaying}
            currentTime={musicTime}
            duration={musicDuration}
            isLoadingTracks={loadingMusic}
            likedIds={likedIds}
            onSearchMusic={(q) => void loadMusic(q)}
            onSelectTrack={(t) => void playMusicTrack(t, true)}
            onTogglePlay={toggleMusicPlay}
            onSeek={seekMusic}
            onNext={handleNextMusic}
            onPrev={handlePrevMusic}
            onToggleLike={(t) => storage.toggleLike(t)}
            onDownloadTrack={(t) => void openDownloadModal(t)}
          />
        ) : activeTab === 'shorts' ? (
          <ShortsView
            shorts={shorts}
            batchKey={shortsBatchKey}
            isLoading={loadingShorts}
            isLoadingMore={loadingMoreShorts}
            likedIds={likedIds}
            dislikedIds={dislikedIds}
            subscribedNames={subscribedNames}
            onRefreshBatch={() => {
              const nextSeed = shortsSeed + 1;
              setShortsSeed(nextSeed);
              void loadShorts(nextSeed, true);
            }}
            onLoadMoreShorts={(currentShort) => void handleLoadMoreShorts(currentShort)}
            onToggleLike={(v) => storage.toggleLike(v)}
            onToggleDislike={(id) => storage.toggleDislike(id)}
            onToggleSubscribe={(v) =>
              storage.toggleSubscribe({
                id: v.channelId,
                name: v.channel,
                avatar: v.avatar,
              })
            }
            onDownloadShort={(v) => void openDownloadModal(v)}
          />
        ) : activeTab === 'library' ? (
          <LibraryView
            history={storage.history}
            likedVideos={storage.likedVideos}
            subscriptions={storage.subscriptions}
            playlists={storage.playlists}
            onSelectVideo={(v) => void openVideo(v)}
            onClearHistory={() => {
              storage.clearHistory();
              showToast('Watch history cleared');
            }}
            onUnsubscribe={(sub) => storage.toggleSubscribe(sub)}
            onCreatePlaylist={(name) => {
              storage.createPlaylist(name);
              showToast(`Created playlist "${name}"`);
            }}
          />
        ) : (
          <SavedView
            jobs={allDownloadJobs}
            onDeleteJob={(id) => void handleDeleteDownload(id)}
            onGoExplore={() => setActiveTab('home')}
          />
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex flex-col items-center sm:bottom-4">
        <AnimatePresence>
          {miniVideo && (
            <MiniPlayerBar
              video={miniVideo}
              streamUrl={miniIsMusic ? undefined : watchStreamUrl}
              isLoadingStream={miniIsMusic ? false : loadingMiniStream}
              isPlaying={miniIsMusic ? musicPlaying : videoPlayback.isPlaying}
              currentTime={miniIsMusic ? musicTime : videoPlayback.currentTime}
              progress={miniProgress}
              styleMode={storage.settings.miniPlayerStyle}
              isMusicMode={miniIsMusic}
              onTogglePlay={(nextPlaying) => {
                if (miniIsMusic) {
                  toggleMusicPlay();
                } else {
                  const targetPlaying =
                    typeof nextPlaying === 'boolean' ? nextPlaying : !videoPlayback.isPlaying;
                  setVideoPlayback((prev) => ({ ...prev, isPlaying: targetPlaying }));
                  if (targetPlaying && !watchStreamUrl && activeWatchVideo) {
                    void resolveMiniPlayerStream(activeWatchVideo);
                  }
                }
              }}
              onNext={() => {
                if (miniIsMusic) {
                  handleNextMusic();
                } else {
                  void playNextVideoInMini();
                }
              }}
              onExpand={(liveTime) => {
                setShowSettings(false);
                if (miniIsMusic) {
                  setWatchOpen(false);
                  setActiveTab('music');
                } else {
                  if (typeof liveTime === 'number' && Number.isFinite(liveTime)) {
                    setWatchResumeTime(liveTime);
                  } else {
                    setWatchResumeTime(videoPlayback.currentTime);
                  }
                  setWatchOpen(true);
                }
              }}
              onClose={() => {
                if (miniIsMusic) {
                  pauseAllMusic();
                  setMusicTrack(null);
                } else {
                  setActiveWatchVideo(null);
                  setWatchStreamUrl(undefined);
                  setWatchOpen(false);
                  setVideoPlayback({ isPlaying: false, currentTime: 0, duration: 0 });
                }
              }}
              onVideoStateSync={(state) => {
                setVideoPlayback(state);
              }}
            />
          )}
        </AnimatePresence>

        <GlassNavBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          activeDownloadsCount={activeDownloadsCount}
        />
      </div>

      <AnimatePresence>
        {downloadModalVideo && (
          <DownloadQualityModal
            video={downloadModalVideo}
            formats={downloadFormats}
            isLoadingFormats={loadingFormats}
            onClose={() => setDownloadModalVideo(null)}
            onRetry={() => void fetchFormatsForDownload(downloadModalVideo, true)}
            onStartDownload={handleStartDownload}
          />
        )}
      </AnimatePresence>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="kyant-glass-dock fixed top-20 right-4 z-50 rounded-full px-4 py-2 text-xs font-semibold text-[var(--ytx-text)] sm:right-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
