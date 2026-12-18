import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  type ActiveScreen,
  preloadModule,
  renderScreenIcon,
} from '../modules/registry';

export interface ArcModuleItem {
  id: Exclude<ActiveScreen, 'home'>;
  title: string;
  description: string;
}

interface ModuleArcHeaderDialProps {
  activeScreen: Exclude<ActiveScreen, 'home'>;
  items: readonly ArcModuleItem[];
  onSelect: (target: Exclude<ActiveScreen, 'home'>) => void;
}

function wrapModulo(value: number, total: number): number {
  if (total <= 0) return 0;
  return ((value % total) + total) % total;
}

function shortestCircularDelta(from: number, to: number, total: number): number {
  if (total <= 1) return 0;
  let delta = ((to - from) % total + total) % total;
  if (delta > total / 2) delta -= total;
  return delta;
}

export const ModuleArcHeaderDial: React.FC<ModuleArcHeaderDialProps> = ({
  activeScreen,
  items,
  onSelect,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(840);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const activeIndex = useMemo(() => {
    const idx = items.findIndex((m) => m.id === activeScreen);
    return idx >= 0 ? idx : 0;
  }, [items, activeScreen]);

  // Continuous unbounded dial index for seamless shortest-path circular rotation
  const positionRef = useRef<number>(activeIndex);
  const targetRef = useRef<number>(activeIndex);
  const velocityRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);

  // Direct mouse (desktop) & finger (mobile) drag state with flick inertia
  const dragPointerIdRef = useRef<number | null>(null);
  const dragActiveRef = useRef<boolean>(false);
  const dragCapturedRef = useRef<boolean>(false);
  const dragMovedRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartPosRef = useRef<number>(activeIndex);
  const dragLastXRef = useRef<number>(0);
  const dragLastMsRef = useRef<number>(0);
  const dragVelItemsPerSecRef = useRef<number>(0);

  const wheelCommitTimerRef = useRef<number | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const activeScreenRef = useRef(activeScreen);
  activeScreenRef.current = activeScreen;

  const [renderPos, setRenderPos] = useState<number>(activeIndex);

  // Measure available header width so the arc fills almost edge-to-edge between side buttons
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isCompact = containerWidth < 340;
  const isMedium = containerWidth >= 340 && containerWidth < 680;
  const slotSpacing = isCompact ? 114 : isMedium ? 140 : 162;

  const slotSpacingRef = useRef(slotSpacing);
  slotSpacingRef.current = slotSpacing;

  const commitIndex = useCallback((rawIndex: number) => {
    const list = itemsRef.current;
    if (list.length === 0) return;
    const snapped = Math.round(rawIndex);
    targetRef.current = snapped;
    const wrapped = wrapModulo(snapped, list.length);
    const chosen = list[wrapped];
    if (chosen && chosen.id !== activeScreenRef.current) {
      onSelectRef.current(chosen.id);
    }
  }, []);

  const ensureAnimationLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameMsRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;

      if (dragActiveRef.current) {
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      if (prefersReducedMotion) {
        positionRef.current = targetRef.current;
        velocityRef.current = 0;
        setRenderPos(positionRef.current);
        rafRef.current = null;
        return;
      }

      const displacement = targetRef.current - positionRef.current;
      const stiffness = 230;
      const damping = 26;
      const accel = displacement * stiffness - velocityRef.current * damping;
      velocityRef.current += accel * dt;
      positionRef.current += velocityRef.current * dt;

      if (Math.abs(displacement) < 0.0008 && Math.abs(velocityRef.current) < 0.001) {
        positionRef.current = targetRef.current;
        velocityRef.current = 0;
        setRenderPos(positionRef.current);
        rafRef.current = null;
        return;
      }

      setRenderPos(positionRef.current);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [prefersReducedMotion]);

  // Sync external activeScreen changes along the shortest circular path
  useEffect(() => {
    if (items.length === 0) return;
    if (dragActiveRef.current) return;
    const delta = shortestCircularDelta(positionRef.current, activeIndex, items.length);
    if (Math.abs(delta) > 0.001) {
      targetRef.current = positionRef.current + delta;
      ensureAnimationLoop();
    }
  }, [activeIndex, items.length, ensureAnimationLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (wheelCommitTimerRef.current !== null) window.clearTimeout(wheelCommitTimerRef.current);
    };
  }, []);

  const handleClickItem = useCallback(
    (item: ArcModuleItem, itemIdx: number) => {
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        return;
      }
      if (items.length <= 1) return;
      const delta = shortestCircularDelta(positionRef.current, itemIdx, items.length);
      targetRef.current = positionRef.current + delta;
      ensureAnimationLoop();
      if (item.id !== activeScreen) {
        onSelect(item.id);
      }
    },
    [activeScreen, ensureAnimationLoop, items.length, onSelect]
  );

  // Direct mouse & touch drag across the entire arc strip
  const handleArcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (items.length <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragPointerIdRef.current = e.pointerId;
    dragActiveRef.current = true;
    dragCapturedRef.current = false;
    dragMovedRef.current = false;
    dragStartXRef.current = e.clientX;
    dragStartPosRef.current = positionRef.current;
    dragLastXRef.current = e.clientX;
    dragLastMsRef.current = performance.now();
    dragVelItemsPerSecRef.current = 0;
    velocityRef.current = 0;
  };

  const handleArcPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current || dragPointerIdRef.current !== e.pointerId) return;
    const totalDx = e.clientX - dragStartXRef.current;

    if (!dragMovedRef.current && Math.abs(totalDx) > 6) {
      dragMovedRef.current = true;
      setIsDragging(true);
      if (!dragCapturedRef.current) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragCapturedRef.current = true;
        } catch {
          // Ignore if capture is unsupported
        }
      }
    }

    if (dragMovedRef.current) {
      const now = performance.now();
      const dtSec = Math.max(0.004, (now - dragLastMsRef.current) / 1000);
      const stepDx = e.clientX - dragLastXRef.current;
      dragLastXRef.current = e.clientX;
      dragLastMsRef.current = now;

      const pxPerItem = Math.max(96, slotSpacingRef.current * 0.92);
      const instantVel = -(stepDx / pxPerItem) / dtSec;
      // Exponential smoothing for clean flick inertia
      dragVelItemsPerSecRef.current = dragVelItemsPerSecRef.current * 0.6 + instantVel * 0.4;

      // Natural drag: pulling left brings right items to center, pulling right brings left items
      positionRef.current = dragStartPosRef.current - totalDx / pxPerItem;
      targetRef.current = positionRef.current;
      setRenderPos(positionRef.current);
    }
  };

  const finishArcDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current || dragPointerIdRef.current !== e.pointerId) return;
    const moved = dragMovedRef.current;
    const flickVel = dragVelItemsPerSecRef.current;

    if (dragCapturedRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    }

    dragPointerIdRef.current = null;
    dragActiveRef.current = false;
    dragCapturedRef.current = false;
    setIsDragging(false);

    if (moved) {
      // Apply subtle flick throw so a fast swipe can glide 1–3 slots naturally
      const throwOffset = Math.max(-2.6, Math.min(2.6, flickVel * 0.16));
      const projected = positionRef.current + throwOffset;
      velocityRef.current = Math.max(-8, Math.min(8, flickVel * 0.45));
      commitIndex(projected);
      ensureAnimationLoop();
      window.setTimeout(() => {
        dragMovedRef.current = false;
      }, 60);
    }
  };

  // Mouse wheel / trackpad glide over the arc
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (items.length <= 1) return;
    const primaryDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(primaryDelta) < 2) return;
    e.preventDefault();
    const step = Math.max(-0.55, Math.min(0.55, primaryDelta / 160));
    targetRef.current += step;
    ensureAnimationLoop();

    if (wheelCommitTimerRef.current !== null) {
      window.clearTimeout(wheelCommitTimerRef.current);
    }
    wheelCommitTimerRef.current = window.setTimeout(() => {
      wheelCommitTimerRef.current = null;
      commitIndex(targetRef.current);
      ensureAnimationLoop();
    }, 150);
  };

  // Fill almost the entire available width between left "Voltar" and right controls
  const halfWidth = Math.max(150, containerWidth / 2);
  const maxVisibleDelta = Math.max(2.2, (halfWidth + 72) / slotSpacing);
  const maxEdgeDropY = isCompact ? 11 : 14;

  // Compute visible circular slots spanning almost edge-to-edge
  const visibleSlots = useMemo(() => {
    if (items.length === 0) return [];
    const base = Math.round(renderPos);
    const maxSlotsEachSide = Math.min(
      Math.ceil(maxVisibleDelta) + 1,
      Math.max(1, Math.floor((items.length - 1) / 2))
    );
    const slots: Array<{
      slotKey: string;
      item: ArcModuleItem;
      itemIndex: number;
      delta: number;
    }> = [];

    const seenIndices = new Set<number>();
    for (let offset = -maxSlotsEachSide; offset <= maxSlotsEachSide; offset++) {
      const virtualIndex = base + offset;
      const itemIndex = wrapModulo(virtualIndex, items.length);
      if (seenIndices.has(itemIndex)) continue;
      seenIndices.add(itemIndex);
      const delta = virtualIndex - renderPos;
      if (Math.abs(delta) > maxVisibleDelta) continue;
      slots.push({
        slotKey: `${items[itemIndex].id}-${virtualIndex}`,
        item: items[itemIndex],
        itemIndex,
        delta,
      });
    }

    return slots;
  }, [items, renderPos, maxVisibleDelta]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handleArcPointerDown}
      onPointerMove={handleArcPointerMove}
      onPointerUp={finishArcDrag}
      onPointerCancel={finishArcDrag}
      onWheel={handleWheel}
      aria-label="Arco de navegação entre funções do SISCOM"
      title="Clique em uma função ou arraste para girar"
      className={`relative w-full min-w-0 h-full flex items-center justify-center select-none overflow-hidden touch-none ${
        items.length > 1
          ? isDragging
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : ''
      }`}
    >
      {/* Ultra-wide near-180° hairline: flat across the center, curving softly at the outer tips */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 56"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-0 w-full h-full opacity-55"
      >
        <defs>
          <linearGradient id="siscomArcHairline" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(201,169,97,0)" />
            <stop offset="10%" stopColor="rgba(131,180,153,0.16)" />
            <stop offset="50%" stopColor="rgba(231,197,128,0.3)" />
            <stop offset="90%" stopColor="rgba(131,180,153,0.16)" />
            <stop offset="100%" stopColor="rgba(201,169,97,0)" />
          </linearGradient>
        </defs>
        <path
          d="M 4 46 C 72 13, 190 10, 500 10 C 810 10, 928 13, 996 46"
          fill="none"
          stroke="url(#siscomArcHairline)"
          strokeWidth="1"
        />
      </svg>

      {/* Wide Edge-to-Edge Arc Strip with Smoky Fade Only at the Outer Tips */}
      <div
        className="relative w-full h-full flex items-center justify-center"
        style={{
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.28) 4%, rgba(0,0,0,0.84) 12%, #000 21%, #000 79%, rgba(0,0,0,0.84) 88%, rgba(0,0,0,0.28) 96%, transparent 100%)',
          maskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.28) 4%, rgba(0,0,0,0.84) 12%, #000 21%, #000 79%, rgba(0,0,0,0.84) 88%, rgba(0,0,0,0.28) 96%, transparent 100%)',
        }}
      >
        {visibleSlots.map(({ slotKey, item, itemIndex, delta }) => {
          const absDelta = Math.abs(delta);
          const rawX = delta * slotSpacing;
          // Normalized position across the container width (-1 = left tip, 0 = center, +1 = right tip)
          const u = Math.max(-1.15, Math.min(1.15, rawX / halfWidth));
          const absU = Math.min(1, Math.abs(u));

          // Slight horizontal foreshortening only at the very outer curved tips
          const x = rawX * (1 - Math.pow(absU, 3) * 0.06);

          // Near-180° flat arc through the center, curving gently downward at the tips
          const y = Math.pow(absU, 2.75) * maxEdgeDropY;
          const tiltDeg = Math.sign(u) * Math.pow(absU, 2.1) * (isCompact ? 8.5 : 7.2);

          const scale = Math.max(0.74, 1 - Math.pow(absU, 1.8) * 0.24);
          const opacity = Math.max(0.06, 1 - Math.pow(absU, 2.15) * 0.9);
          const blurPx = absU <= 0.56 ? 0 : Math.min(3.1, ((absU - 0.56) / 0.44) * 3.1);
          const isCenter = absDelta < 0.42;

          return (
            <button
              key={slotKey}
              type="button"
              onMouseEnter={() => preloadModule(item.id)}
              onFocus={() => preloadModule(item.id)}
              onClick={() => handleClickItem(item, itemIndex)}
              aria-current={isCenter ? 'page' : undefined}
              title={isCenter ? item.description : `Ir para ${item.title}`}
              style={{
                transform: `translate3d(${x.toFixed(1)}px, ${(y - 2).toFixed(1)}px, 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                opacity: Number(opacity.toFixed(3)),
                filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                zIndex: Math.round(30 - absDelta * 4),
              }}
              className={`group absolute inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl whitespace-nowrap transition-colors duration-150 focus:outline-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-pointer'
              } ${
                isCenter
                  ? 'text-[#F6EAD0]'
                  : 'text-[#A3B5AB] hover:text-[#EEF5F1]'
              }`}
            >
              <span
                className={`flex items-center justify-center shrink-0 rounded-xl transition-all duration-150 ${
                  isCenter
                    ? 'siscom-icon-vessel w-7 h-7 sm:w-8 sm:h-8 text-[#E7C580] shadow-[0_0_16px_-4px_rgba(231,197,128,0.45)]'
                    : 'w-5 h-5 sm:w-6 sm:h-6 text-[#9AB0A3]/85 group-hover:text-[#DFBC75]'
                }`}
              >
                {renderScreenIcon(
                  item.id,
                  isCenter ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-3.5 h-3.5'
                )}
              </span>

              <span
                className={`font-display leading-none tracking-[-0.015em] ${
                  isCenter
                    ? 'text-[14px] sm:text-[15.5px] font-bold text-[#F6EAD0] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]'
                    : 'text-[12px] sm:text-[13px] font-medium'
                }`}
              >
                {item.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
