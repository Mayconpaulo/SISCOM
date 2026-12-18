import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { SISCOM_EASE, SISCOM_MODAL_SCRIM_CLASS } from './motion';
import { useTabletPortrait } from './useTabletPortrait';

export interface TabletCanvasBounds {
  width: number;
  height: number;
}

const TabletCanvasBoundsContext = createContext<TabletCanvasBounds | null>(null);

/**
 * Returns the live inner pixel dimensions of the center canvas pane between
 * the top and bottom bars when in Tablet Portrait mode, or null otherwise.
 */
export function useTabletCanvasBounds(): TabletCanvasBounds | null {
  return useContext(TabletCanvasBoundsContext);
}

export interface TabletWorkspaceDrawer {
  /** Legacy anchor hint (kept for compatibility; tablet options now open as a centered popup) */
  position?: 'top' | 'bottom';
  /** Alias for position */
  anchor?: 'top' | 'bottom';
  /** Concise title shown in the popup header */
  title: string;
  /** Called when backdrop, close button, or Escape is pressed */
  onClose: () => void;
  /** Panel body */
  content: React.ReactNode;
  /** Optional compact actions in the popup header */
  headerActions?: React.ReactNode;
  /** Alias for headerActions */
  headerAction?: React.ReactNode;
}

export interface WorkspaceSplitLayoutProps {
  /** Left panel: model, template structure, data and export settings */
  sidebar: React.ReactNode;
  /** Center full-height canvas (A4 sheet, preview, calendar, table) — no bars above or below */
  children: React.ReactNode;
  /** Optional right panel: text formatting, Word-style controls, typography, page zoom */
  rightSidebar?: React.ReactNode;
  /** Ergonomic horizontal top bar rendered in Tablet Portrait */
  tabletTopBar?: React.ReactNode;
  /** Ergonomic horizontal bottom bar rendered in Tablet Portrait */
  tabletBottomBar?: React.ReactNode;
  /** When only one bar exists in Tablet Portrait, choose whether it docks at top (default) or bottom */
  tabletSingleBarPosition?: 'bottom' | 'top';
  /** Optional floating popup panel opened from the tablet bars in Tablet Portrait */
  tabletDrawer?: TabletWorkspaceDrawer | null;
  /** Desktop fixed left sidebar width classes */
  sidebarWidthClass?: string;
  /** Desktop fixed right sidebar width classes */
  rightSidebarWidthClass?: string;
  /** Extra classes applied to the scrollable center workspace canvas */
  contentClassName?: string;
  /** Optional ref forwarded to the center scrollable workspace pane */
  contentRef?: React.Ref<HTMLDivElement>;
}

const TABLET_CANVAS_PAD_PX = 16; // px-2 (8px left + 8px right) & py-2 (8px top + 8px bottom)

/**
 * Unified adaptive studio workspace:
 * - Desktop / Tablet Landscape: 3-column fixed left sidebar | center canvas | right sidebar
 * - Tablet Portrait (600px–1366px portrait):
 *     • Spacious static horizontal bars (top and/or bottom) with clean breathing room and natural wrapping.
 *     • Center A4 / preview canvas auto-maximizes to fill all available space between the bars at 100% zoom.
 *     • Complex forms & option groups open inside a centered glass popup over a full-screen blurred backdrop,
 *       dismissible by tapping anywhere outside, pressing Escape, or clicking the close button.
 *     • When only one bar exists, docks at the top by default.
 * - Phone (< 600px): single-column stacked flow.
 */
export const WorkspaceSplitLayout: React.FC<WorkspaceSplitLayoutProps> = ({
  sidebar,
  children,
  rightSidebar,
  tabletTopBar,
  tabletBottomBar,
  tabletSingleBarPosition = 'top',
  tabletDrawer = null,
  sidebarWidthClass = 'lg:w-[300px] xl:w-[332px]',
  rightSidebarWidthClass = 'lg:w-[264px] xl:w-[292px]',
  contentClassName = '',
  contentRef,
}) => {
  const isTabletPortrait = useTabletPortrait();
  const rootRef = useRef<HTMLElement | null>(null);
  const paneElRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLElement | null>(null);
  const backdropPointerDownRef = useRef(false);
  const [tabletBounds, setTabletBounds] = useState<TabletCanvasBounds | null>(null);

  const setMergedContentRef = useCallback(
    (node: HTMLDivElement | null) => {
      paneElRef.current = node;
      if (typeof contentRef === 'function') {
        contentRef(node);
      } else if (contentRef && 'current' in contentRef) {
        (contentRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }
    },
    [contentRef]
  );

  useEffect(() => {
    if (!isTabletPortrait || !tabletDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        tabletDrawer.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTabletPortrait, tabletDrawer]);

  const hasCustomBars = Boolean(tabletTopBar || tabletBottomBar);
  let topContent: React.ReactNode = null;
  let bottomContent: React.ReactNode = null;

  if (hasCustomBars) {
    topContent = tabletTopBar ?? null;
    bottomContent = tabletBottomBar ?? null;
  } else if (rightSidebar) {
    topContent = sidebar;
    bottomContent = rightSidebar;
  } else if (tabletSingleBarPosition === 'bottom') {
    bottomContent = sidebar;
  } else {
    topContent = sidebar;
  }

  const hasTop = Boolean(topContent);
  const hasBottom = Boolean(bottomContent);

  // Measure center canvas bounds between the top and bottom bars in Tablet Portrait
  useEffect(() => {
    if (!isTabletPortrait) {
      setTabletBounds(null);
      return;
    }
    const pane = paneElRef.current;
    if (!pane) return;

    const measure = () => {
      const w = Math.max(0, Math.floor(pane.clientWidth - TABLET_CANVAS_PAD_PX));
      const h = Math.max(0, Math.floor(pane.clientHeight - TABLET_CANVAS_PAD_PX));
      if (w > 0 && h > 0) {
        setTabletBounds((prev) => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(pane);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isTabletPortrait, hasTop, hasBottom]);

  // Publish live bottom bar height so the global floating FAB never overlaps a 1- or 2-row bottom bar
  useEffect(() => {
    if (!isTabletPortrait || typeof document === 'undefined') {
      return;
    }

    const syncBottomOffset = () => {
      const root = rootRef.current;
      // Ignore hidden keep-alive layouts (e.g. inactive tab inside Alterações)
      if (root && root.offsetParent === null) return;
      const bar = bottomBarRef.current;
      const h = hasBottom && bar ? Math.ceil(bar.getBoundingClientRect().height) : 0;
      document.documentElement.style.setProperty('--siscom-tablet-bottom-bar-h', `${h}px`);
    };

    syncBottomOffset();
    const bar = bottomBarRef.current;
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncBottomOffset);
      if (bar) ro.observe(bar);
      if (rootRef.current) ro.observe(rootRef.current);
    }
    window.addEventListener('resize', syncBottomOffset);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncBottomOffset);
      const root = rootRef.current;
      if (!root || root.offsetParent !== null) {
        document.documentElement.style.setProperty('--siscom-tablet-bottom-bar-h', '0px');
      }
    };
  }, [isTabletPortrait, hasBottom]);

  if (isTabletPortrait) {
    const tabletPopupLayer = (
      <AnimatePresence>
        {tabletDrawer && (() => {
          const drawerActions = tabletDrawer.headerActions ?? tabletDrawer.headerAction;
          return [
            <motion.div
              key="tablet-drawer-backdrop"
              data-siscom-scrub-backdrop="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: SISCOM_EASE }}
              aria-hidden="true"
              className={`no-print fixed inset-0 z-[45] pointer-events-none ${SISCOM_MODAL_SCRIM_CLASS}`}
            />,
            <motion.div
              key="tablet-drawer-stage"
              data-siscom-scrub-overlay-root="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: SISCOM_EASE }}
              onPointerDown={(e) => {
                backdropPointerDownRef.current = e.target === e.currentTarget;
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && backdropPointerDownRef.current) {
                  tabletDrawer.onClose();
                }
                backdropPointerDownRef.current = false;
              }}
              className="no-print fixed inset-0 z-[45] flex items-center justify-center p-5 sm:p-8 cursor-pointer"
            >
              <motion.div
                key={`tablet-drawer-${tabletDrawer.title}`}
                data-siscom-scrub-panel="true"
                data-siscom-scrub-mode="overlay"
                role="dialog"
                aria-modal="true"
                aria-label={tabletDrawer.title}
                initial={{ opacity: 0, scale: 0.94, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 6 }}
                transition={{ duration: 0.18, ease: SISCOM_EASE }}
                onClick={(e) => e.stopPropagation()}
                className="metal-elevated cursor-default w-[min(88vw,520px)] max-h-[76dvh] rounded-2xl flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02] shrink-0">
                  <span className="font-display text-sm font-semibold text-[#F4E6C4] truncate">
                    {tabletDrawer.title}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {drawerActions}
                    <button
                      type="button"
                      onClick={tabletDrawer.onClose}
                      aria-label="Fechar painel"
                      className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl inline-flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto overscroll-contain">
                  {tabletDrawer.content}
                </div>
              </motion.div>
            </motion.div>,
          ];
        })()}
      </AnimatePresence>
    );

    return (
      <main
        ref={rootRef}
        className="workspace-split-container siscom-tablet-portrait-workspace relative flex-1 w-full flex flex-col h-full min-h-0 overflow-hidden print-wrapper"
      >
        {/* Top Static Horizontal Bar */}
        {hasTop && (
          <aside className="no-print siscom-tablet-bar siscom-tablet-bar-top siscom-tablet-in-top shrink-0 w-full border-b border-white/[0.11]">
            {topContent}
          </aside>
        )}

        {/* Center Independent Scroll/Zoom Sheet Canvas — Full Remaining Area for A4 */}
        <section
          data-siscom-scrub-preview="true"
          className="workspace-split-container siscom-studio-in-center relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden print-wrapper"
        >
          <div
            ref={setMergedContentRef}
            className={`workspace-scroll-pane flex-1 min-h-0 overflow-auto overscroll-contain px-2 py-2 print-wrapper ${contentClassName}`}
          >
            <TabletCanvasBoundsContext.Provider value={tabletBounds}>
              {children}
            </TabletCanvasBoundsContext.Provider>
          </div>
        </section>

        {/* Bottom Static Horizontal Bar */}
        {hasBottom && (
          <aside
            ref={bottomBarRef}
            className="no-print siscom-tablet-bar siscom-tablet-bar-bottom siscom-tablet-in-bottom shrink-0 w-full border-t border-white/[0.11]"
          >
            {bottomContent}
          </aside>
        )}

        {/* Centered Floating Glass Popup Over Full-Screen Blurred Backdrop */}
        {typeof document !== 'undefined'
          ? createPortal(tabletPopupLayer, document.body)
          : tabletPopupLayer}
      </main>
    );
  }

  const hasRightSidebar = Boolean(rightSidebar);

  return (
    <main
      data-studio-layout={hasRightSidebar ? 'three-col' : 'two-col'}
      className={`workspace-split-container ${
        hasRightSidebar ? 'siscom-studio-3col' : 'siscom-studio-2col'
      } flex-1 w-full flex flex-col lg:flex-row lg:h-full lg:min-h-0 lg:overflow-hidden print-wrapper`}
    >
      {/* Left Fixed Sidebar (Model & Structure Settings) */}
      <aside
        data-siscom-scrub-panel="true"
        data-siscom-scrub-mode="stacked"
        className={`no-print w-full ${sidebarWidthClass} shrink-0 p-3.5 sm:p-5 lg:pl-2.5 lg:pr-1 lg:py-2 lg:pb-6 lg:h-full lg:overflow-y-auto lg:overscroll-contain siscom-liquid-sidebar siscom-studio-left siscom-studio-in-left`}
      >
        {sidebar}
      </aside>

      {/* Center Full-Height Document / Preview Canvas (Nothing Above, Nothing Below) */}
      <section
        data-siscom-scrub-preview="true"
        className="workspace-split-container siscom-studio-center siscom-studio-in-center flex-1 min-w-0 flex flex-col lg:h-full lg:min-h-0 lg:overflow-hidden print-wrapper order-3 lg:order-2"
      >
        <div
          ref={setMergedContentRef}
          className={`workspace-scroll-pane flex-1 min-h-0 lg:overflow-y-auto lg:overscroll-contain px-3.5 sm:px-5 py-4 sm:py-5 pb-24 lg:px-1 lg:py-2 lg:pb-6 print-wrapper ${contentClassName}`}
        >
          <TabletCanvasBoundsContext.Provider value={null}>
            {children}
          </TabletCanvasBoundsContext.Provider>
        </div>
      </section>

      {/* Right Fixed Sidebar (Text Formatting, Word Tools, Typography & Page Settings) */}
      {rightSidebar && (
        <aside
          data-siscom-scrub-panel="true"
          data-siscom-scrub-mode="stacked"
          className={`no-print w-full ${rightSidebarWidthClass} shrink-0 px-3.5 sm:px-5 pb-3.5 sm:pb-5 lg:pl-1 lg:pr-2.5 lg:py-2 lg:pb-20 lg:h-full lg:overflow-y-auto lg:overscroll-contain siscom-liquid-sidebar-right siscom-studio-right siscom-studio-in-right order-2 lg:order-3`}
        >
          {rightSidebar}
        </aside>
      )}
    </main>
  );
};
