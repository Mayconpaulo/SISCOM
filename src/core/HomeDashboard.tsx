import React, { useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  History,
  LogOut,
  Settings,
  User,
  X,
} from 'lucide-react';
import heroBackdropImg from '../assets/images/siscom_operational_montage_1795291140833.jpg';
import { CommandSearch } from '../components/ui/command-search';
import { SpotlightCard } from '../components/ui/spotlight-card';
import type { UserAccount } from './auth/authService';
import { signOutCurrentUser } from './auth/authService';
import { PWAInstallButton } from './pwa/PWAComponents';
import {
  type HomeAgendaDensity,
  HomeAgendaPreview,
} from '../modules/agenda/HomeAgendaPreview';
import {
  ActiveScreen,
  FeatureModuleDefinition,
  preloadModule,
} from '../modules/registry';
import {
  CREST_LAYOUT_TRANSITION,
  MODULE_EXPAND_TRANSITION,
  MODULE_LOCKUP_TRANSITION,
} from '../shared/motion';
import { SiscomAlert } from '../shared/ui';
import { useTabletPortrait } from '../shared/useTabletPortrait';
import {
  SISCOM_DRAFT_META_EVENT,
  dismissHomeDraftBanner,
  formatRelativeDraftTime,
  getLatestDraftModule,
  isHomeDraftBannerDismissed,
} from '../shared/draftSessionTracker';

const BATTALION_CREST_SRC = '/assets/aistudio/373305_b7abfd86.png';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatTodayLabel(): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date());
  } catch {
    return '';
  }
}

interface HomeDashboardProps {
  account: UserAccount;
  greeting: string;
  shouldSpinCrest: boolean;
  visibleCards: readonly FeatureModuleDefinition[];
  hasAgendaAccess: boolean;
  accessNotice: { message: string; tone: 'warning' | 'success' } | null;
  onDismissAccessNotice: () => void;
  onNavigate: (screen: ActiveScreen) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  account,
  greeting,
  shouldSpinCrest,
  visibleCards,
  hasAgendaAccess,
  accessNotice,
  onDismissAccessNotice,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [agendaDensity, setAgendaDensity] = useState<HomeAgendaDensity>('light');
  const [draftTick, setDraftTick] = useState(0);
  const prefersReducedMotion = useReducedMotion();
  const isTabletPortrait = useTabletPortrait();

  useEffect(() => {
    const handleDraftMetaChange = () => {
      setDraftTick((prev) => prev + 1);
    };
    window.addEventListener(SISCOM_DRAFT_META_EVENT, handleDraftMetaChange);
    return () => {
      window.removeEventListener(SISCOM_DRAFT_META_EVENT, handleDraftMetaChange);
    };
  }, []);

  const latestDraft = useMemo(() => {
    void draftTick;
    const allowedIds = new Set(
      visibleCards.filter((card) => !card.externalUrl).map((card) => card.id)
    );
    const meta = getLatestDraftModule(account.uid, allowedIds);
    if (!meta) return null;
    if (isHomeDraftBannerDismissed(account.uid, meta.updatedAt)) return null;
    const card = visibleCards.find((item) => item.id === meta.moduleId);
    if (!card) return null;
    return { meta, card };
  }, [account.uid, visibleCards, draftTick]);

  // Scroll-driven subtle depth zoom on the preserved operational military backdrop
  const { scrollY } = useScroll();
  const smoothScrollY = useSpring(scrollY, {
    stiffness: 110,
    damping: 26,
    mass: 0.45,
  });
  const bgScale = useTransform(smoothScrollY, [0, 460], [1.02, 1.15]);

  const normalizedQuery = useMemo(() => normalizeSearch(searchQuery), [searchQuery]);
  const todayLabel = useMemo(() => formatTodayLabel(), []);

  const filteredCards = useMemo(() => {
    if (!normalizedQuery) return visibleCards;
    return visibleCards.filter((mod) => {
      const hay = normalizeSearch(
        `${mod.title} ${mod.description} ${mod.keywords.join(' ')}`
      );
      return hay.includes(normalizedQuery);
    });
  }, [visibleCards, normalizedQuery]);

  const totalSearchMatches = filteredCards.length;

  useEffect(() => {
    setHighlightedIdx(0);
  }, [normalizedQuery]);

  const openModuleCard = (card: FeatureModuleDefinition) => {
    if (card.externalUrl) {
      const link = document.createElement('a');
      link.href = card.externalUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
      return;
    }
    onNavigate(card.id);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedQuery || totalSearchMatches === 0) return;

    const safeIdx = Math.min(highlightedIdx, totalSearchMatches - 1);
    if (safeIdx < filteredCards.length) {
      openModuleCard(filteredCards[safeIdx]);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!normalizedQuery || totalSearchMatches <= 1) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % totalSearchMatches);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + totalSearchMatches) % totalSearchMatches);
    }
  };

  return (
    <div className="relative z-10 flex-1 flex flex-col min-h-[100dvh] lg:h-[100dvh] lg:overflow-y-auto overflow-x-clip">
      {/* Preserved original operational military backdrop with refined contrast scrim */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <motion.img
          src={heroBackdropImg}
          alt=""
          style={prefersReducedMotion ? undefined : { scale: bgScale }}
          className="w-full h-full object-cover object-center opacity-[0.48] sm:opacity-[0.54] select-none will-change-transform"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(6, 9, 8, 0.56) 0%, rgba(7, 11, 9, 0.54) 44%, rgba(6, 9, 8, 0.80) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(88% 76% at 50% 28%, rgba(28, 56, 42, 0.12) 0%, rgba(6, 9, 8, 0.46) 100%)',
          }}
        />
      </div>

      {/* Compact Institutional Glass Top Bar (No Traditional Menu) */}
      <header className="no-print siscom-liquid-bar sticky top-0 z-20 w-full border-b border-white/[0.09]">
        <div
          className={`w-full flex items-center justify-between gap-2 ${
            isTabletPortrait
              ? 'max-w-none px-4 h-[54px]'
              : 'max-w-[1380px] mx-auto px-3 sm:px-6 lg:px-8 h-[50px] sm:h-[54px] sm:gap-4'
          }`}
        >
          {/* Left: Institutional identity & crests */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <motion.div
                layoutId="siscom-crest"
                transition={CREST_LAYOUT_TRANSITION}
                className={`${
                  isTabletPortrait ? 'w-8 h-8' : 'w-7 h-7 sm:w-8 sm:h-8'
                } flex items-center justify-center shrink-0`}
              >
                <motion.img
                  src="/assets/logo_arma_comunicacoes.png"
                  alt="Arma de Comunicações do Exército Brasileiro"
                  referrerPolicy="no-referrer"
                  initial={shouldSpinCrest ? { rotate: -360 } : false}
                  animate={{ rotate: 0 }}
                  transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full h-full object-contain select-none"
                />
              </motion.div>

              <div className="flex flex-col leading-none min-w-0">
                <motion.h1
                  layoutId="siscom-wordmark"
                  transition={CREST_LAYOUT_TRANSITION}
                  className={`metallic-wordmark font-display font-extrabold tracking-[0.16em] uppercase ${
                    isTabletPortrait ? 'text-[18px]' : 'text-[16px] sm:text-[19px]'
                  }`}
                >
                  SISCOM
                </motion.h1>
                <span
                  className={`text-[#AEBEB5] tracking-[0.01em] mt-0.5 truncate ${
                    isTabletPortrait
                      ? 'text-[10.5px]'
                      : 'text-[9.5px] sm:text-[10.5px] max-w-[126px] sm:max-w-none'
                  }`}
                >
                  Seção de Comunicação Social
                </span>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="h-5 sm:h-7 w-px bg-white/[0.12] mx-0.5 shrink-0"
            />

            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <img
                src={BATTALION_CREST_SRC}
                alt="Brasão do 1º Batalhão de Infantaria Mecanizado (Escola)"
                className={`${
                  isTabletPortrait ? 'h-7' : 'h-6 sm:h-8'
                } w-auto object-contain shrink-0 select-none`}
              />
              {!isTabletPortrait && (
                <div className="hidden lg:flex flex-col leading-tight min-w-0">
                  <span className="text-xs font-medium text-[#E8EEEA] truncate">
                    1º Batalhão de Infantaria Mecanizado (Escola)
                  </span>
                  <span className="text-[11px] text-[#90A097] truncate">
                    Regimento Sampaio
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Install (mobile/tablet) + User name + Admin + Sign out */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />

            {!isTabletPortrait && (
              <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl siscom-liquid-chip text-xs text-[#D8E2DC] whitespace-nowrap">
                <User className="w-3.5 h-3.5 text-[#DFBC75] shrink-0" aria-hidden="true" />
                <span className="max-w-[148px] truncate font-medium">{account.displayName}</span>
              </div>
            )}

            {account.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                onMouseEnter={() => preloadModule('admin')}
                onFocus={() => preloadModule('admin')}
                title="Configurações e Administração"
                aria-label="Configurações e Administração"
                className="relative siscom-btn siscom-btn-gold !min-h-[44px] !w-[44px] sm:!min-h-[38px] sm:!w-[38px] !px-0 shrink-0"
              >
                <motion.div
                  layoutId="module-surface-admin"
                  transition={MODULE_EXPAND_TRANSITION}
                  className="absolute inset-0 rounded-xl pointer-events-none"
                />
                <motion.div
                  layoutId="module-icon-admin"
                  transition={MODULE_LOCKUP_TRANSITION}
                  className="relative z-10 flex items-center justify-center"
                >
                  <Settings className="w-4 h-4" />
                </motion.div>
              </button>
            )}

            <button
              type="button"
              onClick={() => void signOutCurrentUser()}
              title="Sair"
              aria-label="Sair"
              className="siscom-btn siscom-btn-secondary !min-h-[44px] !w-[44px] sm:!min-h-[38px] sm:!w-[38px] !px-0 text-[#D4DFD8] shrink-0"
            >
              <LogOut className="w-4 h-4 text-[#9AA8A0]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content — Balanced single-screen composition on Mobile, Tablet & Desktop */}
      <main
        className={`relative z-10 flex-1 min-h-0 w-full flex flex-col ${
          isTabletPortrait
            ? 'max-w-none px-4 pt-2.5 pb-2.5 gap-2.5'
            : 'max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-7 pt-2 sm:pt-2.5 lg:pt-3 pb-2 sm:pb-2.5 gap-2 sm:gap-2.5 lg:gap-3'
        }`}
      >
        {/* Greeting + Expandable Command Search ("Busca que abre") */}
        <div
          className={`relative shrink-0 flex ${
            isTabletPortrait
              ? 'flex-row items-end justify-between gap-2'
              : 'flex-row items-end justify-between gap-2 md:gap-5'
          }`}
        >
          <div
            className={`min-w-0 space-y-0.5 ${
              isTabletPortrait ? '' : 'pr-14 md:pr-0'
            }`}
          >
            {todayLabel && (
              <p
                className={`${
                  isTabletPortrait ? 'text-[11px]' : 'text-[10.5px] sm:text-[11px]'
                } font-medium text-[#A2B2A9] capitalize tracking-wide tabular-nums`}
              >
                {todayLabel}
              </p>
            )}
            <h2
              className={`font-display font-bold tracking-[-0.025em] leading-[1.14] text-[#F3F7F4] ${
                isTabletPortrait
                  ? 'text-[23px]'
                  : 'text-[19px] sm:text-[23px] lg:text-[26px]'
              }`}
            >
              {greeting},{' '}
              <span className="text-[#E7C580]">{account.displayName}</span>
            </h2>
          </div>

          <div
            className={
              isTabletPortrait
                ? 'w-[290px] shrink-0 flex justify-end'
                : 'max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:pointer-events-none md:static md:w-[340px] lg:w-[390px] shrink-0 flex justify-end'
            }
          >
            <CommandSearch
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={handleSearchSubmit}
              onKeyDown={handleSearchKeyDown}
            />
          </div>
        </div>

        {/* Access Notice (live feedback when admin adds or revokes a module) */}
        <AnimatePresence>
          {accessNotice && (
            <SiscomAlert
              tone={accessNotice.tone}
              onDismiss={onDismissAccessNotice}
              className="w-full"
            >
              {accessNotice.message}
            </SiscomAlert>
          )}
        </AnimatePresence>

        {/* Compact Auto-Draft Resume Strip ("Continuar de onde parou") */}
        <AnimatePresence initial={false}>
          {latestDraft && !normalizedQuery && (
            <motion.div
              key={`resume-draft-${latestDraft.meta.moduleId}`}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="shrink-0 w-full rounded-xl border border-[#DFBC75]/28 bg-black/35 backdrop-blur-md px-3 py-2 flex items-center justify-between gap-2.5 shadow-[0_10px_28px_-18px_rgba(0,0,0,0.75)]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg siscom-icon-vessel flex items-center justify-center text-[#E5C17B] shrink-0">
                  {latestDraft.card.renderIcon('w-4 h-4')}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#C8B994] uppercase tracking-[0.06em]">
                    <History className="w-3 h-3 text-[#DFBC75] shrink-0" />
                    <span>Continuar de onde parou</span>
                  </div>
                  <div className="text-xs sm:text-[13px] font-semibold text-[#F3F7F4] truncate">
                    {latestDraft.card.title}
                    <span className="font-normal text-[#9DB0A5]">
                      {' '}
                      · rascunho editado {formatRelativeDraftTime(latestDraft.meta.updatedAt)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate(latestDraft.card.id)}
                  onMouseEnter={() => preloadModule(latestDraft.card.id)}
                  onFocus={() => preloadModule(latestDraft.card.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#FFF2CE] bg-[#C9A961]/22 hover:bg-[#C9A961]/32 border border-[#DFBC75]/45 transition-colors cursor-pointer"
                >
                  <span>Retomar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissHomeDraftBanner(account.uid, latestDraft.meta.updatedAt);
                    setDraftTick((prev) => prev + 1);
                  }}
                  title="Dispensar aviso de rascunho"
                  aria-label="Dispensar aviso de rascunho"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#94A69C] hover:text-[#EEF3EF] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary Focal Anchor: Functions Grid dynamically expands to fill available screen height */}
        <section
          aria-label="Ferramentas do SISCOM"
          className="relative flex-1 min-h-0 flex flex-col"
        >
          {visibleCards.length === 0 ? (
            <div className="siscom-home-panel rounded-2xl py-10 px-4 text-center text-sm text-[#98A9A0]">
              Nenhuma função liberada para este login no momento.
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="siscom-home-panel rounded-2xl py-10 px-4 text-center space-y-3">
              <p className="text-sm text-[#DCE4DF]">
                Nenhuma função encontrada para “{searchQuery}”.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="siscom-btn siscom-btn-gold !min-h-[36px] !px-4 text-xs"
              >
                Mostrar todas as funções
              </button>
            </div>
          ) : (
            (() => {
              const isAgendaBusy = agendaDensity === 'busy';

              const cardClasses = isTabletPortrait
                ? `rounded-2xl px-3 py-3 flex flex-col items-center justify-center text-center gap-2.5 h-full ${
                    isAgendaBusy ? 'min-h-[112px]' : 'min-h-[126px]'
                  }`
                : `rounded-xl sm:rounded-2xl px-1.5 py-2 sm:px-3 sm:py-3 lg:px-4 lg:py-3.5 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2.5 lg:gap-3 h-full ${
                    isAgendaBusy
                      ? 'min-h-[76px] sm:min-h-[100px] lg:min-h-[124px]'
                      : 'min-h-[82px] sm:min-h-[112px] lg:min-h-[144px]'
                  }`;

              const iconVesselClasses = isTabletPortrait
                ? 'w-[50px] h-[50px] rounded-2xl'
                : isAgendaBusy
                  ? 'w-10 h-10 sm:w-11 sm:h-11 lg:w-[54px] lg:h-[54px] rounded-xl lg:rounded-2xl'
                  : 'w-10 h-10 sm:w-12 sm:h-12 lg:w-[60px] lg:h-[60px] rounded-xl lg:rounded-2xl';

              const iconSvgClasses = isTabletPortrait
                ? 'w-6 h-6'
                : isAgendaBusy
                  ? 'w-[22px] h-[22px] sm:w-6 sm:h-6 lg:w-7 lg:h-7'
                  : 'w-6 h-6 sm:w-6 sm:h-6 lg:w-8 lg:h-8';

              const titleClasses = isTabletPortrait
                ? 'text-[14.5px]'
                : 'text-[12.5px] sm:text-[14px] lg:text-[15.5px] xl:text-[16px]';

              const cornerPosClasses = isTabletPortrait
                ? 'top-2.5 right-2.5'
                : 'top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 lg:top-3 lg:right-3';

              return (
                <div
                  className={
                    isTabletPortrait
                      ? 'flex-1 grid grid-cols-4 auto-rows-fr gap-2.5'
                      : 'flex-1 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 auto-rows-fr gap-2 sm:gap-2.5 lg:gap-3.5'
                  }
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {filteredCards.map((card, idx) => {
                      const isHighlighted = Boolean(normalizedQuery) && idx === highlightedIdx;
                      const isInternal = !card.externalUrl;

                      const cardInner = (
                        <>
                          {isInternal && (
                            <motion.div
                              layoutId={`module-surface-${card.id}`}
                              transition={MODULE_EXPAND_TRANSITION}
                              className="absolute inset-0 rounded-xl sm:rounded-2xl pointer-events-none"
                            />
                          )}

                          {/* Subtle top-right directional affordance */}
                          <span
                            aria-hidden="true"
                            className={`absolute ${cornerPosClasses} z-10 transition-all duration-150 ${
                              card.externalUrl
                                ? 'text-[#84958C] group-hover:text-[#E7C580]'
                                : 'text-[#84958C]/0 -translate-x-0.5 translate-y-0.5 group-hover:text-[#E7C580]/85 group-hover:translate-x-0 group-hover:translate-y-0'
                            }`}
                          >
                            {card.externalUrl ? (
                              <ExternalLink className={isTabletPortrait ? 'w-3.5 h-3.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} />
                            ) : (
                              <ArrowUpRight className={isTabletPortrait ? 'w-4 h-4' : 'w-3.5 h-3.5 sm:w-4 sm:h-4'} />
                            )}
                          </span>

                          <motion.div
                            layoutId={isInternal ? `module-icon-${card.id}` : undefined}
                            transition={MODULE_LOCKUP_TRANSITION}
                            className={`relative z-10 siscom-icon-vessel shrink-0 flex items-center justify-center text-[#DFBC75] group-hover:text-[#F5D896] ${iconVesselClasses}`}
                          >
                            {card.renderIcon(iconSvgClasses)}
                          </motion.div>

                          <div className="relative z-10 w-full min-w-0 px-0.5">
                            <motion.span
                              layoutId={isInternal ? `module-title-${card.id}` : undefined}
                              transition={MODULE_LOCKUP_TRANSITION}
                              className={`block font-display font-semibold tracking-[-0.01em] text-[#F2F6F3] group-hover:text-[#FAF0D7] transition-colors duration-150 leading-tight text-center truncate ${titleClasses}`}
                            >
                              {card.title}
                            </motion.span>
                          </div>
                        </>
                      );

                      if (card.externalUrl) {
                        return (
                          <SpotlightCard
                            key={card.id}
                            href={card.externalUrl}
                            index={idx}
                            highlighted={isHighlighted}
                            className={cardClasses}
                          >
                            {cardInner}
                          </SpotlightCard>
                        );
                      }

                      return (
                        <SpotlightCard
                          key={card.id}
                          onClick={() => onNavigate(card.id)}
                          onPrefetch={() => preloadModule(card.id)}
                          index={idx}
                          highlighted={isHighlighted}
                          className={cardClasses}
                        >
                          {cardInner}
                        </SpotlightCard>
                      );
                    })}

                  </AnimatePresence>
                </div>
              );
            })()
          )}
        </section>

        {/* Quiet Adaptive Secondary Strip: Agenda (auto-adjusts space with Functions) */}
        {hasAgendaAccess && (
          <section
            aria-label="Agenda"
            onMouseEnter={() => preloadModule('agenda')}
            className="shrink-0 pt-2 border-t border-white/[0.07]"
          >
            <HomeAgendaPreview
              onOpenAgenda={() => onNavigate('agenda')}
              onDensityChange={(nextDensity) => setAgendaDensity(nextDensity)}
              className="max-w-none"
              compact
            />
          </section>
        )}
      </main>

      {/* Minimalist Institutional Glass Footer (compact clearance for floating Efetivo button) */}
      <footer className="no-print siscom-liquid-bar relative z-10 shrink-0 mt-auto border-t border-white/[0.09]">
        <div
          className={`w-full flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-[#95A49B] ${
            isTabletPortrait
              ? 'max-w-none px-4 py-2 pr-20 flex-row'
              : 'max-w-[1440px] mx-auto px-3 pr-16 sm:px-5 lg:px-7 py-2 sm:py-2 flex-col sm:flex-row'
          }`}
        >
          <div className="flex items-center gap-2">
            <img
              src={BATTALION_CREST_SRC}
              alt=""
              aria-hidden="true"
              className="h-4 sm:h-5 w-auto object-contain shrink-0 select-none"
            />
            <span className="font-display font-semibold tracking-wider text-[#E8EEEA]">
              SISCOM
            </span>
            <span aria-hidden="true" className="text-[#C9A961]/45">
              ·
            </span>
            <span>1º BI Mec (Es)</span>
          </div>

          <p className="hidden sm:block italic text-[11px] text-[#BFB6A2] text-center">
            “Sozinhos vamos mais rápido, mas juntos vamos mais longe.”
          </p>

          <div className="flex items-center gap-1.5 text-[#8E9D95]">
            <span>Seção de Comunicação Social</span>
            <span aria-hidden="true" className="text-[#C9A961]/45">
              ·
            </span>
            <span>Exército Brasileiro</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
