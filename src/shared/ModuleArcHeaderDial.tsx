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
  /** Width (in px from left edge of header) reserved for left controls so the arc never overlaps them. */
  leftSafePx?: number;
  /** Width (in px from right edge of header) reserved for right controls so the arc never overlaps them. */
  rightSafePx?: number;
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
  leftSafePx = 72,
  rightSafePx = 72,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fullWidth, setFullWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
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
  const [detentTick, setDetentTick] = useState<number>(0);
  const lastSnappedIdxRef = useRef<number>(activeIndex);

  // Magnetic center detent + whisper-light mobile haptic tick when crossing/locking into center
  const snappedCenterIdx = items.length > 0 ? wrapModulo(Math.round(renderPos), items.length) : 0;
  useEffect(() => {
    if (items.length <= 1) return;
    if (snappedCenterIdx === lastSnappedIdxRef.current) return;
    lastSnappedIdxRef.current = snappedCenterIdx;
    setDetentTick((tick) => tick + 1);
    if (
      dragActiveRef.current &&
      !prefersReducedMotion &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(6);
      } catch {
        // Ignore browsers blocking vibration without gesture
      }
    }
  }, [snappedCenterIdx, items.length, prefersReducedMotion]);

  // Measure full header width so x = 0 stays locked to the exact 50% horizontal center of the page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setFullWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isMobile = fullWidth < 640;
  const isTablet = fullWidth >= 640 && fullWidth < 1024;
  const slotSpacing = isMobile ? 118 : isTablet ? 142 : 162;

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

  // Direct mouse & touch drag across the arc strip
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
      dragVelItemsPerSecRef.current = dragVelItemsPerSecRef.current * 0.6 + instantVel * 0.4;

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

  // Page-centered safe corridor geometry:
  // x = 0 is ALWAYS locked to fullWidth / 2 (exact horizontal center of the page),
  // while the smoky left/right fade boundaries stop cleanly before side buttons.
  const centerX = fullWidth / 2;
  const maxSafeClip = Math.max(48, centerX - 74);
  const leftClip = Math.min(maxSafeClip, Math.max(12, leftSafePx));
  // On mobile phones, mirror the left safe clip on the right so the fade is symmetrical around center
  const rawRightClip = isMobile ? Math.max(rightSafePx, leftClip) : rightSafePx;
  const rightClip = Math.min(maxSafeClip, Math.max(12, rawRightClip));

  const leftAvail = Math.max(80, centerX - leftClip);
  const rightAvail = Math.max(80, centerX - rightClip);
  const maxSideAvail = Math.max(leftAvail, rightAvail);
  // Use a symmetric reference span for the arc curve so left & right sides have identical drop, tilt, and scale
  const symmetricCurveSpan = Math.max(110, Math.min(leftAvail, rightAvail));
  const maxVisibleDelta = Math.max(2.2, (maxSideAvail + 70) / slotSpacing);
  const maxEdgeDropY = isMobile ? 11 : 14;

  // Pixel-exact smoky edge mask relative to the full header width
  const leftFade = Math.min(110, Math.max(36, leftAvail * 0.34));
  const rightFade = Math.min(110, Math.max(36, rightAvail * 0.34));
  const maskGradient = useMemo(() => {
    const l0 = Math.round(leftClip);
    const l1 = Math.round(leftClip + leftFade * 0.3);
    const l2 = Math.round(leftClip + leftFade * 0.72);
    const l3 = Math.round(leftClip + leftFade);
    const r3 = Math.round(fullWidth - rightClip - rightFade);
    const r2 = Math.round(fullWidth - rightClip - rightFade * 0.72);
    const r1 = Math.round(fullWidth - rightClip - rightFade * 0.3);
    const r0 = Math.round(fullWidth - rightClip);
    return `linear-gradient(90deg, transparent 0px, transparent ${l0}px, rgba(0,0,0,0.28) ${l1}px, rgba(0,0,0,0.85) ${l2}px, #000 ${l3}px, #000 ${r3}px, rgba(0,0,0,0.85) ${r2}px, rgba(0,0,0,0.28) ${r1}px, transparent ${r0}px, transparent 100%)`;
  }, [fullWidth, leftClip, rightClip, leftFade, rightFade]);

  // Compute visible circular slots spanning almost edge-to-edge around exact page center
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
      className={`absolute inset-0 z-10 select-none overflow-hidden touch-none ${
        items.length > 1
          ? isDragging
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : ''
      }`}
    >
      {/* Page-Centered Arc Strip with Pixel-Exact Smoky Edge Mask Stopping Before Side Buttons */}
      <div
        className="relative w-full h-full"
        style={{
          WebkitMaskImage: maskGradient,
          maskImage: maskGradient,
        }}
      >
        {visibleSlots.map(({ slotKey, item, itemIndex, delta }) => {
          const absDelta = Math.abs(delta);
          const rawX = delta * slotSpacing;
          const sideAvail = rawX < 0 ? leftAvail : rightAvail;

          // Symmetric arc geometry: identical curvature, tilt & scale on left and right of page center
          const uCurve = Math.max(-1.15, Math.min(1.15, rawX / symmetricCurveSpan));
          const absUCurve = Math.min(1, Math.abs(uCurve));

          // Local edge fade ratio so items still dissolve smoothly before reaching either side's buttons
          const absUEdge = Math.min(1, Math.abs(rawX / sideAvail));

          // Slight horizontal foreshortening only at the very outer curved tips
          const x = rawX * (1 - Math.pow(absUCurve, 3) * 0.06);

          // Near-180° flat arc through the center, curving gently downward at the tips
          const y = Math.pow(absUCurve, 2.75) * maxEdgeDropY;
          const tiltDeg = Math.sign(uCurve) * Math.pow(absUCurve, 2.1) * (isMobile ? 8.2 : 7.0);

          const scale = Math.max(0.74, 1 - Math.pow(absUCurve, 1.8) * 0.24);
          const opacity = Math.max(0.05, 1 - Math.pow(Math.max(absUCurve * 0.88, absUEdge), 2.15) * 0.9);
          const fadeU = Math.max(absUCurve * 0.9, absUEdge);
          const blurPx = fadeU <= 0.56 ? 0 : Math.min(3.1, ((fadeU - 0.56) / 0.44) * 3.1);
          const isCenter = absDelta < 0.42;
          const isOutOfSafeBounds = x < -leftAvail + 12 || x > rightAvail - 12;

          return (
            <button
              key={slotKey}
              type="button"
              onMouseEnter={() => preloadModule(item.id)}
              onFocus={() => preloadModule(item.id)}
              onClick={() => handleClickItem(item, itemIndex)}
              aria-current={isCenter ? 'page' : undefined}
              tabIndex={isOutOfSafeBounds ? -1 : 0}
              title={isCenter ? item.description : `Ir para ${item.title}`}
              style={{
                transform: `translate3d(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${(y - 1).toFixed(1)}px), 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                opacity: Number(opacity.toFixed(3)),
                filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                zIndex: Math.round(30 - absDelta * 4),
              }}
              className={`group absolute left-1/2 top-1/2 inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl whitespace-nowrap transition-colors duration-150 focus:outline-none ${
                isOutOfSafeBounds ? 'pointer-events-none' : ''
              } ${isDragging ? 'cursor-grabbing' : 'cursor-pointer'} ${
                isCenter
                  ? 'text-[#F6EAD0]'
                  : 'text-[#A3B5AB] hover:text-[#EEF5F1]'
              }`}
            >
              <span
                key={isCenter && detentTick > 0 ? `detent-${item.id}-${detentTick}` : `icon-${item.id}`}
                className={`flex items-center justify-center shrink-0 rounded-xl transition-all duration-150 ${
                  isCenter
                    ? `siscom-icon-vessel w-7 h-7 sm:w-8 sm:h-8 text-[#E7C580] shadow-[0_0_16px_-4px_rgba(231,197,128,0.45)]${
                        detentTick > 0 ? ' siscom-arc-detent-active' : ''
                      }`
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
