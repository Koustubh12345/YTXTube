import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Download,
  Heart,
  Loader2,
  MessageSquareQuote,
  Pause,
  Play,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import type { LyricsResponse, VideoItem } from '../types';
import { findActiveLyricIndex, formatDuration } from '../utils/formatters';
import { fetchTrackLyrics } from '../utils/ytxApi';

interface MusicViewProps {
  tracks: VideoItem[];
  currentTrack: VideoItem | null;
  audioUrl?: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isLoadingTracks: boolean;
  likedIds: Set<string>;
  onSearchMusic: (query: string) => void;
  onSelectTrack: (track: VideoItem) => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onToggleLike: (track: VideoItem) => void;
  onDownloadTrack: (track: VideoItem) => void;
}

const MUSIC_MOODS = ['Trending', 'Lo-fi', 'Synthwave', 'Pop Hits', 'Indie Chill', 'Anime OST'];

export function MusicView({
  tracks,
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  isLoadingTracks,
  likedIds,
  onSearchMusic,
  onSelectTrack,
  onTogglePlay,
  onSeek,
  onNext,
  onPrev,
  onToggleLike,
  onDownloadTrack,
}: MusicViewProps) {
  const [musicQuery, setMusicQuery] = useState('');
  const [activeMood, setActiveMood] = useState('Trending');
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);
  const [lyrics, setLyrics] = useState<LyricsResponse | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLoadingLyrics(true);
    fetchTrackLyrics(currentTrack.title, currentTrack.channel)
      .then((data: LyricsResponse) => {
        if (!cancelled) setLyrics(data);
      })
      .catch(() => {
        if (!cancelled) setLyrics({ synced: false, lines: [], source: 'Unavailable' });
      })
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.channel]);

  const activeLyricIdx = lyrics?.lines?.length ? findActiveLyricIndex(lyrics.lines, currentTime) : -1;

  useEffect(() => {
    if (activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx]);

  const handleMoodClick = (mood: string) => {
    setActiveMood(mood);
    onSearchMusic(mood === 'Trending' ? '' : mood);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchMusic(musicQuery);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const activeTrack = currentTrack || tracks[0] || null;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 pt-5 pb-36 lg:px-8">

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ytx-text)]">
            YTX Music
          </h1>
          <p className="text-sm text-[var(--ytx-text-muted)]">
            Ad-free 256 kbps audio streaming with synced lyrics
          </p>
        </div>

        <form onSubmit={handleSearch} className="relative flex w-full max-w-sm items-center">
          <Search size={16} className="pointer-events-none absolute left-3.5 text-[var(--ytx-text-muted)]" />
          <input
            type="search"
            value={musicQuery}
            onChange={(e) => setMusicQuery(e.target.value)}
            placeholder="Search songs, artists, albums..."
            aria-label="Search YTX Music"
            className="h-10 w-full rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] pr-4 pl-10 text-sm text-[var(--ytx-text)] placeholder:text-[var(--ytx-text-muted)] focus:border-[var(--ytx-accent)] focus:outline-none"
          />
        </form>
      </div>

      <div className="no-scrollbar mb-6 flex items-center gap-2 overflow-x-auto pb-1">
        {MUSIC_MOODS.map((mood) => (
          <button
            key={mood}
            type="button"
            onClick={() => handleMoodClick(mood)}
            className={`h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors ${
              activeMood === mood
                ? 'bg-[var(--ytx-text)] text-[var(--ytx-bg)]'
                : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
            }`}
          >
            {mood}
          </button>
        ))}
      </div>

      {activeTrack && (
        <section className="relative mb-10 overflow-hidden rounded-[30px] border border-[var(--ytx-border-strong)] bg-[#141214] p-6 text-white shadow-2xl lg:p-8">

          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 opacity-32 blur-2xl"
            style={{
              backgroundImage: `url(${activeTrack.thumbnail})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              transform: 'translateZ(0)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-black/72 via-black/62 to-black/88"
          />

          <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-[380px_minmax(0,1fr)]">

            <div className="flex flex-col items-center lg:items-stretch">
              <div className="mb-3 flex w-full items-center justify-between gap-2 text-xs font-semibold tracking-wider text-white/60">
                <span className="truncate">YTX MUSIC · NOW PLAYING</span>
                <button
                  type="button"
                  onClick={() => onDownloadTrack(activeTrack)}
                  aria-label="Download audio track"
                  className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/90 hover:bg-white/20"
                >
                  <Download size={12} />
                  <span>Save Audio</span>
                </button>
              </div>

              <div className="aspect-square w-full max-w-[320px] self-center overflow-hidden rounded-[24px] bg-black/40 shadow-2xl ring-1 ring-white/15">
                <img
                  src={activeTrack.thumbnail}
                  alt={activeTrack.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="mt-5 flex w-full items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-display truncate text-2xl font-bold text-white">
                    {activeTrack.title}
                  </h2>
                  <p className="truncate text-sm text-white/65">{activeTrack.channel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleLike(activeTrack)}
                  aria-label={likedIds.has(activeTrack.id) ? 'Remove track from liked' : 'Like track'}
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Heart
                    size={22}
                    fill={likedIds.has(activeTrack.id) ? 'var(--ytx-accent)' : 'none'}
                    style={likedIds.has(activeTrack.id) ? { color: 'var(--ytx-accent)' } : undefined}
                  />
                </button>
              </div>

              <div className="mt-5 w-full">
                <div className="relative flex h-7 items-center">
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/16">
                    <div
                      className="h-full rounded-full bg-white/85"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-1 rounded-full bg-white shadow-md"
                    style={{ left: `calc(${progressPct}% - 2px)` }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={duration || activeTrack.durationSec || 180}
                    step={0.5}
                    value={currentTime}
                    aria-label="Seek audio track"
                    onChange={(e) => onSeek(Number(e.target.value))}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <div className="font-mono-num mt-1 flex items-center justify-between text-xs text-white/60">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(duration || activeTrack.durationSec)}</span>
                </div>
              </div>

              <div className="mt-4 flex w-full items-center justify-between px-1 sm:px-2">
                <button
                  type="button"
                  onClick={() => setShuffle((s) => !s)}
                  aria-label="Toggle shuffle"
                  aria-pressed={shuffle}
                  className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    shuffle ? 'text-[var(--ytx-accent)]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <Shuffle size={19} />
                </button>
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-white/90 hover:bg-white/10"
                >
                  <SkipBack size={23} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentTrack) onSelectTrack(activeTrack);
                    else onTogglePlay();
                  }}
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-white/88 text-[#121010] shadow-xl transition-transform active:scale-95"
                >
                  {isPlaying && currentTrack?.id === activeTrack.id ? (
                    <Pause size={28} fill="currentColor" />
                  ) : (
                    <Play size={28} fill="currentColor" className="translate-x-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-white/90 hover:bg-white/10"
                >
                  <SkipForward size={23} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={() => setRepeat((r) => !r)}
                  aria-label="Toggle repeat"
                  aria-pressed={repeat}
                  className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    repeat ? 'text-[var(--ytx-accent)]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <Repeat size={19} />
                </button>
              </div>

              <div className="mt-5 flex w-full items-center justify-between gap-3">
                <span className="font-mono-num truncate text-[11px] font-medium tracking-wide text-white/60">
                  HQ AUDIO · 256 KBPS
                </span>
                <button
                  type="button"
                  onClick={() => setShowLyrics((s) => !s)}
                  aria-pressed={showLyrics}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <MessageSquareQuote size={14} />
                  <span>{showLyrics ? 'Hide Lyrics' : 'Show Lyrics'}</span>
                </button>
              </div>
            </div>

            {showLyrics && (
              <div className="flex h-[460px] flex-col rounded-[24px] border border-white/10 bg-black/32 p-6 backdrop-blur-xl">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-xs font-bold tracking-widest" style={{ color: 'var(--ytx-accent)' }}>
                    LYRICS
                  </span>
                  <span className="font-mono-num text-xs text-white/55">
                    {lyrics?.synced ? 'Synced · Click line to seek' : lyrics?.source || 'LRCLIB'}
                  </span>
                </div>

                {loadingLyrics ? (
                  <div className="flex flex-1 items-center justify-center gap-2 text-sm text-white/60">
                    <Loader2 size={18} className="animate-spin" />
                    <span>Syncing lyrics...</span>
                  </div>
                ) : lyrics && lyrics.lines.length > 0 ? (
                  <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto pr-2 py-8">
                    {lyrics.lines.map((line, i) => {
                      const isActive = i === activeLyricIdx;
                      const isPast = activeLyricIdx >= 0 && i < activeLyricIdx;
                      return (
                        <button
                          key={`${line.timeSec}-${i}`}
                          ref={isActive ? activeLineRef : undefined}
                          type="button"
                          onClick={() => onSeek(line.timeSec)}
                          className={`block w-full cursor-pointer text-left font-display transition-all duration-300 ${
                            isActive
                              ? 'scale-[1.01] text-2xl font-bold leading-snug text-white drop-shadow-sm'
                              : isPast
                                ? 'text-lg font-semibold leading-snug text-white/40 hover:text-white/75'
                                : 'text-lg font-semibold leading-snug text-white/50 hover:text-white/80'
                          }`}
                        >
                          {line.text}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center text-center text-white/60">
                    <Volume2 size={28} className="mb-2 opacity-60" />
                    <p className="text-sm font-medium text-white/80">No synced lyrics found for this track</p>
                    <p className="mt-1 max-w-xs text-xs text-white/50">
                      Try searching a popular song like &ldquo;Libianca People&rdquo; or &ldquo;Blinding Lights&rdquo; for real-time Apple Music-style synced lyrics.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <div>
        <h2 className="font-display mb-4 text-lg font-bold text-[var(--ytx-text)]">
          Quick Picks & Tracks
        </h2>
        {isLoadingTracks ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="flex animate-pulse items-center gap-3 rounded-2xl bg-[var(--ytx-surface)] p-3">
                <div className="h-14 w-14 rounded-xl bg-[var(--ytx-surface-2)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-3/4 rounded bg-[var(--ytx-surface-2)]" />
                  <div className="h-3 w-1/2 rounded bg-[var(--ytx-surface-2)]" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((track) => {
              const isSelected = currentTrack?.id === track.id;
              return (
                <motion.div
                  key={track.id}
                  whileHover={{ y: -2 }}
                  className={`flex items-center gap-3.5 rounded-2xl border p-3 transition-colors ${
                    isSelected
                      ? 'border-[var(--ytx-accent)] bg-[var(--ytx-accent-soft)]'
                      : 'border-[var(--ytx-border)] bg-[var(--ytx-surface)] hover:bg-[var(--ytx-surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTrack(track)}
                    aria-label={`Play ${track.title}`}
                    className="relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-black/40"
                  >
                    <img
                      src={track.thumbnail}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTrack(track)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <div className="truncate text-sm font-semibold text-[var(--ytx-text)]">
                      {track.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--ytx-text-muted)]">
                      {track.channel} · {track.durationText}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadTrack(track)}
                    aria-label={`Download ${track.title}`}
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-hover)] hover:text-[var(--ytx-text)]"
                  >
                    <Download size={16} />
                  </button>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
