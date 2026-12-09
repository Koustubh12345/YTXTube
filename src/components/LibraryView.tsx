import React, { useState } from 'react';
import { Bookmark, Clock, Heart, ListVideo, Play, Plus, Trash2, Users } from 'lucide-react';
import type { LocalPlaylist, SubscribedChannel, VideoItem } from '../types';

interface LibraryViewProps {
  history: VideoItem[];
  likedVideos: VideoItem[];
  subscriptions: SubscribedChannel[];
  playlists: LocalPlaylist[];
  onSelectVideo: (video: VideoItem) => void;
  onClearHistory: () => void;
  onUnsubscribe: (channel: SubscribedChannel) => void;
  onCreatePlaylist: (name: string) => void;
}

type LibrarySection = 'history' | 'liked' | 'playlists' | 'subscriptions';

export function LibraryView({
  history,
  likedVideos,
  subscriptions,
  playlists,
  onSelectVideo,
  onClearHistory,
  onUnsubscribe,
  onCreatePlaylist,
}: LibraryViewProps) {
  const [section, setSection] = useState<LibrarySection>('history');
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    onCreatePlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
  };

  const tabs: Array<{ id: LibrarySection; label: string; count: number; icon: typeof Clock }> = [
    { id: 'history', label: 'History', count: history.length, icon: Clock },
    { id: 'liked', label: 'Liked', count: likedVideos.length, icon: Heart },
    { id: 'playlists', label: 'Playlists', count: playlists.length, icon: ListVideo },
    { id: 'subscriptions', label: 'Subscriptions', count: subscriptions.length, icon: Users },
  ];

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 pt-5 pb-36 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--ytx-text)]">Library</h1>
          <p className="text-sm text-[var(--ytx-text-muted)]">
            Your local watch history, liked videos, subscriptions, and playlists
          </p>
        </div>

        {section === 'history' && history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] px-4 text-xs font-semibold text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]"
          >
            <Trash2 size={14} />
            <span>Clear history</span>
          </button>
        )}
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${
                active
                  ? 'text-white'
                  : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
              }`}
              style={active ? { backgroundColor: 'var(--ytx-accent)' } : undefined}
            >
              <Icon size={15} />
              <span>{t.label}</span>
              <span className="font-mono-num text-xs opacity-80">{t.count}</span>
            </button>
          );
        })}
      </div>

      {section === 'history' && (
        history.length === 0 ? (
          <EmptyCard
            icon={Clock}
            title="No watch history yet"
            description="Videos and music tracks you watch in YTXTube Desktop appear here automatically."
          />
        ) : (
          <VideoGrid videos={history} onSelectVideo={onSelectVideo} />
        )
      )}

      {section === 'liked' && (
        likedVideos.length === 0 ? (
          <EmptyCard
            icon={Heart}
            title="No liked videos yet"
            description="Tap the thumbs-up or heart icon while watching videos or listening to music to collect favorites here."
          />
        ) : (
          <VideoGrid videos={likedVideos} onSelectVideo={onSelectVideo} />
        )
      )}

      {section === 'playlists' && (
        <div className="space-y-6">
          <form onSubmit={handleCreate} className="flex max-w-md items-center gap-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Create a new local playlist..."
              aria-label="New playlist name"
              className="h-10 flex-1 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] px-4 text-sm text-[var(--ytx-text)] placeholder:text-[var(--ytx-text-muted)] focus:border-[var(--ytx-accent)] focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--ytx-accent)' }}
            >
              <Plus size={16} />
              <span>Create</span>
            </button>
          </form>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {playlists.map((pl) => (
              <div
                key={pl.id}
                className="rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bookmark size={16} style={{ color: 'var(--ytx-accent)' }} />
                    <h2 className="font-display text-base font-bold text-[var(--ytx-text)]">
                      {pl.name}
                    </h2>
                  </div>
                  <span className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    {pl.videos.length} videos
                  </span>
                </div>

                {pl.videos.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--ytx-text-muted)]">
                    Empty playlist. Click Save on any video to add it here.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {pl.videos.slice(0, 4).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onSelectVideo(v)}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-[var(--ytx-surface-2)]"
                      >
                        <img
                          src={v.thumbnail}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="h-11 w-20 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-[var(--ytx-text)]">
                            {v.title}
                          </div>
                          <div className="truncate text-[11px] text-[var(--ytx-text-muted)]">
                            {v.channel}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'subscriptions' && (
        subscriptions.length === 0 ? (
          <EmptyCard
            icon={Users}
            title="No channel subscriptions yet"
            description="Subscribe to creators on the Watch screen or in Shorts to follow them locally without an account."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ytx-surface-2)] text-sm font-bold text-[var(--ytx-text)]">
                    {sub.avatar ? (
                      <img
                        src={sub.avatar}
                        alt={sub.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{sub.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[var(--ytx-text)]">{sub.name}</div>
                    <div className="truncate text-xs text-[var(--ytx-text-muted)]">
                      {sub.subscribersText || 'Subscribed creator'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUnsubscribe(sub)}
                  className="shrink-0 cursor-pointer rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
                >
                  Unsubscribe
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function VideoGrid({ videos, onSelectVideo }: { videos: VideoItem[]; onSelectVideo: (v: VideoItem) => void }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {videos.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => onSelectVideo(v)}
          className="group flex cursor-pointer flex-col text-left"
        >
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[var(--ytx-surface-2)]">
            <img
              src={v.thumbnail}
              alt={v.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-mono-num absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
              {v.durationText}
            </span>
          </div>
          <div className="mt-2.5 line-clamp-2 text-sm font-semibold text-[var(--ytx-text)] group-hover:text-[var(--ytx-accent)]">
            {v.title}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ytx-text-muted)]">
            {v.channel} · {v.viewsText}
          </div>
        </button>
      ))}
    </div>
  );
}

function EmptyCard({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Play;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] py-20 text-center">
      <Icon size={34} className="mb-3 text-[var(--ytx-text-muted)]" />
      <h2 className="font-display text-lg font-bold text-[var(--ytx-text)]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--ytx-text-muted)]">{description}</p>
    </div>
  );
}
