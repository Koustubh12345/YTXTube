import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Download, Loader2, RefreshCw, X } from 'lucide-react';
import type { StreamFormat, VideoItem } from '../types';
import { formatBytes } from '../utils/formatters';

interface DownloadQualityModalProps {
  video: VideoItem;
  formats: StreamFormat[];
  isLoadingFormats: boolean;
  onClose: () => void;
  onRetry: () => void;
  onStartDownload: (format: StreamFormat) => Promise<void>;
}

export function DownloadQualityModal({
  video,
  formats,
  isLoadingFormats,
  onClose,
  onRetry,
  onStartDownload,
}: DownloadQualityModalProps) {
  const [selectedItag, setSelectedItag] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (formats.length > 0 && (selectedItag === null || !formats.some((f) => f.itag === selectedItag))) {
      const preferred = formats.find((f) => f.height === 720) || formats.find((f) => f.height === 1080) || formats[0];
      setSelectedItag(preferred.itag);
    }
  }, [formats, selectedItag]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selected = formats.find((f) => f.itag === selectedItag) || formats[0];

  const handleConfirm = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    try {
      await onStartDownload(selected);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="kyant-glass-sheet w-full max-w-[460px] overflow-hidden rounded-[28px] p-5"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

        <div className="mb-4 flex items-center justify-between">
          <h2 id="download-modal-title" className="font-display text-2xl font-bold text-[var(--ytx-text)]">
            Download video
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download options"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-3.5">
          <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-black/40">
            <img
              src={video.thumbnail}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--ytx-text)]">
              {video.title}
            </p>
            <p className="mt-0.5 truncate text-xs text-[var(--ytx-text-muted)]">{video.channel}</p>
          </div>
        </div>

        <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
          {isLoadingFormats ? (
            <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-[var(--ytx-text-muted)]">
              <Loader2 size={18} className="animate-spin" />
              <span>Fetching available HD & Audio formats...</span>
            </div>
          ) : formats.length === 0 ? (
            <div className="rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] p-5 text-center">
              <p className="text-sm font-semibold text-[var(--ytx-text)]">
                Could not fetch formats for this video
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] px-4 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
              >
                <RefreshCw size={13} />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            formats.map((fmt) => {
              const isSelected = selected?.itag === fmt.itag;
              const sizeStr = formatBytes(fmt.estimatedBytes);
              const trackDesc = fmt.hasVideo ? 'video + audio' : 'audio only';
              return (
                <button
                  key={`${fmt.itag}-${fmt.qualityLabel}`}
                  type="button"
                  onClick={() => setSelectedItag(fmt.itag)}
                  aria-pressed={isSelected}
                  className="flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left transition-all duration-150"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--ytx-accent-soft)',
                          borderColor: 'var(--ytx-accent)',
                        }
                      : {
                          backgroundColor: 'var(--ytx-surface-2)',
                          borderColor: 'var(--ytx-border)',
                        }
                  }
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--ytx-accent)',
                            borderColor: 'var(--ytx-accent)',
                            color: '#ffffff',
                          }
                        : { borderColor: 'var(--ytx-text-muted)' }
                    }
                  >
                    {isSelected && <Check size={14} strokeWidth={3} />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[17px] font-bold leading-tight text-[var(--ytx-text)]">
                      {fmt.qualityLabel}
                    </div>
                    <div className="font-mono-num mt-0.5 text-xs text-[var(--ytx-text-muted)]">
                      {fmt.tierLabel} · {sizeStr} · {fmt.container} · {trackDesc}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {formats.length > 0 && (
          <button
            type="button"
            disabled={!selected || submitting || isLoadingFormats}
            onClick={handleConfirm}
            className="mt-5 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-[15px] font-bold text-white shadow-lg transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: 'var(--ytx-accent)' }}
          >
            {submitting ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Download size={18} />
            )}
            <span className="font-mono-num">
              {selected
                ? `Download ${selected.qualityLabel} · ${formatBytes(selected.estimatedBytes)}`
                : 'Select a quality'}
            </span>
          </button>
        )}
      </motion.div>
    </div>
  );
}
