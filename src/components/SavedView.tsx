import { useState } from 'react';
import { Download, Film, FolderDown, Music, Play, Trash2, X } from 'lucide-react';
import type { DownloadJob } from '../types';
import { triggerBrowserDownload } from '../utils/clientDownloader';
import { formatBytes } from '../utils/formatters';
import { isStaticHostingMode } from '../utils/ytxApi';

interface SavedViewProps {
  jobs: DownloadJob[];
  onDeleteJob: (jobId: string) => void;
  onGoExplore: () => void;
}

export function SavedView({ jobs, onDeleteJob, onGoExplore }: SavedViewProps) {
  const [filter, setFilter] = useState<'video' | 'music'>('video');
  const [previewJob, setPreviewJob] = useState<DownloadJob | null>(null);

  const videoJobs = jobs.filter((j) => j.mediaType === 'video');
  const musicJobs = jobs.filter((j) => j.mediaType === 'music');
  const visibleJobs = filter === 'video' ? videoJobs : musicJobs;

  const activeJobs = visibleJobs.filter((j) => j.status !== 'completed' && j.status !== 'error');
  const completedJobs = visibleJobs.filter((j) => j.status === 'completed');
  const errorJobs = visibleJobs.filter((j) => j.status === 'error');

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 pt-5 pb-36 lg:px-8">
      <div className="mb-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ytx-text)]">
          Downloads
        </h1>
        <p className="mt-1 text-sm text-[var(--ytx-text-muted)]">
          High-quality videos and 256 kbps audio saved ready for offline playback or PC export
        </p>
      </div>

      <div className="mb-7 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setFilter('video')}
          className={`flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-bold transition-colors ${
            filter === 'video'
              ? 'text-white shadow-sm'
              : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
          }`}
          style={filter === 'video' ? { backgroundColor: 'var(--ytx-accent)' } : undefined}
        >
          <span>Videos</span>
          <span className="font-mono-num text-xs opacity-85">{videoJobs.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('music')}
          className={`flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-bold transition-colors ${
            filter === 'music'
              ? 'text-white shadow-sm'
              : 'bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
          }`}
          style={filter === 'music' ? { backgroundColor: 'var(--ytx-accent)' } : undefined}
        >
          <span>Music</span>
          <span className="font-mono-num text-xs opacity-85">{musicJobs.length}</span>
        </button>
      </div>

      {activeJobs.length > 0 && (
        <section className="mb-8">
          <h2 className="font-display mb-4 text-xl font-bold text-[var(--ytx-text)]">Downloading</h2>
          <div className="space-y-4">
            {activeJobs.map((job) => (
              <div
                key={job.id}
                className="rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4"
              >
                <div className="flex items-start gap-4">
                  <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-xl bg-black/40">
                    <img
                      src={job.thumbnail}
                      alt={job.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="font-mono-num absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {job.durationText}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 text-base font-bold text-[var(--ytx-text)]">
                        {job.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onDeleteJob(job.id)}
                        aria-label={`Cancel download ${job.title}`}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)]"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <p className="font-mono-num mt-0.5 text-xs text-[var(--ytx-text-muted)]">
                      {job.channel} · {job.qualityLabel} · {job.container}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[var(--ytx-text-muted)]">
                      {job.statusDetail}
                    </p>
                  </div>
                </div>

                <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ytx-surface-2)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, job.progress)}%`,
                      backgroundColor: 'var(--ytx-accent)',
                    }}
                  />
                </div>
                <div className="font-mono-num mt-2 flex items-center justify-between text-xs text-[var(--ytx-text-muted)]">
                  <span>
                    {formatBytes(job.downloadedBytes)} of {formatBytes(job.totalBytes)}
                  </span>
                  <span>{job.status === 'muxing' ? 'Finishing' : `${job.progress}%`}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {completedJobs.length > 0 && (
        <section className="mb-8">
          <h2 className="font-display mb-4 text-xl font-bold text-[var(--ytx-text)]">
            Saved & Ready
          </h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {completedJobs.map((job) => {
              const downloadHref = job.directUrl || `/api/downloads/${job.id}/file`;
              return (
                <div
                  key={job.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => setPreviewJob(job)}
                      aria-label={`Play downloaded ${job.title}`}
                      className="group relative aspect-video w-32 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-black/40 sm:w-36"
                    >
                      <img
                        src={job.thumbnail}
                        alt={job.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play size={22} fill="white" className="text-white" />
                      </span>
                      <span className="font-mono-num absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1 py-0.5 text-[10px] font-semibold text-white">
                        {job.durationText}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-bold text-[var(--ytx-text)]">
                        {job.title}
                      </div>
                      <div className="font-mono-num mt-1 text-xs text-[var(--ytx-text-muted)]">
                        {job.channel} · {job.qualityLabel}
                        {job.totalBytes > 0 ? ` · ${formatBytes(job.totalBytes)}` : ''} · {job.container}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewJob(job)}
                      className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
                    >
                      <Play size={13} />
                      <span>Play</span>
                    </button>
                    {job.directUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          triggerBrowserDownload(job.directUrl!, job.fileName, {
                            isStatic: isStaticHostingMode(),
                          })
                        }
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-white"
                        style={{ backgroundColor: 'var(--ytx-accent)' }}
                      >
                        <FolderDown size={14} />
                        <span>Save file</span>
                      </button>
                    ) : (
                      <a
                        href={downloadHref}
                        download={job.fileName}
                        rel="noopener noreferrer"
                        className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-white"
                        style={{ backgroundColor: 'var(--ytx-accent)' }}
                      >
                        <FolderDown size={14} />
                        <span>Save file</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteJob(job.id)}
                      aria-label={`Delete ${job.title}`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-2)] hover:text-red-400"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {errorJobs.length > 0 && (
        <section className="mb-8">
          <h2 className="font-display mb-3 text-base font-bold text-red-400">Failed</h2>
          <div className="space-y-2.5">
            {errorJobs.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/25 bg-red-500/10 p-3.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[var(--ytx-text)]">{job.title}</div>
                  <div className="text-xs text-red-300">{job.error || 'Download interrupted'}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteJob(job.id)}
                  aria-label={`Dismiss failed download ${job.title}`}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-red-300 hover:bg-red-500/20"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {visibleJobs.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] px-4 py-20 text-center">
          {filter === 'video' ? (
            <Film size={36} className="mb-3 text-[var(--ytx-text-muted)]" />
          ) : (
            <Music size={36} className="mb-3 text-[var(--ytx-text-muted)]" />
          )}
          <h2 className="font-display text-lg font-bold text-[var(--ytx-text)]">
            No downloaded {filter === 'video' ? 'videos' : 'music'} yet
          </h2>
          <p className="mt-1 max-w-md text-sm text-[var(--ytx-text-muted)]">
            Open any video or song and tap Download to choose 1080p, 720p, 480p, or HQ Audio and save straight to your device.
          </p>
          <button
            type="button"
            onClick={onGoExplore}
            className="mt-5 flex h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-bold text-white"
            style={{ backgroundColor: 'var(--ytx-accent)' }}
          >
            <Download size={16} />
            <span>Explore Videos</span>
          </button>
        </div>
      )}

      {previewJob && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Playing ${previewJob.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={() => setPreviewJob(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="kyant-glass-sheet w-full max-w-3xl overflow-hidden rounded-[26px] p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate font-display text-lg font-bold text-[var(--ytx-text)]">
                  {previewJob.title}
                </h3>
                <p className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                  Saved media · {previewJob.qualityLabel}
                  {previewJob.totalBytes > 0 ? ` · ${formatBytes(previewJob.totalBytes)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewJob(null)}
                aria-label="Close offline player"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]"
              >
                <X size={18} />
              </button>
            </div>

            {previewJob.mediaType === 'music' ? (
              <div className="flex flex-col items-center gap-4 rounded-2xl bg-black/50 p-6">
                <img
                  src={previewJob.thumbnail}
                  alt={previewJob.title}
                  referrerPolicy="no-referrer"
                  className="h-44 w-44 rounded-2xl object-cover shadow-lg"
                />
                <audio
                  src={previewJob.directUrl || `/api/downloads/${previewJob.id}/file?mode=inline`}
                  controls
                  autoPlay
                  className="w-full"
                />
              </div>
            ) : (
              <video
                src={previewJob.directUrl || `/api/downloads/${previewJob.id}/file?mode=inline`}
                controls
                autoPlay
                className="aspect-video w-full rounded-2xl bg-black"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
