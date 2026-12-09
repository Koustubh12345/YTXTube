import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { Download, Home, Layers, Music, PlayCircle } from 'lucide-react';
import type { NavTab } from '../types';

interface GlassNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeDownloadsCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'shorts', label: 'Shorts', icon: PlayCircle },
  { id: 'library', label: 'Library', icon: Layers },
  { id: 'saved', label: 'Saved', icon: Download },
];

export function GlassNavBar({ activeTab, onSelectTab, activeDownloadsCount }: GlassNavBarProps) {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [trackWidth, setTrackWidth] = useState(440);
  const [isGrabbed, setIsGrabbed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const dragMetaRef = useRef<{
    pointerId: number | null;
    startClientX: number;
    lastClientX: number;
    lastTime: number;
    velocityPxPerMs: number;
    moved: boolean;
  }>({
    pointerId: null,
    startClientX: 0,
    lastClientX: 0,
    lastTime: 0,
    velocityPxPerMs: 0,
    moved: false,
  });

  const activeIndex = Math.max(0, NAV_ITEMS.findIndex((i) => i.id === activeTab));
  const tabWidth = trackWidth / NAV_ITEMS.length;

  const rawX = useMotionValue(activeIndex * tabWidth);
  const rawScaleX = useMotionValue(1);
  const rawScaleY = useMotionValue(1);
  const rawSkewX = useMotionValue(0);

  const dropletX = useSpring(rawX, { stiffness: 430, damping: 28, mass: 0.72 });
  const dropletScaleX = useSpring(rawScaleX, { stiffness: 390, damping: 22, mass: 0.65 });
  const dropletScaleY = useSpring(rawScaleY, { stiffness: 390, damping: 22, mass: 0.65 });
  const dropletSkewX = useSpring(rawSkewX, { stiffness: 340, damping: 24, mass: 0.6 });

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setTrackWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!isGrabbed) {
      rawX.set(activeIndex * tabWidth);
    }
  }, [activeIndex, tabWidth, isGrabbed, rawX]);

  const positionDropletAtClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return 0;
      const w = rect.width;
      const slotW = w / NAV_ITEMS.length;
      const clampedX = Math.max(0, Math.min(w - slotW, clientX - rect.left - slotW / 2));
      rawX.set(clampedX);
      const nearest = Math.max(0, Math.min(NAV_ITEMS.length - 1, Math.round(clampedX / slotW)));
      setHoverIndex(nearest);
      return clampedX;
    },
    [rawX]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {

    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const now = performance.now();
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      lastClientX: e.clientX,
      lastTime: now,
      velocityPxPerMs: 0,
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {

    }

    setIsGrabbed(true);

    rawScaleX.set(1.11);
    rawScaleY.set(1.13);

    positionDropletAtClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragMetaRef.current.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dt = Math.max(4, now - dragMetaRef.current.lastTime);
    const dx = e.clientX - dragMetaRef.current.lastClientX;
    const totalDx = Math.abs(e.clientX - dragMetaRef.current.startClientX);

    if (totalDx > 5) {
      dragMetaRef.current.moved = true;
      setIsDragging(true);
    }

    const instantV = dx / dt;
    const smoothV = dragMetaRef.current.velocityPxPerMs * 0.55 + instantV * 0.45;
    dragMetaRef.current.velocityPxPerMs = smoothV;
    dragMetaRef.current.lastClientX = e.clientX;
    dragMetaRef.current.lastTime = now;

    positionDropletAtClientX(e.clientX);

    const speed = Math.min(1.6, Math.abs(smoothV));
    rawScaleX.set(1.11 + speed * 0.22);
    rawScaleY.set(Math.max(0.88, 1.13 - speed * 0.16));
    rawSkewX.set(Math.max(-6, Math.min(6, smoothV * -4.2)));
  };

  const finishDrag = useCallback(
    (e?: React.PointerEvent<HTMLDivElement>) => {
      if (dragMetaRef.current.pointerId === null) return;
      const meta = dragMetaRef.current;

      if (e) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {

        }
      }

      const rect = trackRef.current?.getBoundingClientRect();
      let targetIdx = activeIndex;

      if (rect && rect.width > 0) {
        const slotW = rect.width / NAV_ITEMS.length;
        const currentDropletX = rawX.get();

        const momentumOffset = meta.moved ? Math.max(-slotW * 0.45, Math.min(slotW * 0.45, meta.velocityPxPerMs * 48)) : 0;
        const projected = Math.max(0, Math.min(rect.width - slotW, currentDropletX + momentumOffset));
        targetIdx = Math.max(0, Math.min(NAV_ITEMS.length - 1, Math.round(projected / slotW)));
        rawX.set(targetIdx * slotW);
      }

      rawScaleX.set(1);
      rawScaleY.set(1);
      rawSkewX.set(0);

      dragMetaRef.current.pointerId = null;
      setIsGrabbed(false);
      setIsDragging(false);
      setHoverIndex(null);

      const nextTab = NAV_ITEMS[targetIdx]?.id;
      if (nextTab && nextTab !== activeTab) {
        onSelectTab(nextTab);
      }
    },
    [activeIndex, activeTab, onSelectTab, rawScaleX, rawScaleY, rawSkewX, rawX]
  );

  const handleKeyboardSelect = (tab: NavTab, idx: number) => {
    if (tab !== activeTab) {
      rawScaleX.set(1.18);
      rawScaleY.set(0.93);
      rawX.set(idx * tabWidth);
      window.setTimeout(() => {
        rawScaleX.set(1);
        rawScaleY.set(1);
      }, 150);
    }
    onSelectTab(tab);
  };

  const visualIndex = hoverIndex !== null ? hoverIndex : activeIndex;

  return (
    <nav
      aria-label="Primary navigation"
      className="pointer-events-auto relative mx-auto w-full max-w-[464px] select-none px-3"
    >
      <div
        ref={dockRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{ touchAction: 'none' }}
        className="kyant-glass-dock relative flex h-[64px] items-center rounded-full p-[4px] cursor-grab active:cursor-grabbing"
      >
        <div ref={trackRef} className="relative grid h-full w-full grid-cols-5 items-center">

          <motion.div
            aria-hidden="true"
            className={`kyant-glass-lens pointer-events-none absolute top-0 bottom-0 left-0 rounded-full will-change-transform ${
              isGrabbed || isDragging ? 'kyant-glass-lens-active z-20' : 'z-0'
            }`}
            style={{
              width: `${tabWidth}px`,
              x: dropletX,
              scaleX: dropletScaleX,
              scaleY: dropletScaleY,
              skewX: dropletSkewX,
            }}
          />

          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isSelected = idx === visualIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {

                  if (e.detail === 0) {
                    handleKeyboardSelect(item.id, idx);
                  }
                }}
                aria-current={activeTab === item.id ? 'page' : undefined}
                className={`relative z-10 flex h-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ytx-accent)] ${
                  isSelected
                    ? 'scale-[1.04] text-[var(--ytx-text)]'
                    : 'text-[var(--ytx-text-muted)] hover:text-[var(--ytx-text)]'
                }`}
              >
                <span className="relative flex items-center justify-center">
                  <Icon
                    size={20}
                    strokeWidth={isSelected ? 2.35 : 1.8}
                    className="transition-transform duration-150"
                  />
                  {item.id === 'saved' && activeDownloadsCount > 0 && (
                    <span
                      className="font-mono-num absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                      style={{ backgroundColor: 'var(--ytx-accent)' }}
                    >
                      {activeDownloadsCount}
                    </span>
                  )}
                </span>
                <span
                  className={`whitespace-nowrap text-[11px] leading-tight tracking-tight ${
                    isSelected ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
