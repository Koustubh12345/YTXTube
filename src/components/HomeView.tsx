import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Bookmark, Check, Download, Loader2, Music, Play, RefreshCw } from 'lucide-react';
import type { FeedCategory, SubscribedChannel, VideoItem } from '../types';
import { prefetchAdFreeStream } from '../utils/clientDownloader';

interface HomeViewProps {
  videos: VideoItem[];
  category: FeedCategory;
  searchQuery: string;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  watchLaterIds: Set<string>;
  subscriptions: SubscribedChannel[];
  onCategoryChange: (cat: FeedCategory) => void;
  onSelectVideo: (video: VideoItem) => void;
  onPlayAsMusic: (video: VideoItem) => void;
  onQuickDownload: (video: VideoItem) => void;
  onToggleWatchLater: (video: VideoItem) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onClearSearch: () => void;
}

const CATEGORIES: Array<{ id: FeedCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'videos', label: 'Videos' },
  { id: 'music', label: 'Music' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'tech', label: 'Tech' },
  { id: 'subscribed', label: 'Subscribed' },
];

function VideoThumbnail({ video }: { video: VideoItem }) {
  const [failed, setFailed] = useState(false);

  if (failed || !video.thumbnail) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#23232A] to-[#141418] p-4 text-center">
        <Play size={28} className="mb-2 text-white/40" />
        <span className="line-clamp-2 text-xs text-white/60">{video.title}</span>
      </div>
    );
  }

  return (
    <img
      src={video.thumbnail}
      alt={video.title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
    />
  );
}

export function HomeView({
  videos,
  category,
  searchQuery,
  isLoading,
  isLoadingMore,
  error,
  watchLaterIds,
  subscriptions,
  onCategoryChange,
  onSelectVideo,
  onPlayAsMusic,
  onQuickDownload,
  onToggleWatchLater,
  onRefresh,
  onLoadMore,
  onClearSearch,
}: HomeViewProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || isLoading || videos.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isLoadingMore) {
          onLoadMore();
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading, isLoadingMore, onLoadMore, videos.length]);

  const filteredVideos =
    !searchQuery && category === 'subscribed' && subscriptions.length > 0
      ? videos.filter((v) =>
          subscriptions.some(
            (s) => s.id === v.channelId || s.name.toLowerCase() === v.channel.toLowerCase()
          )
        )
      : videos;

  const displayVideos =
    !searchQuery && category === 'subscribed' && filteredVideos.length === 0 ? videos : filteredVideos;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 pt-5 pb-36 lg:px-8">

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        {searchQuery ? (
          <div className="flex items-center gap-3">
            <h1 className="font-display text-xl font-bold text-[var(--ytx-text)]">
              Results for &ldquo;{searchQuery}&rdquo;
            </h1>
            <button
              type="button"
              onClick={onClearSearch}
              className="cursor-pointer rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] px-3 py-1 text-xs font-medium text-[var(--ytx-text-muted)] transition-colors hover:text-[var(--ytx-text)]"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="Feed categories"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
          >
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onCategoryChange(cat.id)}
                  className={`h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ytx-accent)] ${
                    active
                      ? 'bg-[var(--ytx-text)] text-[var(--ytx-bg)] shadow-sm'
                      : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-hover)] hover:text-[var(--ytx-text)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh feed"
          className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-3.5 text-xs font-medium text-[var(--ytx-text-muted)] transition-colors hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {!searchQuery && category === 'subscribed' && subscriptions.length === 0 && (
        <div className="mb-6 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-5 py-4 text-sm text-[var(--ytx-text-muted)]">
          Subscribe to channels while watching videos to build your personal feed. Showing recommended creator videos below.
        </div>
      )}

      {error && (
        <div className="mb-6 flex items-center justify-between rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="cursor-pointer rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500/30"
          >
            Try again
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="animate-pulse">
              <div className="aspect-video w-full rounded-2xl bg-[var(--ytx-surface-2)]" />
              <div className="mt-3 flex gap-3">
                <div className="h-9 w-9 shrink-0 rounded-full bg-[var(--ytx-surface-2)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-5/6 rounded bg-[var(--ytx-surface-2)]" />
                  <div className="h-3 w-3/5 rounded bg-[var(--ytx-surface-2)]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : displayVideos.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] py-20 text-center">
          <Play size={36} className="mb-3 text-[var(--ytx-text-muted)]" />
          <h2 className="font-display text-lg font-semibold text-[var(--ytx-text)]">No videos found</h2>
          <p className="mt-1 text-sm text-[var(--ytx-text-muted)]">
            Try a different search phrase or paste a direct YouTube link above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {displayVideos.map((video, idx) => {
            const isSavedLater = watchLaterIds.has(video.id);
            const initialLetter = (video.channel || 'Y').charAt(0).toUpperCase();
            return (
              <motion.article
                key={video.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.025, 0.25),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group flex flex-col"
              >

                <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[var(--ytx-surface-2)]">
                  <button
                    type="button"
                    onPointerEnter={() => {
                      prefetchAdFreeStream(video.id, 360);
                      prefetchAdFreeStream(video.id, 720);
                    }}
                    onTouchStart={() => {
                      prefetchAdFreeStream(video.id, 360);
                      prefetchAdFreeStream(video.id, 720);
                    }}
                    onClick={() => onSelectVideo(video)}
                    aria-label={`Watch ${video.title}`}
                    className="block h-full w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ytx-accent)]"
                  >
                    <VideoThumbnail video={video} />
                  </button>

                  <span className="font-mono-num pointer-events-none absolute right-2.5 bottom-2.5 rounded-md bg-black/82 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {video.isLive ? 'LIVE' : video.durationText}
                  </span>

                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickDownload(video);
                      }}
                      aria-label={`Download ${video.title}`}
                      title="Download video"
                      className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white"
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayAsMusic(video);
                      }}
                      aria-label={`Play ${video.title} in YTX Music`}
                      title="Open in YTX Music with Lyrics"
                      className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white"
                    >
                      <Music size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchLater(video);
                      }}
                      aria-label={isSavedLater ? `Remove ${video.title} from Watch Later` : `Save ${video.title} to Watch Later`}
                      title={isSavedLater ? 'Saved in Watch Later' : 'Save to Watch Later'}
                      className="kyant-glass-orb flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white"
                    >
                      {isSavedLater ? <Check size={14} /> : <Bookmark size={14} />}
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ytx-surface-2)] text-xs font-bold text-[var(--ytx-text)]">
                    {video.avatar ? (
                      <img
                        src={video.avatar}
                        alt={video.channel}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initialLetter}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectVideo(video)}
                      className="line-clamp-2 cursor-pointer text-left text-[15px] font-semibold leading-snug text-[var(--ytx-text)] transition-colors hover:text-[var(--ytx-accent)]"
                    >
                      {video.title}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ytx-text-muted)]">
                      <span className="truncate font-medium">{video.channel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{video.viewsText}</span>
                      <span aria-hidden="true">·</span>
                      <span>{video.uploaded}</span>
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {!isLoading && displayVideos.length > 0 && (
        <div ref={sentinelRef} className="mt-8 flex items-center justify-center py-6">
          {isLoadingMore ? (
            <div className="flex items-center gap-2 rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-4 py-2 text-xs font-semibold text-[var(--ytx-text-muted)]">
              <Loader2 size={14} className="animate-spin text-[var(--ytx-accent)]" />
              <span>Loading more videos...</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLoadMore}
              className="cursor-pointer rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-4 py-2 text-xs font-semibold text-[var(--ytx-text-muted)] transition-colors hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
            >
              Load more videos
            </button>
          )}
        </div>
      )}
    </div>
  );
}
