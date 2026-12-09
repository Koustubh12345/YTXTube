import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    return;
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--ytx-bg)] px-6 text-center text-[var(--ytx-text)]">
          <div className="kyant-glass-sheet max-w-sm rounded-[28px] p-6">
            <h1 className="font-display text-xl font-bold">YTXTube recovered from an issue</h1>
            <p className="mt-2 text-sm text-[var(--ytx-text-muted)]">
              Tap reload to jump right back into ad-free videos, Shorts, and Music.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--ytx-accent)' }}
            >
              <RefreshCw size={15} />
              <span>Reload YTXTube</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
