import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  MessageSquare,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CommentItem, VideoItem } from '../types';
import { prefetchAdFreeStream, resolveInstantAdFreeStream } from '../utils/clientDownloader';
import { recordWatchInteraction } from '../utils/recommendationEngine';
import { fetchVideoComments } from '../utils/ytxApi';

interface ShortsViewProps {
  shorts: VideoItem[];
  batchKey: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  likedIds: Set<string>;
  dislikedIds: Set<string>;
  subscribedNames: Set<string>;
  onRefreshBatch: () => void;
  onLoadMoreShorts: (currentShort?: VideoItem) => void;
  onToggleLike: (video: VideoItem) => void;
  onToggleDislike: (videoId: string) => void;
  onToggleSubscribe: (video: VideoItem) => void;
  onDownloadShort: (video: VideoItem) => void;
}

export function ShortsView({
  shorts,
  batchKey,
  isLoading,
  isLoadingMore,
  likedIds,
  dislikedIds,
  subscribedNames,
  onRefreshBatch,
  onLoadMoreShorts,
  onToggleLike,
  onToggleDislike,
  onToggleSubscribe,
  onDownloadShort,
}: ShortsViewProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [commentsVideo, setCommentsVideo] = useState<VideoItem | null>(null);
  const [commentsList, setCommentsList] = useState<CommentItem[]>([]);
  const [commentsNext, setCommentsNext] = useState<string | null>(null);
  const [loadingComments, setLoadingComments] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
    if (scrollerRef.current) {
      scrollerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [batchKey]);

  useEffect(() => {
    const active = shorts[activeIndex];
    if (active) {
      recordWatchInteraction(active, 2.2);
    }

    for (let offset = 1; offset <= 3; offset++) {
      const upcoming = shorts[activeIndex + offset];
      if (upcoming) {
        prefetchAdFreeStream(upcoming.id, 360);
      }
    }

    if (shorts.length > 0 && activeIndex >= shorts.length - 3 && !isLoadingMore && !isLoading) {
      onLoadMoreShorts(active);
    }
  }, [activeIndex, isLoading, isLoadingMore, onLoadMoreShorts, shorts]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || shorts.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const idxAttr = entry.target.getAttribute('data-short-index');
            if (idxAttr !== null) {
              bestIdx = Number(idxAttr);
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx >= 0) setActiveIndex(bestIdx);
      },
      { root, threshold: [0.55, 0.75, 0.9] }
    );

    itemRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [shorts]);

  const scrollToIndex = useCallback(
    (nextIdx: number) => {
      if (shorts.length === 0) return;
      const clamped = Math.max(0, Math.min(shorts.length - 1, nextIdx));
      const target = itemRefs.current[clamped];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setActiveIndex(clamped);
    },
    [shorts.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key === 'Escape' && commentsVideo) {
        setCommentsVideo(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, commentsVideo, scrollToIndex]);

  const handleOpenComments = async (video: VideoItem) => {
    setCommentsVideo(video);
    setCommentsList([]);
    setCommentsNext(null);
    setLoadingComments(true);
    try {
      const res = await fetchVideoComments(video.id);
      setCommentsList(res.comments);
      setCommentsNext(res.nextpage);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleLoadMoreComments = async () => {
    if (!commentsVideo || !commentsNext || loadingComments) return;
    setLoadingComments(true);
    try {
      const res = await fetchVideoComments(commentsVideo.id, commentsNext);
      setCommentsList((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...res.comments.filter((c) => !seen.has(c.id))];
      });
      setCommentsNext(res.nextpage);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleShare = (video: VideoItem) => {
    const url = `https://youtube.com/shorts/${video.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(video.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black sm:bg-[var(--ytx-bg)]">
      {isLoading && shorts.length === 0 ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-black sm:h-[calc(100dvh-100px)] sm:max-h-[860px] sm:w-[440px] sm:rounded-[28px]">
          <Loader2 size={28} className="mb-3 animate-spin text-[var(--ytx-accent)]" />
          <p className="text-sm font-medium text-white/75">Loading personalized Shorts...</p>
        </div>
      ) : (
        <div className="relative flex h-full w-full items-center justify-center sm:gap-5 sm:px-6 sm:pt-4 sm:pb-24">
          <div className="hidden flex-col gap-3 sm:flex">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              aria-label="Previous Short"
              className="kyant-glass-orb flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white disabled:opacity-35"
            >
              <ChevronUp size={22} />
            </button>
            <button
              type="button"
              disabled={activeIndex >= shorts.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
              aria-label="Next Short"
              className="kyant-glass-orb flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white disabled:opacity-35"
            >
              <ChevronDown size={22} />
            </button>
          </div>

          <div className="relative h-full w-full overflow-hidden bg-black sm:h-full sm:max-h-[860px] sm:w-auto sm:aspect-[9/16] sm:rounded-[28px] sm:shadow-2xl sm:ring-1 sm:ring-white/15">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between bg-gradient-to-b from-black/60 via-black/20 to-transparent px-4 pt-4 pb-8">
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-bold tracking-tight text-white drop-shadow">
                  Shorts
                </span>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute Short' : 'Mute Short'}
                  className="kyant-glass-orb flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white"
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={onRefreshBatch}
                  aria-label="Load fresh Shorts batch"
                  className="kyant-glass-orb flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white"
                >
                  <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                  <span>Fresh</span>
                </button>
              </div>
            </div>

            <div
              ref={scrollerRef}
              aria-label="Vertical Shorts feed"
              className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain bg-black"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {shorts.map((item, idx) => (
                <div
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  data-short-index={idx}
                  className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black"
                >
                  <ShortPlayerSlide
                    video={item}
                    isActive={idx === activeIndex}
                    shouldPreload={idx === activeIndex + 1}
                    muted={muted}
                    isLiked={likedIds.has(item.id)}
                    isDisliked={dislikedIds.has(item.id)}
                    isSubscribed={subscribedNames.has(item.channel.toLowerCase())}
                    copied={copiedId === item.id}
                    onToggleLike={() => onToggleLike(item)}
                    onToggleDislike={() => onToggleDislike(item.id)}
                    onToggleSubscribe={() => onToggleSubscribe(item)}
                    onDownload={() => onDownloadShort(item)}
                    onOpenComments={() => void handleOpenComments(item)}
                    onShare={() => handleShare(item)}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {commentsVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Short comments"
          onClick={() => setCommentsVideo(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="kyant-glass-sheet flex max-h-[72dvh] w-full max-w-[460px] flex-col rounded-t-[26px] p-4 sm:rounded-[26px]"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[var(--ytx-border)] pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare size={16} className="text-[var(--ytx-text-muted)]" />
                <span className="font-display text-base font-bold text-[var(--ytx-text)]">
                  Comments
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCommentsVideo(null)}
                aria-label="Close comments"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto pr-1 pb-4">
              {loadingComments && commentsList.length === 0 ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 size={20} className="animate-spin text-[var(--ytx-accent)]" />
                </div>
              ) : commentsList.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--ytx-text-muted)]">
                  No comments available for this Short.
                </p>
              ) : (
                <>
                  {commentsList.map((c) => (
                    <div key={c.id} className="flex items-start gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ytx-surface-2)] text-xs font-bold text-[var(--ytx-text)]">
                        {c.avatar ? (
                          <img
                            src={c.avatar}
                            alt={c.author}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{(c.author || 'Y').replace(/^@/, '').charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--ytx-text)]">{c.author}</span>
                          {c.published && (
                            <span className="text-[var(--ytx-text-muted)]">{c.published}</span>
                          )}
                        </div>
                        <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--ytx-text)]/90">
                          {c.text}
                        </p>
                        {c.likes && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--ytx-text-muted)]">
                            <ThumbsUp size={10} />
                            <span className="font-mono-num">{c.likes}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {commentsNext && (
                    <button
                      type="button"
                      disabled={loadingComments}
                      onClick={() => void handleLoadMoreComments()}
                      className="flex h-9 w-full cursor-pointer items-center justify-center rounded-xl border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] text-xs font-semibold text-[var(--ytx-text)]"
                    >
                      {loadingComments ? 'Loading...' : 'Load more comments'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShortPlayerSlide({
  video,
  isActive,
  shouldPreload,
  muted,
  isLiked,
  isDisliked,
  isSubscribed,
  copied,
  onToggleLike,
  onToggleDislike,
  onToggleSubscribe,
  onDownload,
  onOpenComments,
  onShare,
}: {
  video: VideoItem;
  isActive: boolean;
  shouldPreload: boolean;
  muted: boolean;
  isLiked: boolean;
  isDisliked: boolean;
  isSubscribed: boolean;
  copied: boolean;
  onToggleLike: () => void;
  onToggleDislike: () => void;
  onToggleSubscribe: () => void;
  onDownload: () => void;
  onOpenComments: () => void;
  onShare: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [loadingStream, setLoadingStream] = useState(false);
  const [streamFailed, setStreamFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isActive && !shouldPreload) {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setPaused(false);
      return;
    }

    if (streamUrl) {
      const el = videoRef.current;
      if (el) {
        if (isActive) {
          el.muted = muted;
          el.play()
            .then(() => setPaused(false))
            .catch(() => {
              el.muted = true;
              el.play().catch(() => setPaused(true));
            });
        } else {
          el.pause();
        }
      }
      return;
    }

    let cancelled = false;
    if (isActive) {
      setLoadingStream(true);
      setStreamFailed(false);
      setReady(false);
    }

    resolveInstantAdFreeStream(video.id, { preferredHeight: 480, durationSec: video.durationSec })
      .then((res) => {
        if (cancelled) return;
        if (res?.downloadUrl) {
          setStreamUrl(res.downloadUrl);
        } else if (isActive) {
          setStreamFailed(true);
        }
        setLoadingStream(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingStream(false);
        if (isActive) setStreamFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isActive, shouldPreload, video.id, video.durationSec, streamUrl, retryCount, muted]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  const handleTogglePause = () => {
    const el = videoRef.current;
    if (!el || !streamUrl) return;
    if (el.paused) {
      el.play()
        .then(() => setPaused(false))
        .catch(() => {});
    } else {
      el.pause();
      setPaused(true);
    }
  };

  return (
    <div className="relative h-full w-full bg-black">
      <img
        src={video.thumbnail}
        alt={video.title}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full scale-[1.35] object-cover"
      />

      {(isActive || shouldPreload) && streamUrl && (
        <video
          ref={videoRef}
          src={streamUrl}
          playsInline
          autoPlay={isActive}
          loop
          muted={muted || !isActive}
          preload="auto"
          onCanPlay={() => {
            setReady(true);
            const el = videoRef.current;
            if (isActive && el && el.paused) {
              el.play().catch(() => {
                el.muted = true;
                el.play().catch(() => setPaused(true));
              });
            }
          }}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          onError={() => {
            setStreamUrl(null);
            setReady(false);
            if (isActive) setStreamFailed(true);
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            ready ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      <div
        onClick={handleTogglePause}
        className="absolute inset-0 z-10 flex items-center justify-center"
      >
        {isActive && loadingStream && !ready && (
          <div className="kyant-glass-orb-hero flex h-13 w-13 items-center justify-center rounded-full text-white">
            <Loader2 size={22} className="animate-spin" />
          </div>
        )}
        {isActive && streamFailed && !loadingStream && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setStreamUrl(null);
              setStreamFailed(false);
              setRetryCount((c) => c + 1);
            }}
            className="kyant-glass-orb-hero flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold text-white"
          >
            <RefreshCw size={15} />
            <span>Tap to retry ad-free</span>
          </button>
        )}
        {paused && ready && isActive && (
          <div className="kyant-glass-orb-hero flex h-14 w-14 items-center justify-center rounded-full text-white">
            <Play size={24} fill="currentColor" className="translate-x-0.5" />
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-64 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

      <div className="absolute right-3 bottom-28 z-20 flex flex-col items-center gap-3.5 sm:bottom-8">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleLike();
          }}
          aria-label="Like Short"
          className="flex cursor-pointer flex-col items-center gap-1 text-white"
        >
          <span
            className={`kyant-glass-orb flex h-11 w-11 items-center justify-center rounded-full ${
              isLiked ? 'text-[var(--ytx-accent)]' : 'text-white'
            }`}
          >
            <ThumbsUp size={19} fill={isLiked ? 'currentColor' : 'none'} />
          </span>
          <span className="text-[11px] font-semibold drop-shadow">Like</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleDislike();
          }}
          aria-label="Dislike Short"
          className="flex cursor-pointer flex-col items-center gap-1 text-white"
        >
          <span
            className={`kyant-glass-orb flex h-11 w-11 items-center justify-center rounded-full ${
              isDisliked ? 'text-[var(--ytx-accent)]' : 'text-white'
            }`}
          >
            <ThumbsDown size={19} fill={isDisliked ? 'currentColor' : 'none'} />
          </span>
          <span className="text-[11px] font-semibold drop-shadow">Dislike</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenComments();
          }}
          aria-label="Open Short comments"
          className="flex cursor-pointer flex-col items-center gap-1 text-white"
        >
          <span className="kyant-glass-orb flex h-11 w-11 items-center justify-center rounded-full text-white">
            <MessageSquare size={19} />
          </span>
          <span className="text-[11px] font-semibold drop-shadow">Comments</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          aria-label="Download Short"
          className="flex cursor-pointer flex-col items-center gap-1 text-white"
        >
          <span className="kyant-glass-orb flex h-11 w-11 items-center justify-center rounded-full text-white">
            <Download size={19} />
          </span>
          <span className="text-[11px] font-semibold drop-shadow">Download</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShare();
          }}
          aria-label="Copy Short link"
          className="flex cursor-pointer flex-col items-center gap-1 text-white"
        >
          <span className="kyant-glass-orb flex h-11 w-11 items-center justify-center rounded-full text-white">
            <Share2 size={18} />
          </span>
          <span className="text-[11px] font-semibold drop-shadow">{copied ? 'Copied' : 'Share'}</span>
        </button>
      </div>

      <div className="absolute right-18 bottom-[106px] left-4 z-20 sm:bottom-6">
        <div className="mb-2 flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20 text-xs font-bold text-white backdrop-blur">
            {video.avatar ? (
              <img
                src={video.avatar}
                alt={video.channel}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{(video.channel || 'S').charAt(0).toUpperCase()}</span>
            )}
          </div>
          <span className="truncate text-sm font-bold text-white drop-shadow">{video.channel}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSubscribe();
            }}
            className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors ${
              isSubscribed
                ? 'bg-white/20 text-white backdrop-blur'
                : 'bg-white/95 text-black hover:bg-white'
            }`}
          >
            {isSubscribed ? 'Subscribed' : 'Subscribe'}
          </button>
        </div>

        <p className="line-clamp-2 text-sm font-medium leading-snug text-white drop-shadow">
          {video.title}
        </p>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-white/75">
          {paused ? <Pause size={11} /> : <Music2 size={11} />}
          <span>Shorts · {video.viewsText}</span>
        </div>
      </div>
    </div>
  );
}
