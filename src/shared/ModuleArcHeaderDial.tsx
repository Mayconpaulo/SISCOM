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
  const [containerWidth, setContainerWidth] = useState<number>(480);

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

  // Scrubber & direct arc drag state
  const scrubberDraggingRef = useRef<boolean>(false);
  const scrubberStartXRef = useRef<number>(0);
  const scrubberLastXRef = useRef<number>(0);
  const scrubberDxRef = useRef<number>(0);

  const arcDraggingRef = useRef<boolean>(false);
  const arcStartXRef = useRef<number>(0);
  const arcStartPosRef = useRef<number>(activeIndex);
  const arcMovedRef = useRef<boolean>(false);

  const wheelCommitTimerRef = useRef<number | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const activeScreenRef = useRef(activeScreen);
  activeScreenRef.current = activeScreen;

  const [renderPos, setRenderPos] = useState<number>(activeIndex);
  const [handleOffset, setHandleOffset] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);

  // Measure container width so arc radius adapts cleanly on mobile, tablet, and desktop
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

      if (scrubberDraggingRef.current) {
        // Continuous jog-shuttle spin when holding the micro-bar pushed to left/right
        const dx = scrubberDxRef.current;
        const deadzone = 18;
        if (Math.abs(dx) > deadzone) {
          const excess = Math.min(72, Math.abs(dx) - deadzone);
          const speed = 1.4 + (excess / 72) * 3.1; // items per second
          const dir = dx > 0 ? 1 : -1;
          positionRef.current += dir * speed * dt;
          targetRef.current = positionRef.current;
          setRenderPos(positionRef.current);
        }
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      if (arcDraggingRef.current) {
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
      const stiffness = 240;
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

  // Sync external activeScreen changes along the shortest circular arc
  useEffect(() => {
    if (items.length === 0) return;
    if (scrubberDraggingRef.current || arcDraggingRef.current) return;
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
      if (arcMovedRef.current) {
        arcMovedRef.current = false;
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

  // Micro-scrubber bar pointer handlers (right below the centered module)
  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (items.length <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubberDraggingRef.current = true;
    scrubberStartXRef.current = e.clientX;
    scrubberLastXRef.current = e.clientX;
    scrubberDxRef.current = 0;
    velocityRef.current = 0;
    setIsScrubbing(true);
    setHandleOffset(0);
    ensureAnimationLoop();
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubberDraggingRef.current) return;
    const totalDx = e.clientX - scrubberStartXRef.current;
    const stepDx = e.clientX - scrubberLastXRef.current;
    scrubberLastXRef.current = e.clientX;
    scrubberDxRef.current = totalDx;
    const clampedVisual = Math.max(-24, Math.min(24, totalDx * 0.55));
    setHandleOffset(clampedVisual);

    // Smooth incremental scrubbing with zero jump when changing direction
    positionRef.current += stepDx / 56;
    targetRef.current = positionRef.current;
    setRenderPos(positionRef.current);
  };

  const finishScrubberDrag = () => {
    if (!scrubberDraggingRef.current) return;
    scrubberDraggingRef.current = false;
    scrubberDxRef.current = 0;
    setIsScrubbing(false);
    setHandleOffset(0);
    commitIndex(positionRef.current);
    ensureAnimationLoop();
  };

  // Optional swipe directly on the arc strip itself
  const handleArcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (items.length <= 1) return;
    if ((e.target as HTMLElement).closest('[data-arc-scrubber="true"]')) return;
    arcDraggingRef.current = true;
    arcMovedRef.current = false;
    arcStartXRef.current = e.clientX;
    arcStartPosRef.current = positionRef.current;
    velocityRef.current = 0;
  };

  const handleArcPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!arcDraggingRef.current) return;
    const dx = e.clientX - arcStartXRef.current;
    if (Math.abs(dx) > 6) {
      arcMovedRef.current = true;
      // Natural swipe: dragging finger/mouse left brings right items into center
      positionRef.current = arcStartPosRef.current - dx / 105;
      targetRef.current = positionRef.current;
      setRenderPos(positionRef.current);
    }
  };

  const finishArcDrag = () => {
    if (!arcDraggingRef.current) return;
    const moved = arcMovedRef.current;
    arcDraggingRef.current = false;
    if (moved) {
      commitIndex(positionRef.current);
      ensureAnimationLoop();
      window.setTimeout(() => {
        arcMovedRef.current = false;
      }, 60);
    }
  };

  // Mouse wheel / trackpad horizontal glide over the arc
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (items.length <= 1) return;
    const primaryDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(primaryDelta) < 2) return;
    e.preventDefault();
    const step = Math.max(-0.55, Math.min(0.55, primaryDelta / 170));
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

  const isCompact = containerWidth < 320;
  const isMedium = containerWidth >= 320 && containerWidth < 520;
  const maxVisibleDelta = isCompact ? 1.85 : isMedium ? 2.45 : 3.2;
  const stepAngleDeg = isCompact ? 22 : isMedium ? 17.5 : 14.5;
  const radiusX = isCompact
    ? Math.max(195, containerWidth * 1.15)
    : isMedium
      ? Math.max(300, containerWidth * 0.94)
      : Math.min(540, Math.max(390, containerWidth * 0.88));
  const radiusY = isCompact ? 68 : isMedium ? 96 : 126;

  // Compute visible circular slots around current continuous position
  const visibleSlots = useMemo(() => {
    if (items.length === 0) return [];
    const base = Math.round(renderPos);
    const halfSpan = Math.min(Math.ceil(maxVisibleDelta) + 1, Math.floor(items.length / 2));
    const slots: Array<{
      slotKey: string;
      item: ArcModuleItem;
      itemIndex: number;
      delta: number;
    }> = [];

    // Avoid duplicating the exact same item when total items is very small
    const seenIndices = new Set<number>();
    for (let offset = -halfSpan; offset <= halfSpan; offset++) {
      const virtualIndex = base + offset;
      const itemIndex = wrapModulo(virtualIndex, items.length);
      if (items.length < 5 && seenIndices.has(itemIndex)) continue;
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

  const centeredPreviewIndex = wrapModulo(Math.round(renderPos), Math.max(1, items.length));
  const centeredItem = items[centeredPreviewIndex] ?? items[activeIndex];

  return (
    <div
      ref={containerRef}
      onPointerDown={handleArcPointerDown}
      onPointerMove={handleArcPointerMove}
      onPointerUp={finishArcDrag}
      onPointerCancel={finishArcDrag}
      onWheel={handleWheel}
      aria-label="Arco de navegação entre funções do SISCOM"
      className="relative flex-1 min-w-0 h-full flex flex-col items-center justify-center select-none overflow-hidden"
    >
      {/* Whisper-thin curved arc compass hairline behind the module names */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 58"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-0 w-full h-[54px] opacity-65"
      >
        <defs>
          <linearGradient id="siscomArcHairline" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(201,169,97,0)" />
            <stop offset="22%" stopColor="rgba(131,180,153,0.16)" />
            <stop offset="50%" stopColor="rgba(231,197,128,0.34)" />
            <stop offset="78%" stopColor="rgba(131,180,153,0.16)" />
            <stop offset="100%" stopColor="rgba(201,169,97,0)" />
          </linearGradient>
        </defs>
        <path
          d="M 10 52 Q 300 4 590 52"
          fill="none"
          stroke="url(#siscomArcHairline)"
          strokeWidth="1"
        />
      </svg>

      {/* Curved Arc Strip with Smoky Edge Fade Mask */}
      <div
        className="relative w-full h-[46px] flex items-center justify-center"
        style={{
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.22) 9%, rgba(0,0,0,0.82) 24%, #000 38%, #000 62%, rgba(0,0,0,0.82) 76%, rgba(0,0,0,0.22) 91%, transparent 100%)',
          maskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.22) 9%, rgba(0,0,0,0.82) 24%, #000 38%, #000 62%, rgba(0,0,0,0.82) 76%, rgba(0,0,0,0.22) 91%, transparent 100%)',
        }}
      >
        {visibleSlots.map(({ slotKey, item, itemIndex, delta }) => {
          const absDelta = Math.abs(delta);
          const thetaRad = (delta * stepAngleDeg * Math.PI) / 180;
          const x = Math.sin(thetaRad) * radiusX;
          const y = (1 - Math.cos(thetaRad)) * radiusY;
          const tiltDeg = delta * (isCompact ? 7 : 5.2);
          const scale = Math.max(0.62, 1 - absDelta * 0.13);
          const opacity = Math.max(0.05, 1 - absDelta * 0.31);
          const blurPx = absDelta <= 0.45 ? 0 : Math.min(3.4, (absDelta - 0.45) * 1.15);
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
                zIndex: Math.round(30 - absDelta * 8),
              }}
              className={`group absolute inline-flex items-center gap-2 px-2 py-1 rounded-xl whitespace-nowrap cursor-pointer transition-colors duration-150 focus:outline-none ${
                isCenter
                  ? 'text-[#F6EAD0]'
                  : 'text-[#9DB0A5] hover:text-[#EAF2ED]'
              }`}
            >
              <span
                className={`flex items-center justify-center shrink-0 rounded-xl transition-all duration-150 ${
                  isCenter
                    ? 'siscom-icon-vessel w-7 h-7 sm:w-8 sm:h-8 text-[#E7C580] shadow-[0_0_16px_-4px_rgba(231,197,128,0.45)]'
                    : 'w-5 h-5 sm:w-6 sm:h-6 text-[#9AB0A3]/80 group-hover:text-[#DFBC75]'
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
                    ? 'text-[13.5px] sm:text-[15.5px] font-bold text-[#F6EAD0] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]'
                    : 'text-[11.5px] sm:text-[12.5px] font-medium'
                }`}
              >
                {item.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tiny Tactile Micro-Scrubber Bar right beneath the centered function */}
      {items.length > 1 && (
        <div
          data-arc-scrubber="true"
          role="slider"
          tabIndex={0}
          aria-label={`Girar arco de funções (atual: ${centeredItem?.title ?? ''})`}
          aria-valuemin={1}
          aria-valuemax={items.length}
          aria-valuenow={centeredPreviewIndex + 1}
          aria-valuetext={centeredItem?.title ?? ''}
          title="Arraste para a direita ou esquerda para girar pelas funções"
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleScrubberPointerMove}
          onPointerUp={finishScrubberDrag}
          onPointerCancel={finishScrubberDrag}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              commitIndex(positionRef.current + 1);
              ensureAnimationLoop();
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              commitIndex(positionRef.current - 1);
              ensureAnimationLoop();
            }
          }}
          className="group relative -mt-0.5 mb-0.5 flex items-center justify-center w-[96px] h-[16px] touch-none cursor-grab active:cursor-grabbing focus:outline-none"
        >
          {/* Subtle micro rail */}
          <span
            aria-hidden="true"
            className={`w-[72px] h-[5px] rounded-full border transition-all duration-150 ${
              isScrubbing
                ? 'bg-black/45 border-[#E7C580]/40'
                : 'bg-white/[0.06] border-white/[0.1] group-hover:border-[#E7C580]/30'
            }`}
          />
          {/* Draggable tiny glowing center handle */}
          <span
            aria-hidden="true"
            style={{
              transform: `translate3d(${handleOffset.toFixed(1)}px, 0, 0)`,
              transition: isScrubbing ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`absolute h-[4px] rounded-full transition-[width,background-color,box-shadow] duration-150 ${
              isScrubbing
                ? 'w-9 bg-[#F2D492] shadow-[0_0_12px_rgba(231,197,128,0.85)]'
                : 'w-7 bg-gradient-to-r from-[#83B499]/80 via-[#E7C580] to-[#83B499]/80 group-hover:w-8 group-hover:shadow-[0_0_8px_rgba(231,197,128,0.55)]'
            }`}
          />
        </div>
      )}
    </div>
  );
};
