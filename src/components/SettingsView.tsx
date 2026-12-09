import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Code2,
  Database,
  ExternalLink,
  Eye,
  Globe,
  Heart,
  Info,
  Keyboard,
  Palette,
  Sliders,
  Trash2,
  User,
} from 'lucide-react';
import {
  YTX_THEMES,
  type MiniPlayerStyle,
  type ThemeMode,
  type UserSettings,
} from '../types';
import { DonateModal } from './DonateModal';
import { YtxBrandIcon } from './YtxBrandIcon';

interface SettingsViewProps {
  settings: UserSettings;
  totalVisits: number | null;
  historyCount: number;
  likedCount: number;
  downloadsCount: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClearHistory: () => void;
  onClearSearchHistory: () => void;
  onBack: () => void;
}

const LANGUAGES = ['English (US)', 'हिन्दी (Hindi)', '日本語 (Japanese)', 'Español', 'Deutsch', 'Français'];

export function SettingsView({
  settings,
  totalVisits,
  historyCount,
  likedCount,
  downloadsCount,
  onUpdateSettings,
  onClearHistory,
  onClearSearchHistory,
  onBack,
}: SettingsViewProps) {
  const [donateOpen, setDonateOpen] = useState(false);

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 pt-5 pb-36 sm:px-5 lg:px-8">
      <div className="mb-6 flex items-center gap-3.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back from settings"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--ytx-border)] bg-[var(--ytx-surface)] text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-2)]"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="font-display text-3xl font-bold text-[var(--ytx-text)]">Settings</h1>
      </div>

      <div className="mb-7 rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--ytx-surface-2)]">
              <YtxBrandIcon size={34} />
            </div>
            <div>
              <div className="font-display text-lg font-bold text-[var(--ytx-text)]">
                YTXTube Web
              </div>
              <div className="text-sm text-[var(--ytx-text-muted)]">
                Ad-free playback, synced lyrics &amp; direct HD downloads · No login needed
              </div>
            </div>
          </div>

          <div
            aria-label="Total Visits"
            className="flex items-center gap-3 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] px-4 py-2.5"
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--ytx-accent)' }}
            >
              <Eye size={17} />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ytx-text-muted)]">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </span>
                Total Visits · Live
              </div>
              <AnimatedVisitsValue value={totalVisits} />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-7">

        <section>
          <h2 className="mb-2.5 px-1 text-sm font-semibold text-[var(--ytx-text-muted)]">
            Customization
          </h2>
          <div className="space-y-6 rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                <Palette size={20} />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ytx-text)]">
                  Appearance & Theme
                </h3>
                <p className="text-xs text-[var(--ytx-text-muted)]">
                  Theme mode, Kyant Liquid Glass intensity, color palette, and mini player style
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ytx-border)] pt-4">
              <div>
                <div className="text-sm font-semibold text-[var(--ytx-text)]">Theme mode</div>
                <div className="text-xs text-[var(--ytx-text-muted)]">
                  Switch between OLED Obsidian Dark and Crisp Light mode
                </div>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-[var(--ytx-surface-2)] p-1">
                {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ themeMode: mode })}
                    className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                      settings.themeMode === mode
                        ? 'bg-[var(--ytx-surface)] text-[var(--ytx-text)] shadow-sm'
                        : 'text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--ytx-border)] pt-4">
              <div className="mb-3 text-sm font-semibold text-[var(--ytx-text)]">Color palette</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {YTX_THEMES.map((theme) => {
                  const active = settings.accentId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onUpdateSettings({ accentId: theme.id })}
                      aria-pressed={active}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all ${
                        active
                          ? 'border-[var(--ytx-accent)] bg-[var(--ytx-accent-soft)]'
                          : 'border-[var(--ytx-border)] bg-[var(--ytx-surface-2)] hover:border-[var(--ytx-border-strong)]'
                      }`}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white shadow-inner"
                        style={{ backgroundColor: theme.hex }}
                      >
                        {active && <Check size={14} strokeWidth={3} />}
                      </span>
                      <span className="truncate text-xs font-semibold text-[var(--ytx-text)]">
                        {theme.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--ytx-border)] pt-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 text-sm font-semibold text-[var(--ytx-text)]">
                  Liquid Glass refraction
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-[var(--ytx-surface-2)] p-1">
                  {(['subtle', 'balanced', 'liquid'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onUpdateSettings({ glassIntensity: lvl })}
                      className={`flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-semibold capitalize transition-colors ${
                        settings.glassIntensity === lvl
                          ? 'bg-[var(--ytx-surface)] text-[var(--ytx-text)] shadow-sm'
                          : 'text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-sm font-semibold text-[var(--ytx-text)]">
                  Mini player style
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-[var(--ytx-surface-2)] p-1">
                  {(
                    [
                      { id: 'dock', label: 'Liquid Glass Dock' },
                      { id: 'floating', label: 'Floating Draggable' },
                    ] as Array<{ id: MiniPlayerStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ miniPlayerStyle: opt.id })}
                      className={`flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                        settings.miniPlayerStyle === opt.id
                          ? 'bg-[var(--ytx-surface)] text-[var(--ytx-text)] shadow-sm'
                          : 'text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-2.5 px-1 text-sm font-semibold text-[var(--ytx-text-muted)]">
            Player & Interface
          </h2>
          <div className="space-y-5 rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                <Sliders size={20} />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ytx-text)]">
                  General Modification
                </h3>
                <p className="text-xs text-[var(--ytx-text-muted)]">
                  Quality lock, SponsorBlock skipping, ambient glow, and playback speed
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--ytx-border)] pt-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[var(--ytx-text-muted)]">
                  Preferred quality lock
                </span>
                <select
                  value={settings.defaultQuality}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultQuality: e.target.value as UserSettings['defaultQuality'],
                    })
                  }
                  className="h-10 w-full rounded-xl border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3 text-sm font-medium text-[var(--ytx-text)] focus:border-[var(--ytx-accent)] focus:outline-none"
                >
                  <option value="2160p">2160p (4K HDR)</option>
                  <option value="1440p">1440p (2K QHD)</option>
                  <option value="1080p">1080p (Full HD)</option>
                  <option value="720p">720p (HD)</option>
                  <option value="auto">Auto</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[var(--ytx-text-muted)]">
                  Default playback speed
                </span>
                <select
                  value={settings.defaultSpeed}
                  onChange={(e) => onUpdateSettings({ defaultSpeed: Number(e.target.value) })}
                  className="h-10 w-full rounded-xl border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3 text-sm font-medium text-[var(--ytx-text)] focus:border-[var(--ytx-accent)] focus:outline-none"
                >
                  {[0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => (
                    <option key={s} value={s}>
                      {s}x
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-3 border-t border-[var(--ytx-border)] pt-4">
              <ToggleRow
                label="SponsorBlock auto-skip"
                description="Automatically skip sponsored segments, intros, and promos during playback"
                checked={settings.sponsorBlockEnabled}
                onChange={(checked) => onUpdateSettings({ sponsorBlockEnabled: checked })}
              />
              <ToggleRow
                label="Cinema ambient glow"
                description="Soft dynamic color halo behind the video player frame"
                checked={settings.ambientGlowEnabled}
                onChange={(checked) => onUpdateSettings({ ambientGlowEnabled: checked })}
              />
              <ToggleRow
                label="Autoplay next video"
                description="Continue smoothly to related tracks when playback ends"
                checked={settings.autoplayEnabled}
                onChange={(checked) => onUpdateSettings({ autoplayEnabled: checked })}
              />
            </div>

            <div className="rounded-2xl bg-[var(--ytx-surface-2)] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[var(--ytx-text)]">
                <Keyboard size={14} />
                <span>Keyboard Shortcuts</span>
              </div>
              <div className="font-mono-num grid grid-cols-2 gap-y-1.5 text-xs text-[var(--ytx-text-muted)] sm:grid-cols-3">
                <span>Space / K — Play/Pause</span>
                <span>J / L or ← / → — Seek 10s</span>
                <span>F — Fullscreen</span>
                <span>T — Theater mode</span>
                <span>M — Mute</span>
                <span>/ — Focus search</span>
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-2.5 px-1 text-sm font-semibold text-[var(--ytx-text-muted)]">Language</h2>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                <Globe size={20} />
              </div>
              <div>
                <div className="font-display text-base font-bold text-[var(--ytx-text)]">
                  Display Language
                </div>
                <div className="text-xs text-[var(--ytx-text-muted)]">{settings.language}</div>
              </div>
            </div>
            <select
              aria-label="Select display language"
              value={settings.language}
              onChange={(e) => onUpdateSettings({ language: e.target.value })}
              className="h-10 rounded-xl border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 text-sm font-medium text-[var(--ytx-text)] focus:border-[var(--ytx-accent)] focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section>
          <h2 className="mb-2.5 px-1 text-sm font-semibold text-[var(--ytx-text-muted)]">
            Data & Storage
          </h2>
          <div className="rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                  <Database size={20} />
                </div>
                <div>
                  <div className="font-display text-base font-bold text-[var(--ytx-text)]">
                    Storage Usage
                  </div>
                  <div className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    {historyCount} history · {likedCount} liked · {downloadsCount} downloads
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
                >
                  <Trash2 size={13} />
                  <span>Clear watch history</span>
                </button>
                <button
                  type="button"
                  onClick={onClearSearchHistory}
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] px-3.5 text-xs font-semibold text-[var(--ytx-text)] hover:bg-[var(--ytx-surface-hover)]"
                >
                  <span>Clear searches</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-2.5 px-1 text-sm font-semibold text-[var(--ytx-text-muted)]">About</h2>
          <div className="divide-y divide-[var(--ytx-border)] rounded-[24px] border border-[var(--ytx-border)] bg-[var(--ytx-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                  <User size={18} />
                </div>
                <div>
                  <div className="text-xs font-medium text-[var(--ytx-text-muted)]">Developer</div>
                  <div className="font-display text-base font-bold text-[var(--ytx-text)]">
                    Koustubh1245
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="https://github.com/Koustubh12345"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Developer GitHub profile"
                  title="GitHub"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)]"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.08 11.08 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.4-5.26 5.68.41.36.78 1.07.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                  </svg>
                </a>
                <a
                  href="https://t.me/getthefckoutofheree"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Developer Telegram"
                  title="Telegram"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface-2)] text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)]"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                    <path d="M21.94 4.66a1.1 1.1 0 0 0-1.16-.17L2.68 11.5a1.05 1.05 0 0 0 .08 1.98l4.53 1.48 1.73 5.42a.95.95 0 0 0 1.56.4l2.58-2.46 4.64 3.41a1.15 1.15 0 0 0 1.8-.69l3.01-15.17a1.1 1.1 0 0 0-.67-1.21ZM9.47 14.37l8.28-5.94-6.37 7.13-.26 2.83-1.24-3.88-.41-.14Z" />
                  </svg>
                </a>
              </div>
            </div>

            <a
              href="https://github.com/Koustubh12345/YTXTube"
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full cursor-pointer items-center justify-between p-5 text-left transition-colors hover:bg-[var(--ytx-surface-2)]/60"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                  <Code2 size={18} />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--ytx-text)]">
                    YTXTube Open-source
                  </div>
                  <div className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    github.com/Koustubh12345/YTXTube
                  </div>
                </div>
              </div>
              <ExternalLink size={16} className="shrink-0 text-[var(--ytx-text-muted)]" />
            </a>

            <button
              type="button"
              onClick={() => setDonateOpen(true)}
              className="flex w-full cursor-pointer items-center justify-between p-5 text-left transition-colors hover:bg-[var(--ytx-surface-2)]/60"
            >
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: 'var(--ytx-accent)' }}
                >
                  <Heart size={18} fill="currentColor" />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--ytx-text)]">Donate</div>
                  <div className="text-xs text-[var(--ytx-text-muted)]">
                    Support the developer via UPI QR or direct UPI app
                  </div>
                </div>
              </div>
              <ChevronRight size={18} className="text-[var(--ytx-text-muted)]" />
            </button>

            <div className="flex items-center justify-between p-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ytx-surface-2)] text-[var(--ytx-text)]">
                  <Info size={18} />
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--ytx-text)]">Version</div>
                  <div className="font-mono-num text-xs text-[var(--ytx-text-muted)]">
                    YTXTube Web 2.4.0
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-500">Up to date</span>
            </div>
          </div>
        </section>
      </div>

      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
    </div>
  );
}

function AnimatedVisitsValue({ value }: { value: number | null }) {
  const [display, setDisplay] = useState<number | null>(value);
  const [pulse, setPulse] = useState(false);
  const prevRef = useRef<number | null>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (value === null) return;
    const from = prevRef.current;
    prevRef.current = value;
    if (from === null || from === value) {
      setDisplay(value);
      return;
    }
    if (value > from) {
      setPulse(true);
      window.setTimeout(() => setPulse(false), 650);
    }
    const start = performance.now();
    const durationMs = 700;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [value]);

  return (
    <div className="font-mono-num text-base font-bold leading-tight text-[var(--ytx-text)]">
      {display !== null ? (
        <span
          className="inline-block transition-transform duration-300"
          style={{
            transform: pulse ? 'scale(1.22)' : 'scale(1)',
            color: pulse ? 'var(--ytx-accent)' : undefined,
          }}
        >
          {display.toLocaleString()}
        </span>
      ) : (
        'Loading...'
      )}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-semibold text-[var(--ytx-text)]">{label}</div>
        <div className="text-xs text-[var(--ytx-text-muted)]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors duration-200"
        style={{
          backgroundColor: checked ? 'var(--ytx-accent)' : 'var(--ytx-surface-hover)',
        }}
      >
        <span
          className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
