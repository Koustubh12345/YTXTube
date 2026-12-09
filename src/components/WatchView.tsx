import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Clock,
  Download,
  FastForward,
  Gauge,
  Loader2,
  Lock,
  Maximize,
  MessageSquare,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Scan,
  Settings,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CommentItem, UserSettings, VideoDetails, VideoItem } from '../types';
import {
  prefetchAdFreeStream,
  resolveAdFreeDirectStream,
  resolveInstantAdFreeStream,
} from '../utils/clientDownloader';
import { formatDuration } from '../utils/formatters';
import { fetchMoreRelatedVideos, fetchVideoComments } from '../utils/ytxApi';

interface WatchViewProps {
  video: VideoItem;
  details: VideoDetails | null;
  isLoading: boolean;
  settings: UserSettings;
  isLiked: boolean;
  isDisliked: boolean;
  isSubscribed: boolean;
  isWatchLater: boolean;
  initialStreamUrl?: string;
  initialResumeTime?: number;
  onMinimize: (handoff: {
    currentTime: number;
    duration: number;
    isPlaying: boolean;
    streamUrl?: string;
  }) => void;
  onStreamReady?: (url: string, quality: string) => void;
  onSelectVideo: (video: VideoItem) => void;
  onOpenDownload: () => void;
  onOpenInMusic: (video: VideoItem) => void;
  onToggleLike: () => void;
  onToggleDislike: () => void;
  onToggleSubscribe: () => void;
  onToggleWatchLater: () => void;
  onPlaybackSync: (state: { isPlaying: boolean; currentTime: number; duration: number }) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SLEEP_OPTIONS = [
  { label: 'Off', mins: 0 },
  { label: '15m', mins: 15 },
  { label: '30m', mins: 30 },
  { label: '60m', mins: 60 },
];
type AspectMode = 'fit' | 'fill' | 'stretch';

export function WatchView({
  video,
  details,
  isLoading,
  settings,
  isLiked,
  isDisliked,
  isSubscribed,
  isWatchLater,
  initialStreamUrl,
  initialResumeTime,
  onMinimize,
  onStreamReady,
  onSelectVideo,
  onOpenDownload,
  onOpenInMusic,
  onToggleLike,
  onToggleDislike,
  onToggleSubscribe,
  onToggleWatchLater,
  onPlaybackSync,
}: WatchViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const relatedSentinelRef = useRef<HTMLDivElement | null>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const prevSpeedRef = useRef<number>(settings.defaultSpeed || 1);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' }>({ time: 0, side: 'center' });

  const pendingResumeTimeRef = useRef<number | null>(
    initialResumeTime && initialResumeTime > 0 ? initialResumeTime : null
  );
  const stallTimerRef = useRef<number | null>(null);
  const [engine, setEngine] = useState<'loading' | 'native' | 'unavailable'>(
    initialStreamUrl ? 'native' : 'loading'
  );
  const [retryTick, setRetryTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialResumeTime || 0);
  const [duration, setDuration] = useState(video.durationSec || 0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(settings.defaultSpeed || 1);
  const [isHolding2x, setIsHolding2x] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [aspectMode, setAspectMode] = useState<AspectMode>('fit');
  const [aspectToast, setAspectToast] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [showUnlockHint, setShowUnlockHint] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [theaterMode, setTheaterMode] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; key: number } | null>(null);
  const [selectedStreamUrl, setSelectedStreamUrl] = useState<string | undefined>(initialStreamUrl);
  const [selectedQualityLabel, setSelectedQualityLabel] = useState<string>('HD');
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [sponsorSkippedNotice, setSponsorSkippedNotice] = useState<string | null>(null);
  const [extraComments, setExtraComments] = useState<CommentItem[]>([]);
  const [commentsNextPage, setCommentsNextPage] = useState<string | null>(null);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [extraRelated, setExtraRelated] = useState<VideoItem[]>([]);
  const [relatedPage, setRelatedPage] = useState(1);
  const [loadingMoreRelated, setLoadingMoreRelated] = useState(false);
  const loadingMoreRelatedRef = useRef(false);

  useEffect(() => {
    pendingResumeTimeRef.current =
      initialResumeTime && initialResumeTime > 0 ? initialResumeTime : null;
    setEngine(initialStreamUrl ? 'native' : 'loading');
    setSelectedStreamUrl(initialStreamUrl);
    setCurrentTime(initialResumeTime || 0);
    setDuration(video.durationSec || 0);
    setIsPlaying(false);
    setShowFullDesc(false);
    setExtraComments([]);
    setCommentsNextPage(null);
    setExtraRelated([]);
    setRelatedPage(1);
    loadingMoreRelatedRef.current = false;
    setShowSettingsSheet(false);
    setShowSpeedMenu(false);
    setShowQualityMenu(false);
    setIsLocked(false);
    setShowControls(true);
  }, [video.id, video.durationSec, initialStreamUrl, initialResumeTime]);

  useEffect(() => {
    if (details && details.video.id === video.id) {
      setCommentsNextPage(details.commentsNextPage ?? null);
    }
  }, [details, video.id]);

  useEffect(() => {
    let cancelled = false;

    const loadDirectAdFree = async () => {
      if (initialStreamUrl && retryTick === 0) {
        setSelectedStreamUrl(initialStreamUrl);
        setEngine('native');
        return;
      }

      if (details?.playableStreamUrl && !details.playableStreamUrl.includes('googlevideo.com')) {
        const firstProg = details.progressiveFormats[0];
        const qLabel = firstProg ? firstProg.qualityLabel : '720p';
        setSelectedStreamUrl(details.playableStreamUrl);
        setSelectedQualityLabel(qLabel);
        setEngine('native');
        onStreamReady?.(details.playableStreamUrl, qLabel);
        return;
      }

      setEngine('loading');
      const resolved = await resolveInstantAdFreeStream(video.id, {
        preferredHeight: 720,
        durationSec: video.durationSec,
        onHdUpgrade: (hd) => {
          if (cancelled || !hd.downloadUrl) return;
          const el = videoRef.current;
          if (el && el.currentTime > 0) {
            pendingResumeTimeRef.current = el.currentTime;
          }
          setSelectedStreamUrl(hd.downloadUrl);
          setSelectedQualityLabel(hd.qualityLabel || '720p');
          onStreamReady?.(hd.downloadUrl, hd.qualityLabel || '720p');
        },
      });
      if (cancelled) return;

      if (resolved?.downloadUrl) {
        const qLabel = resolved.qualityLabel || '720p';
        setSelectedStreamUrl(resolved.downloadUrl);
        setSelectedQualityLabel(qLabel);
        setEngine('native');
        onStreamReady?.(resolved.downloadUrl, qLabel);
      } else {
        setSelectedStreamUrl(undefined);
        setEngine('unavailable');
      }
    };

    void loadDirectAdFree();
    return () => {
      cancelled = true;
    };
  }, [details?.playableStreamUrl, details?.progressiveFormats, initialStreamUrl, onStreamReady, retryTick, video.durationSec, video.id]);

  useEffect(() => {
    if (engine !== 'native' || !selectedStreamUrl) return;
    if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);
    stallTimerRef.current = window.setTimeout(() => {
      const el = videoRef.current;
      if (!el || el.readyState >= 2 || el.currentTime > 0) return;
      const height = Number.parseInt(selectedQualityLabel, 10) || 0;
      const nextHeight =
        height >= 1080 || height === 0 ? 720 : height === 720 ? 480 : height === 480 ? 360 : 0;
      if (nextHeight === 0) {
        setEngine('unavailable');
        return;
      }
      void resolveAdFreeDirectStream(video.id, { isAudio: false, height: nextHeight }).then(
        (res) => {
          if (res?.downloadUrl) {
            setSelectedStreamUrl(res.downloadUrl);
            setSelectedQualityLabel(res.qualityLabel || `${nextHeight}p`);
            setEngine('native');
          } else {
            setEngine('unavailable');
          }
        }
      );
    }, 7000);
    return () => {
      if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);
    };
  }, [engine, selectedStreamUrl, selectedQualityLabel, video.id]);

  useEffect(() => {
    if (sleepMinutes <= 0) return;
    const id = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      setIsPlaying(false);
      setSleepMinutes(0);
    }, sleepMinutes * 60 * 1000);
    return () => window.clearTimeout(id);
  }, [sleepMinutes]);

  const scheduleHideControls = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    hideControlsTimer.current = window.setTimeout(() => {
      if (isPlaying && !showSpeedMenu && !showQualityMenu && !showSettingsSheet) {
        setShowControls(false);
      }
    }, 3200);
  }, [isPlaying, showSpeedMenu, showQualityMenu, showSettingsSheet]);

  useEffect(() => {
    return () => {
      if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const seekBy = useCallback(
    (delta: number, showVisualRipple = false) => {
      const el = videoRef.current;
      const total = duration || video.durationSec || 0;
      const base = el?.currentTime ?? currentTime;
      const next = Math.max(0, Math.min(total || base + Math.max(0, delta), base + delta));

      if (el) {
        el.currentTime = next;
      }
      setCurrentTime(next);
      if (showVisualRipple) {
        setSeekRipple({ side: delta < 0 ? 'left' : 'right', key: Date.now() });
        window.setTimeout(() => setSeekRipple(null), 650);
      }
      scheduleHideControls();
    },
    [currentTime, duration, scheduleHideControls, video.durationSec]
  );

  const toggleFullscreen = useCallback(() => {
    const container = playerContainerRef.current;
    if (!container) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      container.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const togglePiP = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture?.().catch(() => {});
    } else if ('requestPictureInPicture' in el) {
      el.requestPictureInPicture?.().catch(() => {});
    }
  }, []);

  const cycleAspectMode = useCallback(() => {
    setAspectMode((prev) => {
      const next: AspectMode = prev === 'fit' ? 'fill' : prev === 'fill' ? 'stretch' : 'fit';
      const label = next === 'fit' ? 'Aspect: Fit' : next === 'fill' ? 'Aspect: Zoom Fill' : 'Aspect: Stretch';
      setAspectToast(label);
      window.setTimeout(() => setAspectToast((cur) => (cur === label ? null : cur)), 1500);
      return next;
    });
  }, []);

  const applySpeed = useCallback((nextSpeed: number) => {
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10, true);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10, true);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setTheaterMode((t) => !t);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsMuted((m) => {
          const nextM = !m;
          if (videoRef.current) videoRef.current.muted = nextM;
          return nextM;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seekBy, toggleFullscreen, togglePlay]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || engine === 'loading') return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    prevSpeedRef.current = speed;
    holdTimerRef.current = window.setTimeout(() => {
      applySpeed(2);
      setIsHolding2x(true);
    }, 420);
  };

  const handleStagePointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHolding2x) {
      applySpeed(prevSpeedRef.current);
      setIsHolding2x(false);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    if (isLocked) {
      setShowUnlockHint(true);
      window.setTimeout(() => setShowUnlockHint(false), 2600);
      return;
    }
    if (isHolding2x) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const side: 'left' | 'center' | 'right' = relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';
    const now = Date.now();

    if (now - lastTapRef.current.time < 300 && lastTapRef.current.side === side) {
      lastTapRef.current.time = 0;
      if (side === 'left') seekBy(-10, true);
      else if (side === 'right') seekBy(10, true);
      else toggleFullscreen();
      return;
    }

    lastTapRef.current = { time: now, side };

    if (showControls) {
      setShowControls(false);
    } else {
      scheduleHideControls();
    }
  };

  const handleNativeTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const ct = el.currentTime;
    const dur = el.duration || duration || video.durationSec || 0;
    setCurrentTime(ct);
    if (dur > 0) setDuration(dur);

    if (settings.sponsorBlockEnabled && details?.sponsorSegments?.length) {
      const hit = details.sponsorSegments.find((s) => ct >= s.startSec && ct < s.endSec - 0.8);
      if (hit) {
        el.currentTime = hit.endSec;
        setSponsorSkippedNotice(`Skipped ${hit.category}`);
        window.setTimeout(() => setSponsorSkippedNotice(null), 2600);
      }
    }

    onPlaybackSync({ isPlaying: !el.paused, currentTime: ct, duration: dur });
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setCurrentTime(val);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
    }
  };

  const handleSpeedSelect = (s: number) => {
    setSpeed(s);
    applySpeed(s);
    setShowSpeedMenu(false);
  };

  const handleSelectDirectFormat = (itag: number, label: string) => {
    const time = currentTime;
    setSelectedStreamUrl(`/api/stream?videoId=${activeVideo.id}&itag=${itag}`);
    setSelectedQualityLabel(label);
    setEngine('native');
    setShowQualityMenu(false);
    setShowSettingsSheet(false);
    window.setTimeout(() => {
      if (videoRef.current) videoRef.current.currentTime = time;
    }, 250);
  };

  const handleSelectAdFreeQuality = async (height: number) => {
    const resumeAt = currentTime;
    setShowQualityMenu(false);
    setShowSettingsSheet(false);
    setEngine('loading');
    let resolved = await resolveAdFreeDirectStream(activeVideo.id, { isAudio: false, height });
    if (!resolved?.downloadUrl) {
      await new Promise((resolve) => {
        window.setTimeout(resolve, 1500);
      });
      resolved = await resolveAdFreeDirectStream(activeVideo.id, { isAudio: false, height });
    }
    if (resolved?.downloadUrl) {
      if (resumeAt > 1) pendingResumeTimeRef.current = resumeAt;
      setSelectedStreamUrl(resolved.downloadUrl);
      setSelectedQualityLabel(resolved.qualityLabel || `${height}p`);
      setEngine('native');
    } else {
      setEngine(selectedStreamUrl ? 'native' : 'unavailable');
    }
  };

  const handleLoadMoreComments = async () => {
    if (!commentsNextPage || loadingMoreComments) return;
    setLoadingMoreComments(true);
    try {
      const res = await fetchVideoComments(video.id, commentsNextPage);
      setExtraComments((prev) => {
        const seen = new Set([...(details?.comments || []).map((c) => c.id), ...prev.map((c) => c.id)]);
        const fresh = res.comments.filter((c) => !seen.has(c.id));
        return [...prev, ...fresh];
      });
      setCommentsNextPage(res.nextpage);
    } finally {
      setLoadingMoreComments(false);
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const activeVideo: VideoItem = {
    ...video,
    ...(details?.video || {}),
    title:
      details?.video.title && details.video.title !== 'YouTube Video'
        ? details.video.title
        : video.title,
    channel:
      details?.video.channel && details.video.channel !== 'YouTube Creator'
        ? details.video.channel
        : video.channel,
    viewsText: details?.video.viewsText || video.viewsText,
    uploaded:
      details?.video.uploaded && details.video.uploaded !== 'YouTube'
        ? details.video.uploaded
        : video.uploaded,
    avatar: details?.video.avatar || video.avatar,
    description: details?.description || video.description,
  };

  const baseRelated = details?.related || [];
  const relatedVideos = (() => {
    const seen = new Set<string>([activeVideo.id]);
    const list: VideoItem[] = [];
    for (const item of [...baseRelated, ...extraRelated]) {
      if (item && item.id && !seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  })();

  const loadMoreRelated = useCallback(async () => {
    if (loadingMoreRelatedRef.current) return;
    loadingMoreRelatedRef.current = true;
    setLoadingMoreRelated(true);
    try {
      const nextPage = relatedPage + 1;
      const excludeIds = [
        activeVideo.id,
        ...baseRelated.map((v) => v.id),
        ...extraRelated.map((v) => v.id),
      ];
      const more = await fetchMoreRelatedVideos(activeVideo, excludeIds, nextPage);
      if (more.length > 0) {
        setExtraRelated((prev) => {
          const seen = new Set([activeVideo.id, ...baseRelated.map((v) => v.id), ...prev.map((v) => v.id)]);
          return [...prev, ...more.filter((v) => !seen.has(v.id))];
        });
        setRelatedPage(nextPage);
      }
    } finally {
      loadingMoreRelatedRef.current = false;
      setLoadingMoreRelated(false);
    }
  }, [activeVideo, baseRelated, extraRelated, relatedPage]);

  useEffect(() => {
    const el = relatedSentinelRef.current;
    if (!el || isLoading || relatedVideos.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !loadingMoreRelatedRef.current) {
          void loadMoreRelated();
        }
      },
      { rootMargin: '500px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading, loadMoreRelated, relatedVideos.length]);

  const combinedComments = [...(details?.comments || []), ...extraComments];
  const totalCommentCount = details?.commentCount || combinedComments.length;
  const videoObjectClass =
    aspectMode === 'fill' ? 'object-cover scale-[1.14]' : aspectMode === 'stretch' ? 'object-fill' : 'object-contain';

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1440px] px-3 pt-3 pb-44 sm:px-5 sm:pt-4 lg:px-8"
    >
      <div
        className={`grid gap-6 ${
          theaterMode ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px]'
        }`}
      >

        <div className="min-w-0">

          <div className="relative">
            {settings.ambientGlowEnabled && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 -z-10 rounded-[32px] opacity-35 blur-3xl transition-opacity duration-500"
                style={{
                  backgroundImage: `url(${activeVideo.thumbnail})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
            )}

            <div
              ref={playerContainerRef}
              onMouseMove={scheduleHideControls}
              onMouseEnter={() => setShowControls(true)}
              onMouseLeave={() => {
                if (isPlaying && !showSpeedMenu && !showQualityMenu && !showSettingsSheet) {
                  setShowControls(false);
                }
                handleStagePointerUp();
              }}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onClick={handleStageClick}
              className="relative aspect-video w-full select-none overflow-hidden rounded-[20px] bg-black shadow-2xl ring-1 ring-white/10 sm:rounded-[22px]"
            >

              {engine === 'native' && selectedStreamUrl && (
                <video
                  ref={videoRef}
                  src={selectedStreamUrl}
                  poster={activeVideo.thumbnail}
                  autoPlay
                  playsInline
                  loop={loopEnabled}
                  muted={isMuted}
                  onPlay={() => {
                    if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);
                    setIsPlaying(true);
                    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
                    hideControlsTimer.current = window.setTimeout(() => {
                      setShowControls(false);
                    }, 3000);
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                    setShowControls(true);
                  }}
                  onTimeUpdate={handleNativeTimeUpdate}
                  onCanPlay={() => {
                    if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);
                  }}
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    el.volume = volume;
                    el.playbackRate = speed;
                    if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);
                    if (pendingResumeTimeRef.current !== null && pendingResumeTimeRef.current > 0) {
                      el.currentTime = pendingResumeTimeRef.current;
                      pendingResumeTimeRef.current = null;
                      el.play().catch(() => {});
                    }
                  }}
                  onEnded={() => {
                    if (!loopEnabled && settings.autoplayEnabled && relatedVideos[0]) {
                      onSelectVideo(relatedVideos[0]);
                    } else {
                      setIsPlaying(false);
                    }
                  }}
                  onError={() => setEngine('unavailable')}
                  className={`h-full w-full bg-black transition-transform duration-200 ${videoObjectClass}`}
                />
              )}

              {engine === 'loading' && (
                <div className="pointer-events-none absolute inset-0 z-10">
                  <img
                    src={activeVideo.thumbnail}
                    alt={activeVideo.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-55"
                  />
                </div>
              )}

              {engine === 'unavailable' && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 text-center">
                  <img
                    src={activeVideo.thumbnail}
                    alt={activeVideo.title}
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 blur-sm"
                  />
                  <div className="kyant-glass-sheet relative z-10 max-w-sm rounded-[24px] p-4 sm:p-5">
                    <p className="font-display text-sm font-bold text-[var(--ytx-text)] sm:text-base">
                      Ad-free direct video stream is busy
                    </p>
                    <p className="mt-1 text-xs text-[var(--ytx-text-muted)]">
                      YTXTube never falls back to YouTube&apos;s ad player. Retry the direct stream or listen ad-free in YTX Music.
                    </p>
                    <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRetryTick((t) => t + 1);
                        }}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-bold text-white shadow-md transition-transform active:scale-95"
                        style={{ backgroundColor: 'var(--ytx-accent)' }}
                      >
                        <RefreshCw size={13} />
                        <span>Retry Ad-Free</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInMusic(activeVideo);
                        }}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
                      >
                        <Music size={13} />
                        <span>Play Ad-Free Audio</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <AnimatePresence>
                {isHolding2x && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.94 }}
                    className="kyant-glass-dock pointer-events-none absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold text-white"
                  >
                    <FastForward size={13} />
                    <span>2x Speed</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {(sponsorSkippedNotice || aspectToast) && !isHolding2x && (
                <div className="kyant-glass-dock pointer-events-none absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold text-white">
                  {sponsorSkippedNotice ? (
                    <>
                      <ShieldCheck size={14} style={{ color: 'var(--ytx-accent)' }} />
                      <span>SponsorBlock: {sponsorSkippedNotice}</span>
                    </>
                  ) : (
                    <span>{aspectToast}</span>
                  )}
                </div>
              )}

              <AnimatePresence>
                {seekRipple && (
                  <motion.div
                    key={seekRipple.key}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.08 }}
                    transition={{ duration: 0.2 }}
                    className={`kyant-glass-orb pointer-events-none absolute top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-full px-4 py-2.5 text-white ${
                      seekRipple.side === 'left' ? 'left-[14%]' : 'right-[14%]'
                    }`}
                  >
                    {seekRipple.side === 'left' ? <RotateCcw size={20} /> : <RotateCw size={20} />}
                    <span className="font-mono-num text-xs font-bold">
                      {seekRipple.side === 'left' ? '-10s' : '+10s'}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              {isLocked && (
                <div
                  className={`absolute top-3 left-3 z-30 transition-opacity duration-200 ${
                    showUnlockHint || showControls ? 'opacity-100' : 'opacity-45 hover:opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsLocked(false);
                      setShowControls(true);
                    }}
                    aria-label="Unlock player controls"
                    className="kyant-glass-orb flex h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-semibold text-white"
                  >
                    <Unlock size={15} />
                    <span>Tap to unlock</span>
                  </button>
                </div>
              )}

              {!isLocked && (
                <div
                  className={`pointer-events-none absolute inset-0 z-20 bg-gradient-to-b from-black/40 via-transparent to-black/62 transition-opacity duration-200 ${
                    showControls || !isPlaying || showSettingsSheet || engine === 'loading'
                      ? 'opacity-100'
                      : 'opacity-0'
                  }`}
                >

                  <div className="pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-between p-2 sm:p-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const el = videoRef.current;
                          onMinimize({
                            currentTime: el?.currentTime ?? currentTime,
                            duration: el?.duration || duration || activeVideo.durationSec || 0,
                            isPlaying: el ? !el.paused : isPlaying,
                            streamUrl: selectedStreamUrl,
                          });
                        }}
                        aria-label="Minimize to mini player"
                        title="Minimize to Mini Player"
                        className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                      >
                        <ChevronDown size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsLocked(true)}
                        aria-label="Lock player screen"
                        title="Lock Screen Controls"
                        className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                      >
                        <Lock size={13} />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={cycleAspectMode}
                        aria-label="Cycle video aspect ratio"
                        title={`Aspect Mode (${aspectMode})`}
                        className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                      >
                        <Scan size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheaterMode((t) => !t)}
                        aria-label={theaterMode ? 'Exit theater mode' : 'Enter theater mode'}
                        title="Theater Mode (T)"
                        className="kyant-glass-orb hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white sm:flex"
                      >
                        <RectangleHorizontal size={15} />
                      </button>
                      {engine === 'native' && (
                        <button
                          type="button"
                          onClick={togglePiP}
                          aria-label="Picture in Picture"
                          title="Picture-in-Picture"
                          className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                        >
                          <PictureInPicture2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowSettingsSheet((s) => !s);
                          setShowSpeedMenu(false);
                          setShowQualityMenu(false);
                        }}
                        aria-label="Playback settings"
                        title="Playback Settings"
                        className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                      >
                        <Settings size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="pointer-events-auto absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-4 sm:gap-7">
                    <button
                      type="button"
                      onClick={() => seekBy(-10, true)}
                      aria-label="Rewind 10 seconds"
                      className="kyant-glass-orb flex h-9 w-9 cursor-pointer flex-col items-center justify-center rounded-full text-white sm:h-11 sm:w-11"
                    >
                      <RotateCcw size={14} className="sm:h-4 sm:w-4" />
                      <span className="font-mono-num -mt-0.5 text-[8px] font-bold leading-none sm:text-[9px]">10</span>
                    </button>

                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={engine === 'loading' ? 'Loading video' : isPlaying ? 'Pause video' : 'Play video'}
                      className="kyant-glass-orb-hero flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white sm:h-14 sm:w-14"
                    >
                      {engine === 'loading' ? (
                        <Loader2 size={20} className="animate-spin sm:h-6 sm:w-6" />
                      ) : isPlaying ? (
                        <Pause size={20} fill="currentColor" className="sm:h-6 sm:w-6" />
                      ) : (
                        <Play size={20} fill="currentColor" className="translate-x-0.5 sm:h-6 sm:w-6" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => seekBy(10, true)}
                      aria-label="Forward 10 seconds"
                      className="kyant-glass-orb flex h-9 w-9 cursor-pointer flex-col items-center justify-center rounded-full text-white sm:h-11 sm:w-11"
                    >
                      <RotateCw size={14} className="sm:h-4 sm:w-4" />
                      <span className="font-mono-num -mt-0.5 text-[8px] font-bold leading-none sm:text-[9px]">10</span>
                    </button>
                  </div>

                  <div className="pointer-events-auto absolute inset-x-0 bottom-0 px-3 pb-3 sm:px-4 sm:pb-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] font-semibold drop-shadow sm:text-xs">
                          <span className="text-white">{formatDuration(currentTime)}</span>
                          <span className="text-white/70"> / {formatDuration(duration)}</span>
                        </span>

                        <div className="hidden items-center gap-1.5 sm:flex">
                          <button
                            type="button"
                            onClick={() => {
                              setIsMuted((m) => {
                                const nextM = !m;
                                if (videoRef.current) videoRef.current.muted = nextM;
                                return nextM;
                              });
                            }}
                            aria-label={isMuted ? 'Unmute' : 'Mute'}
                            className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white"
                          >
                            {isMuted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={isMuted ? 0 : volume}
                            aria-label="Volume"
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setVolume(v);
                              setIsMuted(v === 0);
                              if (videoRef.current) {
                                videoRef.current.volume = v;
                                videoRef.current.muted = v === 0;
                              }
                            }}
                            className="h-1 w-16 cursor-pointer accent-white"
                          />
                        </div>
                      </div>

                      <div className="relative flex items-center gap-1.5 sm:gap-2">
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              setShowSpeedMenu((s) => !s);
                              setShowQualityMenu(false);
                              setShowSettingsSheet(false);
                            }}
                            aria-label="Playback speed"
                            title={`Playback Speed (${speed}x)`}
                            className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                          >
                            {speed === 1 ? (
                              <Gauge size={15} />
                            ) : (
                              <span className="font-mono-num text-[10px] font-bold">{speed}x</span>
                            )}
                          </button>
                          {showSpeedMenu && (
                            <div className="kyant-glass-sheet absolute right-0 bottom-10 z-40 w-28 rounded-2xl p-1.5">
                              {SPEED_OPTIONS.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => handleSpeedSelect(opt)}
                                  className={`font-mono-num flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold ${
                                    speed === opt
                                      ? 'bg-[var(--ytx-accent)] text-white'
                                      : 'text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-2)]'
                                  }`}
                                >
                                  <span>{opt}x</span>
                                  {speed === opt && <Check size={12} />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              setShowQualityMenu((q) => !q);
                              setShowSpeedMenu(false);
                              setShowSettingsSheet(false);
                            }}
                            aria-label="Video quality"
                            title={`Quality: ${selectedQualityLabel}`}
                            className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                          >
                            <span className="rounded border border-white/75 px-1 py-[1px] font-mono-num text-[8px] font-extrabold leading-none tracking-tight sm:text-[9px]">
                              HQ
                            </span>
                          </button>
                          {showQualityMenu && (
                            <div className="kyant-glass-sheet absolute right-0 bottom-10 z-40 w-44 rounded-2xl p-1.5">
                              {(details?.progressiveFormats || []).map((f) => (
                                <button
                                  key={f.itag}
                                  type="button"
                                  onClick={() => handleSelectDirectFormat(f.itag, f.qualityLabel)}
                                  className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-2)]"
                                >
                                  <span>{f.qualityLabel} Direct</span>
                                  <span className="text-[10px] text-[var(--ytx-text-muted)]">{f.container}</span>
                                </button>
                              ))}
                              {[1080, 720, 480, 360].map((h) => {
                                const label = `${h}p`;
                                const active = selectedQualityLabel === label;
                                return (
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => void handleSelectAdFreeQuality(h)}
                                    className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-2)]"
                                  >
                                    <span>{label} Ad-Free</span>
                                    {active && <Check size={12} />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          aria-label="Fullscreen"
                          title="Fullscreen (F)"
                          className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white sm:h-9 sm:w-9"
                        >
                          <Maximize size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="group/scrub relative h-[4px] w-full cursor-pointer rounded-full bg-white/30 transition-all hover:h-[6px] sm:h-[5px]">
                      <div
                        className="relative h-full rounded-full transition-[width] duration-100"
                        style={{ width: `${progressPct}%`, backgroundColor: 'var(--ytx-accent)' }}
                      >
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 right-0 h-3 w-3 translate-x-1/2 -translate-y-1/2 rounded-full shadow-lg sm:h-3.5 sm:w-3.5"
                          style={{
                            backgroundColor: 'var(--ytx-accent)',
                            boxShadow: '0 0 8px var(--ytx-accent)',
                          }}
                        />
                      </div>

                      {settings.sponsorBlockEnabled &&
                        duration > 0 &&
                        (details?.sponsorSegments || []).map((seg, i) => (
                          <div
                            key={i}
                            title={`SponsorBlock: ${seg.category}`}
                            className="pointer-events-none absolute top-0 bottom-0 rounded-full bg-emerald-400/90"
                            style={{
                              left: `${(seg.startSec / duration) * 100}%`,
                              width: `${Math.max(1, ((seg.endSec - seg.startSec) / duration) * 100)}%`,
                            }}
                          />
                        ))}

                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={0.5}
                        value={currentTime}
                        onChange={handleScrub}
                        aria-label="Seek video timeline"
                        className="absolute -top-3 right-0 -bottom-2 left-0 h-7 w-full cursor-pointer opacity-0"
                      />
                    </div>
                  </div>
                </div>
              )}

              <AnimatePresence>
                {showSettingsSheet && (
                  <motion.div
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="kyant-glass-sheet absolute top-2.5 right-2.5 bottom-3 z-40 flex w-[240px] flex-col overflow-y-auto rounded-[20px] p-3.5 sm:w-[264px] sm:p-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-[var(--ytx-text)]">
                        Playback Settings
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowSettingsSheet(false)}
                        aria-label="Close playback settings"
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="space-y-3 text-xs">

                      <div>
                        <div className="mb-1.5 font-semibold text-[var(--ytx-text-muted)]">Playback Speed</div>
                        <div className="grid grid-cols-4 gap-1">
                          {[0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => handleSpeedSelect(s)}
                              className={`font-mono-num cursor-pointer rounded-lg py-1 font-semibold ${
                                speed === s
                                  ? 'bg-[var(--ytx-accent)] text-white'
                                  : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]'
                              }`}
                            >
                              {s}x
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLoopEnabled((l) => !l)}
                        className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-[var(--ytx-surface-2)] px-3 py-2 font-semibold text-[var(--ytx-text)]"
                      >
                        <span className="flex items-center gap-2">
                          <Repeat size={14} />
                          <span>Loop video</span>
                        </span>
                        <span style={{ color: loopEnabled ? 'var(--ytx-accent)' : undefined }}>
                          {loopEnabled ? 'On' : 'Off'}
                        </span>
                      </button>

                      <div>
                        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[var(--ytx-text-muted)]">
                          <Clock size={12} />
                          <span>Sleep Timer</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {SLEEP_OPTIONS.map((opt) => (
                            <button
                              key={opt.mins}
                              type="button"
                              onClick={() => setSleepMinutes(opt.mins)}
                              className={`font-mono-num cursor-pointer rounded-lg py-1 font-semibold ${
                                sleepMinutes === opt.mins
                                  ? 'bg-[var(--ytx-accent)] text-white'
                                  : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="mt-4 sm:mt-5">
            <h1 className="font-display text-lg font-bold leading-snug text-[var(--ytx-text)] sm:text-2xl">
              {activeVideo.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ytx-text-muted)] sm:text-sm">
              <span className="font-mono-num">{activeVideo.viewsText}</span>
              <span aria-hidden="true">·</span>
              <span>{activeVideo.uploaded}</span>
              {details?.likesText && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{details.likesText} likes</span>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowFullDesc((d) => !d)}
                className="cursor-pointer font-semibold text-[var(--ytx-text)] hover:underline"
              >
                {showFullDesc ? 'Show less' : '...more'}
              </button>
            </div>

            {showFullDesc && (
              <div className="mt-3 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4 text-sm leading-relaxed text-[var(--ytx-text-muted)]">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--ytx-text)]">
                  {activeVideo.viewsText && <span className="font-mono-num">{activeVideo.viewsText}</span>}
                  {activeVideo.uploaded && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeVideo.uploaded}</span>
                    </>
                  )}
                </div>
                <div className="whitespace-pre-wrap break-words">
                  {details?.description || activeVideo.description || 'No description provided.'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowFullDesc(false)}
                  className="mt-3 cursor-pointer text-xs font-bold text-[var(--ytx-text)] hover:underline"
                >
                  Show less
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--ytx-border)] pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ytx-surface-2)] text-sm font-bold text-[var(--ytx-text)] sm:h-11 sm:w-11">
                  {activeVideo.avatar ? (
                    <img
                      src={activeVideo.avatar}
                      alt={activeVideo.channel}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{(activeVideo.channel || 'Y').charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display truncate text-[15px] font-bold text-[var(--ytx-text)]">
                    {activeVideo.channel}
                  </div>
                  <div className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    {details?.subscriberCountText || 'Creator'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleSubscribe}
                  aria-pressed={isSubscribed}
                  className={`ml-1 h-9 cursor-pointer whitespace-nowrap rounded-full px-4 text-xs font-bold transition-all duration-150 active:scale-95 sm:ml-2 sm:h-10 sm:px-5 sm:text-sm ${
                    isSubscribed
                      ? 'border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]'
                      : 'bg-[var(--ytx-text)] text-[var(--ytx-bg)] hover:opacity-90'
                  }`}
                >
                  {isSubscribed ? 'Subscribed' : 'Subscribe'}
                </button>
              </div>

              <div className="no-scrollbar flex w-full items-center gap-2 overflow-x-auto sm:w-auto">
                <div className="flex shrink-0 items-center overflow-hidden rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)]">
                  <button
                    type="button"
                    onClick={onToggleLike}
                    aria-pressed={isLiked}
                    aria-label={isLiked ? 'Remove like' : 'Like this video'}
                    className={`flex h-9 cursor-pointer items-center gap-1.5 px-3.5 text-xs font-semibold transition-colors sm:h-10 sm:px-4 sm:text-sm ${
                      isLiked
                        ? 'text-[var(--ytx-accent)]'
                        : 'text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]'
                    }`}
                  >
                    <ThumbsUp size={15} fill={isLiked ? 'currentColor' : 'none'} />
                    <span className="font-mono-num">{details?.likesText || 'Like'}</span>
                  </button>
                  <div className="h-5 w-px bg-[var(--ytx-border-strong)]" />
                  <button
                    type="button"
                    onClick={onToggleDislike}
                    aria-pressed={isDisliked}
                    aria-label="Dislike this video"
                    className={`flex h-9 cursor-pointer items-center px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 ${
                      isDisliked
                        ? 'text-[var(--ytx-accent)]'
                        : 'text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]'
                    }`}
                  >
                    <ThumbsDown size={15} fill={isDisliked ? 'currentColor' : 'none'} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onToggleWatchLater}
                  aria-pressed={isWatchLater}
                  className={`flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors sm:h-10 sm:px-4 sm:text-sm ${
                    isWatchLater
                      ? 'border-[var(--ytx-accent)] bg-[var(--ytx-accent-soft)] text-[var(--ytx-text)]'
                      : 'border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]'
                  }`}
                >
                  {isWatchLater ? <Check size={15} /> : <Bookmark size={15} />}
                  <span>{isWatchLater ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenDownload}
                  className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-bold text-white shadow-sm transition-transform active:scale-95 sm:h-10 sm:text-sm"
                  style={{ backgroundColor: 'var(--ytx-accent)' }}
                >
                  <Download size={15} />
                  <span>Download</span>
                </button>
              </div>
            </div>

            <section className="mt-5 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4">
              <div className="mb-3.5 flex items-center gap-2">
                <MessageSquare size={17} className="text-[var(--ytx-text-muted)]" />
                <h2 className="font-display text-base font-bold text-[var(--ytx-text)]">
                  Comments
                </h2>
                {totalCommentCount > 0 && (
                  <span className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    {totalCommentCount.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="space-y-4">
                {isLoading && combinedComments.length === 0 ? (
                  <div className="space-y-3">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="flex animate-pulse items-start gap-3">
                        <div className="h-8 w-8 shrink-0 rounded-full bg-[var(--ytx-surface-2)]" />
                        <div className="flex-1 space-y-2 py-0.5">
                          <div className="h-3 w-1/3 rounded bg-[var(--ytx-surface-2)]" />
                          <div className="h-3.5 w-5/6 rounded bg-[var(--ytx-surface-2)]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : combinedComments.length === 0 ? (
                  <p className="text-xs text-[var(--ytx-text-muted)]">
                    No comments available for this video.
                  </p>
                ) : (
                  <>
                    {combinedComments.map((c) => (
                      <div key={c.id} className="flex items-start gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ytx-surface-2)] text-xs font-bold text-[var(--ytx-text)]">
                          {c.avatar ? (
                            <img
                              src={c.avatar}
                              alt={c.author}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span>{(c.author || 'Y').replace(/^@/, '').charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-[var(--ytx-text)]">{c.author}</span>
                            {c.published && (
                              <span className="text-[var(--ytx-text-muted)]">{c.published}</span>
                            )}
                          </div>
                          <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--ytx-text)]/90">
                            {c.text}
                          </p>
                          {c.likes && (
                            <div className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-[var(--ytx-text-muted)]">
                              <ThumbsUp size={11} />
                              <span className="font-mono-num">{c.likes}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {commentsNextPage && (
                      <button
                        type="button"
                        disabled={loadingMoreComments}
                        onClick={() => void handleLoadMoreComments()}
                        className="mt-2 flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] text-xs font-semibold text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)] disabled:opacity-60"
                      >
                        {loadingMoreComments ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>Loading comments...</span>
                          </>
                        ) : (
                          <span>Load more comments</span>
                        )}
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>

        <aside className="min-w-0">
          <h2 className="font-display mb-3.5 text-lg font-bold text-[var(--ytx-text)]">More videos</h2>
          {isLoading && relatedVideos.length === 0 ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex animate-pulse gap-3">
                  <div className="h-24 w-40 shrink-0 rounded-xl bg-[var(--ytx-surface-2)]" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3.5 w-full rounded bg-[var(--ytx-surface-2)]" />
                    <div className="h-3 w-2/3 rounded bg-[var(--ytx-surface-2)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {relatedVideos.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onPointerEnter={() => {
                    prefetchAdFreeStream(rel.id, 360);
                    prefetchAdFreeStream(rel.id, 720);
                  }}
                  onTouchStart={() => {
                    prefetchAdFreeStream(rel.id, 360);
                    prefetchAdFreeStream(rel.id, 720);
                  }}
                  onClick={() => onSelectVideo(rel)}
                  className="group flex w-full cursor-pointer gap-3 rounded-2xl p-1.5 text-left transition-colors hover:bg-[var(--ytx-surface-2)]"
                >
                  <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-xl bg-[var(--ytx-surface-2)] sm:w-40">
                    <img
                      src={rel.thumbnail}
                      alt={rel.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="font-mono-num absolute right-1.5 bottom-1.5 rounded bg-black/82 px-1 py-0.5 text-[10px] font-semibold text-white">
                      {rel.durationText}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ytx-text)]">
                      {rel.title}
                    </div>
                    <div className="mt-1 truncate text-xs text-[var(--ytx-text-muted)]">{rel.channel}</div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-[var(--ytx-text-muted)]">
                      {rel.viewsText} · {rel.uploaded}
                    </div>
                  </div>
                </button>
              ))}

              <div ref={relatedSentinelRef} className="flex items-center justify-center py-4">
                {loadingMoreRelated ? (
                  <div className="flex items-center gap-2 rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ytx-text-muted)]">
                    <Loader2 size={13} className="animate-spin text-[var(--ytx-accent)]" />
                    <span>Loading more...</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void loadMoreRelated()}
                    className="cursor-pointer rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
                  >
                    Load more videos
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </motion.div>
  );
}
