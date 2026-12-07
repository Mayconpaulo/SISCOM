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
  ArrowUpRight,
  ExternalLink,
  ListTodo,
  LogOut,
  Settings,
  User,
} from 'lucide-react';
import heroBackdropImg from '../assets/images/siscom_operational_montage_1795291140833.jpg';
import { CommandSearch } from '../components/ui/command-search';
import { SpotlightCard } from '../components/ui/spotlight-card';
import type { UserAccount } from './auth/authService';
import { signOutCurrentUser } from './auth/authService';
import { PWAInstallButton } from './pwa/PWAComponents';
import { HomeAgendaPreview } from '../modules/agenda/HomeAgendaPreview';
import { useDemandas } from '../modules/demandas/DemandasContext';
import { DemandasNotificationBell } from '../modules/demandas/DemandasNotificationBell';
import { HomeDemandasWidgets } from '../modules/demandas/HomeDemandasWidgets';
import {
  ActiveScreen,
  FeatureModuleDefinition,
} from '../modules/registry';
import {
  CREST_LAYOUT_TRANSITION,
  MODULE_EXPAND_TRANSITION,
  MODULE_LOCKUP_TRANSITION,
  SISCOM_EASE,
} from '../shared/motion';
import { SiscomAlert } from '../shared/ui';
import { useTabletPortrait } from '../shared/useTabletPortrait';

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
  accessNotice: string | null;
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
  const { setPanelOpen: setDemandasPanelOpen } = useDemandas();
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const prefersReducedMotion = useReducedMotion();
  const isTabletPortrait = useTabletPortrait();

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

  const matchesDemandasQuery = useMemo(() => {
    if (!normalizedQuery) return false;
    return ['demanda', 'demandas', 'tarefa', 'tarefas', 'lembrete', 'prazo', 'notificacao'].some(
      (kw) => kw.includes(normalizedQuery) || normalizedQuery.includes(kw)
    );
  }, [normalizedQuery]);

  const totalSearchMatches = filteredCards.length + (matchesDemandasQuery ? 1 : 0);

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
      return;
    }
    if (matchesDemandasQuery) {
      setDemandasPanelOpen(true);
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
    <div className="relative z-10 flex-1 flex flex-col min-h-screen overflow-x-hidden">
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
      <motion.header
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: SISCOM_EASE }}
        className="no-print siscom-liquid-bar sticky top-0 z-20 w-full border-b border-white/[0.09]"
      >
        <div
          className={`w-full flex items-center justify-between gap-2 ${
            isTabletPortrait
              ? 'max-w-none px-4 h-[54px]'
              : 'max-w-[1340px] mx-auto px-3 sm:px-6 lg:px-8 h-[50px] sm:h-[54px] sm:gap-4'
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

          {/* Right: Notifications bell + Install + User name + Admin + Sign out */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <DemandasNotificationBell />
            <PWAInstallButton compact />

            {!isTabletPortrait && (
              <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.07] text-xs text-[#CFDAD3] whitespace-nowrap">
                <User className="w-3.5 h-3.5 text-[#D8B268] shrink-0" aria-hidden="true" />
                <span className="max-w-[148px] truncate font-medium">{account.displayName}</span>
              </div>
            )}

            {account.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                title="Configurações e Administração"
                aria-label="Configurações e Administração"
                className="relative siscom-btn siscom-btn-gold !min-h-[40px] sm:!min-h-[38px] !px-2.5 sm:!px-3.5 text-xs shrink-0"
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
                <span className="relative z-10 hidden sm:inline">Administração</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void signOutCurrentUser()}
              title="Sair"
              aria-label="Sair"
              className="siscom-btn siscom-btn-secondary !min-h-[40px] sm:!min-h-[38px] !px-2.5 sm:!px-3 text-xs text-[#D4DFD8] shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-[#9AA8A0]" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </motion.header>

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 w-full flex flex-col ${
          isTabletPortrait
            ? 'max-w-none px-4 pt-3.5 pb-4 gap-3.5'
            : 'max-w-[1340px] mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3.5 lg:pt-4 pb-3 sm:pb-4 gap-2.5 sm:gap-3.5'
        }`}
      >
        {/* Greeting + Modern Command Search */}
        <div
          className={`flex flex-col ${
            isTabletPortrait
              ? 'sm:flex-row sm:items-end sm:justify-between gap-2.5'
              : 'md:flex-row md:items-end md:justify-between gap-2 md:gap-6'
          }`}
        >
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.02, ease: SISCOM_EASE }}
            className="min-w-0 space-y-0.5"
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
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.04, ease: SISCOM_EASE }}
            className={
              isTabletPortrait
                ? 'w-full sm:w-[290px] shrink-0'
                : 'w-full md:w-[340px] lg:w-[390px] shrink-0'
            }
          >
            <CommandSearch
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={handleSearchSubmit}
              onKeyDown={handleSearchKeyDown}
            />
          </motion.div>
        </div>

        {/* Access Notice (if admin revoked a module while open) */}
        <AnimatePresence>
          {accessNotice && (
            <SiscomAlert
              tone="warning"
              onDismiss={onDismissAccessNotice}
              className="w-full"
            >
              {accessNotice}
            </SiscomAlert>
          )}
        </AnimatePresence>

        {/* Primary Focal Anchor: Interactive 21st.dev Spotlight Functions Grid */}
        <section aria-label="Ferramentas do SISCOM" className="relative">
          {visibleCards.length === 0 ? (
            <div className="siscom-home-panel rounded-2xl py-12 px-4 text-center text-sm text-[#98A9A0]">
              Nenhuma função liberada para este login no momento.
            </div>
          ) : filteredCards.length === 0 && !matchesDemandasQuery ? (
            <div className="siscom-home-panel rounded-2xl py-12 px-4 text-center space-y-3">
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
            <div
              className={
                isTabletPortrait
                  ? 'grid grid-cols-4 gap-2.5'
                  : 'grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5 sm:gap-2.5 lg:gap-3'
              }
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {filteredCards.map((card, idx) => {
                  const isHighlighted = Boolean(normalizedQuery) && idx === highlightedIdx;

                  const cardInner = (
                    <>
                      <motion.div
                        layoutId={`module-surface-${card.id}`}
                        transition={MODULE_EXPAND_TRANSITION}
                        className="absolute inset-0 rounded-xl sm:rounded-2xl pointer-events-none"
                      />

                      {/* Subtle top-right directional affordance */}
                      <span
                        aria-hidden="true"
                        className={`absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 z-10 transition-all duration-200 ${
                          card.externalUrl
                            ? 'text-[#84958C] group-hover:text-[#E7C580]'
                            : 'text-[#84958C]/0 -translate-x-0.5 translate-y-0.5 group-hover:text-[#E7C580]/85 group-hover:translate-x-0 group-hover:translate-y-0'
                        }`}
                      >
                        {card.externalUrl ? (
                          <ExternalLink className={isTabletPortrait ? 'w-3 h-3' : 'w-2.5 h-2.5 sm:w-3 sm:h-3'} />
                        ) : (
                          <ArrowUpRight className={isTabletPortrait ? 'w-3.5 h-3.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} />
                        )}
                      </span>

                      <motion.div
                        layoutId={`module-icon-${card.id}`}
                        transition={MODULE_LOCKUP_TRANSITION}
                        className={`relative z-10 siscom-icon-vessel shrink-0 flex items-center justify-center text-[#DFBC75] group-hover:text-[#F5D896] ${
                          isTabletPortrait
                            ? 'w-9 h-9 rounded-xl'
                            : 'w-7 h-7 sm:w-9 sm:h-9 lg:w-10 lg:h-10 rounded-lg sm:rounded-xl'
                        }`}
                      >
                        {card.renderIcon(
                          isTabletPortrait ? 'w-5 h-5' : 'w-4 h-4 sm:w-5 sm:h-5 lg:w-[22px] lg:h-[22px]'
                        )}
                      </motion.div>

                      <div className="relative z-10 w-full min-w-0 px-0.5">
                        <motion.span
                          layoutId={`module-title-${card.id}`}
                          transition={MODULE_LOCKUP_TRANSITION}
                          className={`block font-display font-semibold tracking-[-0.01em] text-[#F2F6F3] group-hover:text-[#FAF0D7] transition-colors duration-150 leading-tight text-center truncate ${
                            isTabletPortrait
                              ? 'text-[13px]'
                              : 'text-[11px] sm:text-[13px] lg:text-[13.5px]'
                          }`}
                        >
                          {card.title}
                        </motion.span>
                      </div>
                    </>
                  );

                  const cardClasses = isTabletPortrait
                    ? 'rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center text-center gap-2 min-h-[82px]'
                    : 'rounded-xl sm:rounded-2xl px-1.5 py-2 sm:px-3 sm:py-2.5 lg:px-3 lg:py-3 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 min-h-[62px] sm:min-h-[78px] lg:min-h-[84px]';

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
                      index={idx}
                      highlighted={isHighlighted}
                      className={cardClasses}
                    >
                      {cardInner}
                    </SpotlightCard>
                  );
                })}

                {/* Direct Demandas shortcut when searched */}
                {matchesDemandasQuery && (
                  <SpotlightCard
                    key="demandas-shortcut"
                    onClick={() => setDemandasPanelOpen(true)}
                    index={filteredCards.length}
                    highlighted={
                      Boolean(normalizedQuery) && highlightedIdx === filteredCards.length
                    }
                    className={
                      isTabletPortrait
                        ? 'rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center text-center gap-2 min-h-[82px]'
                        : 'rounded-xl sm:rounded-2xl px-1.5 py-2 sm:px-3 sm:py-2.5 lg:px-3 lg:py-3 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 min-h-[62px] sm:min-h-[78px] lg:min-h-[84px]'
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 z-10 text-[#84958C]/0 -translate-x-0.5 translate-y-0.5 group-hover:text-[#E7C580]/85 group-hover:translate-x-0 group-hover:translate-y-0 transition-all duration-200"
                    >
                      <ArrowUpRight className={isTabletPortrait ? 'w-3.5 h-3.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} />
                    </span>

                    <div
                      className={`relative z-10 siscom-icon-vessel shrink-0 flex items-center justify-center text-[#DFBC75] group-hover:text-[#F5D896] ${
                        isTabletPortrait
                          ? 'w-9 h-9 rounded-xl'
                          : 'w-7 h-7 sm:w-9 sm:h-9 lg:w-10 lg:h-10 rounded-lg sm:rounded-xl'
                      }`}
                    >
                      <ListTodo
                        className={isTabletPortrait ? 'w-5 h-5' : 'w-4 h-4 sm:w-5 sm:h-5 lg:w-[22px] lg:h-[22px]'}
                      />
                    </div>

                    <div className="relative z-10 w-full min-w-0 px-0.5">
                      <span
                        className={`block font-display font-semibold tracking-[-0.01em] text-[#F2F6F3] group-hover:text-[#FAF0D7] transition-colors duration-150 leading-tight text-center truncate ${
                          isTabletPortrait
                            ? 'text-[13px]'
                            : 'text-[11px] sm:text-[13px] lg:text-[13.5px]'
                        }`}
                      >
                        Demandas
                      </span>
                    </div>
                  </SpotlightCard>
                )}
              </AnimatePresence>
            </div>
          )}
        </section>

        {/* Quiet Secondary Operational Strip: Agenda & Demandas */}
        <section
          aria-label="Agenda e Demandas"
          className={`${
            isTabletPortrait ? 'pt-3' : 'pt-2.5 sm:pt-3'
          } border-t border-white/[0.08]`}
        >
          <div
            className={`grid items-stretch ${
              isTabletPortrait
                ? `gap-3 ${hasAgendaAccess ? 'grid-cols-2' : 'grid-cols-1'}`
                : `grid-cols-1 gap-2 sm:gap-3 lg:gap-3.5 ${hasAgendaAccess ? 'sm:grid-cols-2' : ''}`
            }`}
          >
            {hasAgendaAccess && (
              <HomeAgendaPreview
                onOpenAgenda={() => onNavigate('agenda')}
                className="max-w-none"
                compact
              />
            )}

            <HomeDemandasWidgets
              className="max-w-none"
              compact
            />
          </div>
        </section>
      </main>

      {/* Minimalist Institutional Glass Footer */}
      <footer className="no-print siscom-liquid-bar relative z-10 mt-auto border-t border-white/[0.09]">
        <div
          className={`w-full flex items-center justify-between gap-2 text-xs text-[#95A49B] ${
            isTabletPortrait
              ? 'max-w-none px-4 py-2.5 pr-20 flex-row'
              : 'max-w-[1340px] mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 pb-20 md:py-2.5 flex-col md:flex-row'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <img
              src={BATTALION_CREST_SRC}
              alt=""
              aria-hidden="true"
              className="h-5 w-auto object-contain shrink-0 select-none"
            />
            <span className="font-display font-semibold tracking-wider text-[#E8EEEA]">
              SISCOM
            </span>
            <span aria-hidden="true" className="text-[#C9A961]/45">
              ·
            </span>
            <span>1º BI Mec (Es)</span>
          </div>

          <p className="italic text-[11.5px] text-[#BFB6A2] text-center">
            “Sozinhos vamos mais rápido, mas juntos vamos mais longe.”
          </p>

          <div className="flex items-center gap-2 text-[#8E9D95]">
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
