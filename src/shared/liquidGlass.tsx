import React, { useEffect, useState } from 'react';

export type GlassQualityTier = 'high' | 'medium' | 'low';

export interface GlassHardwareProfile {
  tier: GlassQualityTier;
  refract: boolean;
}

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
  userAgentData?: {
    mobile?: boolean;
    brands?: Array<{ brand: string; version: string }>;
  };
}

const LOW_END_GPU_PATTERN =
  /swiftshader|llvmpipe|software|basic render|mali-4\d\d|mali-t\d+|mali-g3\d|mali-g5[0-2]|adreno\s*\(tm\)\s*[2-5]\d\d|adreno\s*\(tm\)\s*61[0-9]|powervr\s*(ge|sgx|rogue\s*ge8)/i;

const FLAGSHIP_MOBILE_GPU_PATTERN =
  /adreno\s*\(tm\)\s*(6[5-9]\d|[7-9]\d\d)|immortalis|mali-g7[1-9]\d|mali-g[8-9]\d\d|xclipse\s*9\d\d|apple\s*gpu/i;

function probeGpuRenderer(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext('webgl2', {
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', {
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      }) as WebGLRenderingContext | null);

    if (!gl) return null;

    let renderer: string | null = null;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === 'string' && raw.trim()) {
        renderer = raw.trim();
      }
    }
    if (!renderer) {
      const fallback = gl.getParameter(gl.RENDERER);
      if (typeof fallback === 'string' && fallback.trim()) {
        renderer = fallback.trim();
      }
    }

    // Release temporary probe context promptly
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return renderer;
  } catch {
    return null;
  }
}

function supportsChromiumSvgBackdrop(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  if (!CSS.supports('backdrop-filter', 'blur(2px)')) return false;

  const nav = navigator as NavigatorWithDeviceHints;
  const brands = nav.userAgentData?.brands;
  if (Array.isArray(brands) && brands.length > 0) {
    return brands.some((b) => /chrom|edge|opera|samsung/i.test(b.brand));
  }

  const ua = navigator.userAgent || '';
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isIosWebKit = /iPhone|iPad|iPod/i.test(ua);
  const isChromium = /Chrome|Chromium|Edg|SamsungBrowser|OPR/i.test(ua);
  return isChromium && !isFirefox && !isIosWebKit;
}

function isMobileOrTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithDeviceHints;
  if (typeof nav.userAgentData?.mobile === 'boolean') {
    return nav.userAgentData.mobile;
  }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return coarse || mobileUa;
}

/**
 * Evaluates RAM, CPU cores, GPU tier, OS transparency/data-saver flags, and
 * browser backdrop refraction support to choose the optimal Liquid Glass tier.
 */
export function detectInitialGlassProfile(): GlassHardwareProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { tier: 'high', refract: false };
  }

  const nav = navigator as NavigatorWithDeviceHints;
  const reducedTransparency =
    window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches ?? false;
  const saveData = Boolean(nav.connection?.saveData);

  if (reducedTransparency || saveData) {
    return { tier: 'low', refract: false };
  }

  const deviceMemory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cores =
    typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : null;
  const gpuRenderer = probeGpuRenderer();
  const mobile = isMobileOrTouchDevice();
  const canRefract = supportsChromiumSvgBackdrop();

  // Explicit software or entry-level GPU always stays lightweight for 60fps fluidity
  if (gpuRenderer && LOW_END_GPU_PATTERN.test(gpuRenderer)) {
    return { tier: 'low', refract: false };
  }

  // Low RAM or very limited CPU cores -> lightweight mode
  if (
    (deviceMemory !== null && deviceMemory <= 2) ||
    (cores !== null && cores <= 2) ||
    (mobile && cores !== null && cores <= 4 && (deviceMemory === null || deviceMemory <= 4))
  ) {
    return { tier: 'low', refract: false };
  }

  const isFlagshipMobileGpu = Boolean(gpuRenderer && FLAGSHIP_MOBILE_GPU_PATTERN.test(gpuRenderer));

  if (mobile) {
    // High-RAM Android phones (W3C deviceMemory caps 8/12/16GB at 8) or upper-tier GPU + 6+ cores
    if (
      (deviceMemory !== null && deviceMemory >= 8 && (cores === null || cores >= 6)) ||
      (deviceMemory !== null && deviceMemory >= 4 && isFlagshipMobileGpu && (cores === null || cores >= 6))
    ) {
      return { tier: 'high', refract: canRefract };
    }

    // Modern iPhones / iPads (Safari hides deviceMemory; Apple GPU + 3x Retina or 6+ cores -> high, guarded by FPS watchdog)
    const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const dpr = window.devicePixelRatio || 1;
    if (isAppleMobile && (dpr >= 3 || (cores !== null && cores >= 6) || isFlagshipMobileGpu)) {
      return { tier: 'high', refract: false };
    }

    // Mid-range smartphones (typically 4GB RAM, 6-8 cores, standard GPU)
    if (
      (deviceMemory !== null && deviceMemory >= 4) ||
      (cores !== null && cores >= 6)
    ) {
      return { tier: 'medium', refract: false };
    }

    return { tier: 'low', refract: false };
  }

  // Desktop / Laptop
  if (deviceMemory !== null && deviceMemory <= 4 && cores !== null && cores <= 4) {
    return { tier: 'medium', refract: false };
  }

  return { tier: 'high', refract: canRefract };
}

export function applyGlassProfileToRoot(profile: GlassHardwareProfile): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-siscom-glass-tier', profile.tier);
  root.setAttribute('data-siscom-glass-refract', profile.refract ? 'true' : 'false');
}

function stepDownTier(tier: GlassQualityTier): GlassQualityTier {
  if (tier === 'high') return 'medium';
  return 'low';
}

const LIQUID_GLASS_CONTROL_SELECTOR =
  '.siscom-btn-primary, .siscom-btn-secondary, .siscom-btn-gold, .siscom-btn-danger, .siscom-tab-lens, .siscom-apple-glass-selected, .siscom-liquid-chip, .siscom-liquid-orb';

// Run synchronous initial calibration once when module loads to avoid any visual flash
let cachedInitialProfile: GlassHardwareProfile | null = null;
function getOrInitProfile(): GlassHardwareProfile {
  if (!cachedInitialProfile) {
    cachedInitialProfile = detectInitialGlassProfile();
    applyGlassProfileToRoot(cachedInitialProfile);
  }
  return cachedInitialProfile;
}

if (typeof document !== 'undefined') {
  getOrInitProfile();
}

/**
 * Mounts once at the root of SISCOM:
 * 1. Keeps HTML optical quality attributes synced with hardware + OS preferences.
 * 2. Drives a zero-jank, single-element local specular reflection on ONLY the active
 *    hovered/tapped button or selected tab (never writes to <html> or repaints on scroll).
 * 3. Runs a lightweight active-interaction FPS safeguard so throttled/low-power phones
 *    automatically step down one tier for guaranteed 60fps fluidity.
 */
export const SiscomLiquidGlassEngine: React.FC = () => {
  const [profile, setProfile] = useState<GlassHardwareProfile>(() => getOrInitProfile());

  useEffect(() => {
    applyGlassProfileToRoot(profile);
  }, [profile]);

  // React dynamically to OS reduced-transparency changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const handleChange = () => {
      const refreshed = detectInitialGlassProfile();
      cachedInitialProfile = refreshed;
      setProfile(refreshed);
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    return undefined;
  }, []);

  // Zero-jank single-control specular reflection driver (only mutates the ONE active button, never <html>)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (profile.tier === 'low') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let pendingRaf = 0;
    let activeTarget: HTMLElement | null = null;
    let localX = 50;
    let localY = 20;

    const flush = () => {
      pendingRaf = 0;
      if (!activeTarget) return;
      activeTarget.style.setProperty('--lg-x', `${localX.toFixed(1)}%`);
      activeTarget.style.setProperty('--lg-y', `${localY.toFixed(1)}%`);
      activeTarget.style.setProperty('--lg-hover', '1');
    };

    const clearActiveTarget = () => {
      if (pendingRaf) {
        window.cancelAnimationFrame(pendingRaf);
        pendingRaf = 0;
      }
      if (activeTarget) {
        activeTarget.style.setProperty('--lg-hover', '0');
        activeTarget = null;
      }
    };

    const updateSingleTarget = (clientX: number, clientY: number, eventTarget: EventTarget | null) => {
      const el =
        eventTarget instanceof Element
          ? eventTarget.closest<HTMLElement>(LIQUID_GLASS_CONTROL_SELECTOR)
          : null;

      if (!el) {
        if (activeTarget) clearActiveTarget();
        return;
      }

      if (el !== activeTarget) {
        if (activeTarget) {
          activeTarget.style.setProperty('--lg-hover', '0');
        }
        activeTarget = el;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        localX = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
        localY = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
        if (!pendingRaf) {
          pendingRaf = window.requestAnimationFrame(flush);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      updateSingleTarget(e.clientX, e.clientY, e.target);
    };

    const handlePointerDown = (e: PointerEvent) => {
      updateSingleTarget(e.clientX, e.clientY, e.target);
    };

    const handlePointerUp = () => {
      if (activeTarget && window.matchMedia?.('(pointer: coarse)').matches) {
        clearActiveTarget();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    window.addEventListener('blur', clearActiveTarget);

    return () => {
      clearActiveTarget();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', clearActiveTarget);
    };
  }, [profile.tier]);

  // Lightweight active-interaction FPS safeguard:
  // Only samples during real user scrolling/pointer activity; disconnects immediately after sampling.
  useEffect(() => {
    if (typeof window === 'undefined' || profile.tier === 'low') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let rafId = 0;
    let activeSampling = false;
    let finished = false;
    let lastTs = 0;
    let slowFrames = 0;
    let totalSamples = 0;
    const TARGET_SAMPLES = 48;

    const stopSampling = () => {
      activeSampling = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      if (finished || document.visibilityState !== 'visible') {
        stopSampling();
        return;
      }

      if (lastTs > 0) {
        const dt = now - lastTs;
        // Ignore idle gaps or tab switches (> 110ms)
        if (dt > 4 && dt < 110) {
          totalSamples += 1;
          // Frame longer than ~25ms (< 40fps)
          if (dt > 25) {
            slowFrames += 1;
          }
        }
      }
      lastTs = now;

      if (totalSamples >= TARGET_SAMPLES) {
        finished = true;
        stopSampling();
        // Step down only if > 42% of actively rendered frames were slow (e.g. thermal throttle / Low Power Mode)
        if (slowFrames / totalSamples >= 0.42) {
          setProfile((prev) => {
            const nextTier = stepDownTier(prev.tier);
            const next: GlassHardwareProfile = {
              tier: nextTier,
              refract: false,
            };
            cachedInitialProfile = next;
            return next;
          });
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const triggerSample = () => {
      if (finished || activeSampling || document.visibilityState !== 'visible') return;
      activeSampling = true;
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('scroll', triggerSample, { passive: true, capture: true });
    window.addEventListener('pointerdown', triggerSample, { passive: true });

    return () => {
      finished = true;
      stopSampling();
      window.removeEventListener('scroll', triggerSample, true);
      window.removeEventListener('pointerdown', triggerSample);
    };
  }, [profile.tier]);

  return null;
};
