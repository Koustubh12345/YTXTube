import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Heart, Smartphone, X } from 'lucide-react';

export const UPI_ID = 'koustubhgaikwad7-1@okaxis';
export const UPI_PAYEE_NAME = 'Koustubh1245';
export const UPI_DEEP_LINK = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(UPI_PAYEE_NAME)}&cu=INR`;

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
}

export function DonateModal({ open, onClose }: DonateModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    void QRCode.toCanvas(canvas, UPI_DEEP_LINK, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0B0B0D',
        light: '#FFFFFF',
      },
    });
  }, [open]);

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(UPI_ID).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveQr = async () => {
    try {
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 640;
      exportCanvas.height = 780;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#0F1015';
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(70, 96, 500, 500, 32);
      ctx.fill();

      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, UPI_DEEP_LINK, {
        width: 448,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0B0B0D',
          light: '#FFFFFF',
        },
      });
      ctx.drawImage(qrCanvas, 96, 122, 448, 448);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 32px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Support YTXTube', 320, 62);

      ctx.fillStyle = '#E4E4EA';
      ctx.font = '600 24px monospace';
      ctx.fillText(UPI_ID, 320, 656);

      ctx.fillStyle = '#9898A6';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Scan with any UPI app · ${UPI_PAYEE_NAME}`, 320, 704);

      const dataUrl = exportCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = 'YTXTube_Donate_UPI_QR.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch {
      return;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Donate via UPI"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="kyant-glass-sheet w-full max-w-[360px] rounded-[28px] p-5 text-center"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: 'var(--ytx-accent)' }}
                >
                  <Heart size={15} fill="currentColor" />
                </span>
                <div className="text-left">
                  <h2 className="font-display text-base font-bold text-[var(--ytx-text)]">
                    Support YTXTube
                  </h2>
                  <p className="text-[11px] text-[var(--ytx-text-muted)]">
                    Scan or pay via any UPI app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close donate modal"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text-muted)] transition-colors hover:text-[var(--ytx-text)]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mx-auto flex w-fit items-center justify-center rounded-[22px] bg-white p-3.5 shadow-lg">
              <canvas ref={canvasRef} className="block h-[220px] w-[220px]" />
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] px-3.5 py-2.5">
              <span className="font-mono-num truncate text-xs font-semibold text-[var(--ytx-text)]">
                {UPI_ID}
              </span>
              <button
                type="button"
                onClick={handleCopyUpi}
                aria-label="Copy UPI ID"
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[var(--ytx-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)]"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleSaveQr()}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-4 text-sm font-semibold text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)]"
              >
                {saved ? <Check size={16} /> : <Download size={16} />}
                <span>{saved ? 'Saved' : 'Save QR'}</span>
              </button>

              <a
                href={UPI_DEEP_LINK}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold text-white shadow-md transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--ytx-accent)' }}
              >
                <Smartphone size={16} />
                <span>Pay Now</span>
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
