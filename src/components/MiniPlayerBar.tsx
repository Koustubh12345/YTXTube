import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { GripVertical, Loader2, Maximize2, Pause, Play, SkipForward, X } from 'lucide-react';
import type { MiniPlayerStyle, VideoItem } from '../types';

interface MiniPlayerBarProps {
  video: VideoItem;
  streamUrl?: string;
  isLoadingStream?: boolean;
  isPlaying: boolean;
  currentTime: number;
  progress: number;
  styleMode: MiniPlayerStyle;
  isMusicMode: boolean;
  onTogglePlay: (nextPlaying?: boolean) => void;
  onNext: () => void;
  onExpand: (liveTime?: number) => void;
  onClose: () => void;
  onVideoStateSync?: (state: { isPlaying: boolean; currentTime: number; duration: number }) => void;
}

export function MiniPlayerBar({
  video,
  streamUrl,
  isLoadingStream,
  isPlaying,
  currentTime,
  progress,
  styleMode,
  isMusicMode,
  onTogglePlay,
  onNext,
  onExpand,
  onClose,
  onVideoStateSync,
}: MiniPlayerBarProps) {
  const miniVideoRef = useRef<HTMLVideoElement | null>(null);
  const resumeAppliedRef = useRef<string | null>(null);
  const pct = Math.max(0, Math.min(100, progress * 100));

  useEffect(() => {
    resumeAppliedRef.current = null;
  }, [video.id, streamUrl]);

  useEffect(() => {
    if (isMusicMode) return;
    const el = miniVideoRef.current;
    if (!el || !streamUrl) return;
    if (isPlaying && el.paused) {
      el.play().catch(() => {});
    } else if (!isPlaying && !el.paused) {
      el.pause();
    }
  }, [isMusicMode, isPlaying, streamUrl]);

  const handleToggleMiniPlay = () => {
    const nextPlaying = !isPlaying;
    if (!isMusicMode && miniVideoRef.current && streamUrl) {
      const el = miniVideoRef.current;
      if (nextPlaying) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    }
    onTogglePlay(nextPlaying);
  };

  const handleExpandNow = () => {
    const liveTime = !isMusicMode && miniVideoRef.current ? miniVideoRef.current.currentTime : undefined;
    onExpand(liveTime);
  };

  const renderLiveMediaPreview = (className: string) => {
    if (!isMusicMode && streamUrl) {
      return (
        <video
          ref={miniVideoRef}
          src={streamUrl}
          poster={video.thumbnail}
          playsInline
          autoPlay={isPlaying}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            const key = `${video.id}:${streamUrl}`;
            if (resumeAppliedRef.current !== key && currentTime > 0.5) {
              resumeAppliedRef.current = key;
              el.currentTime = currentTime;
            }
            if (isPlaying) {
              el.play().catch(() => {});
            }
          }}
          onPlay={() => {
            const el = miniVideoRef.current;
            onVideoStateSync?.({
              isPlaying: true,
              currentTime: el?.currentTime ?? currentTime,
              duration: el?.duration || video.durationSec || 0,
            });
          }}
          onPause={() => {
            const el = miniVideoRef.current;
            onVideoStateSync?.({
              isPlaying: false,
              currentTime: el?.currentTime ?? currentTime,
              duration: el?.duration || video.durationSec || 0,
            });
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            onVideoStateSync?.({
              isPlaying: !el.paused,
              currentTime: el.currentTime,
              duration: el.duration || video.durationSec || 0,
            });
          }}
          onEnded={() => {
            onNext();
          }}
          className={`${className} bg-black object-cover`}
        />
      );
    }

    return (
      <img
        src={video.thumbnail}
        alt={video.title}
        referrerPolicy="no-referrer"
        className={`${className} object-cover`}
      />
    );
  };

  if (styleMode === 'floating') {
    return (
      <motion.aside
        drag
        dragMomentum={false}
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 18 }}
        transition={{ type: 'spring', stiffness: 380, damping: 29 }}
        aria-label="Floating mini player"
        className="kyant-glass-dock pointer-events-auto fixed right-4 bottom-24 z-50 w-[336px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[22px] p-2.5 sm:right-6"
      >
        <div className="flex items-center gap-2.5">
          <div className="cursor-grab text-[var(--ytx-text-muted)] active:cursor-grabbing" title="Drag mini player">
            <GripVertical size={15} />
          </div>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleExpandNow}
            aria-label={`Expand ${video.title}`}
            className="relative h-11 w-[72px] shrink-0 cursor-pointer overflow-hidden rounded-xl bg-black"
          >
            {renderLiveMediaPreview('h-full w-full')}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleExpandNow}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <div className="truncate text-[13px] font-semibold text-[var(--ytx-text)]">{video.title}</div>
            <div className="truncate text-[11px] text-[var(--ytx-text-muted)]">
              {video.channel} {isMusicMode ? '· Music' : '· Video'}
            </div>
          </button>
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex shrink-0 items-center gap-1"
          >
            <button
              type="button"
              onClick={handleToggleMiniPlay}
              aria-label={isPlaying ? 'Pause mini player' : 'Play mini player'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-2)]"
            >
              {isLoadingStream && !isMusicMode ? (
                <Loader2 size={14} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={15} />
              ) : (
                <Play size={15} className="translate-x-[1px]" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next video"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-2)]"
            >
              <SkipForward size={15} />
            </button>
            <button
              type="button"
              onClick={handleExpandNow}
              aria-label="Expand full player"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] transition-colors hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close mini player"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] transition-colors hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        <div className="mt-2 h-[2.5px] w-full overflow-hidden rounded-full bg-black/15 dark:bg-white/15">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${pct}%`, backgroundColor: 'var(--ytx-accent)' }}
          />
        </div>
      </motion.aside>
    );
  }

  return (
    <motion.aside
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      aria-label="Mini player"
      className="pointer-events-auto mx-auto mb-2 w-full max-w-[464px] px-3"
    >
      <div className="kyant-glass-dock relative overflow-hidden rounded-[20px] px-2.5 py-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExpandNow}
            aria-label={`Open ${video.title}`}
            className={`relative shrink-0 cursor-pointer overflow-hidden rounded-xl bg-black ${
              isMusicMode ? 'h-11 w-11' : 'h-11 w-[74px]'
            }`}
          >
            {renderLiveMediaPreview('h-full w-full')}
          </button>

          <button
            type="button"
            onClick={handleExpandNow}
            className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-none"
          >
            <p className="truncate text-[14px] font-semibold text-[var(--ytx-text)]">
              {video.title}
            </p>
            <p className="truncate text-[12px] text-[var(--ytx-text-muted)]">
              {video.channel}
            </p>
          </button>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleToggleMiniPlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text)] transition-colors hover:bg-black/10 dark:hover:bg-white/10"
            >
              {isLoadingStream && !isMusicMode ? (
                <Loader2 size={16} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={17} />
              ) : (
                <Play size={17} className="translate-x-[1px]" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text)] transition-colors hover:bg-black/10 dark:hover:bg-white/10"
            >
              <SkipForward size={17} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close mini player"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] transition-colors hover:bg-black/10 hover:text-[var(--ytx-text)] dark:hover:bg-white/10"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="absolute right-3 bottom-0 left-3 h-[2px] overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${pct}%`, backgroundColor: 'var(--ytx-accent)' }}
          />
        </div>
      </div>
    </motion.aside>
  );
}
