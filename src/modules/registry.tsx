import React, { lazy } from 'react';
import { Shield } from 'lucide-react';
import type { ModuleKey } from '../core/auth/authService';

export type ActiveScreen = 'home' | 'admin' | ModuleKey;

const ARQUIVO_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1eFGncFhMuOQBEU4Gv-NDFw8BVphTub7v?usp=drive_link';

type LazyModuleScreen = Exclude<ActiveScreen, 'home'>;

const LAZY_RELOAD_GUARD_KEY = 'siscom_lazy_chunk_reload_at';

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

async function importWithRetry(
  loader: () => Promise<{ default: React.ComponentType }>,
  attempts = 3
): Promise<{ default: React.ComponentType }> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await loader();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, i === 0 ? 250 : 750));
      }
    }
  }

  // If a deploy replaced hashed chunks while the tab was open, reload once safely
  if (typeof window !== 'undefined' && isDynamicImportError(lastError)) {
    try {
      const lastReload = Number(window.sessionStorage.getItem(LAZY_RELOAD_GUARD_KEY) || '0');
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15_000) {
        window.sessionStorage.setItem(LAZY_RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
        return new Promise(() => {
          // Keep Suspense pending while browser reloads to the latest build
        });
      }
    } catch {
      // Ignore storage restrictions and let ErrorBoundary show recovery UI
    }
  }

  throw lastError;
}

const MODULE_LOADERS: Record<LazyModuleScreen, () => Promise<{ default: React.ComponentType }>> = {
  admin: () => import('./admin/AdminPanel').then((m) => ({ default: m.AdminPanel })),
  agenda: () => import('./agenda/AgendaComsoc').then((m) => ({ default: m.AgendaComsoc })),
  alteracao: () =>
    import('./alteracao/AlteracaoGenerator').then((m) => ({ default: m.AlteracaoGenerator })),
  arquivo: () =>
    import('./arquivo/ArquivoInstitucional').then((m) => ({ default: m.ArquivoInstitucional })),
  carometro: () =>
    import('./carometro/CarometroPage').then((m) => ({ default: m.CarometroPage })),
  cartoes: () =>
    import('./cartoes/CartoesGenerator').then((m) => ({ default: m.CartoesGenerator })),
  crachas: () =>
    import('./crachas/CrachaGenerator').then((m) => ({ default: m.CrachaGenerator })),
  documentos: () =>
    import('./documentos/DocumentosVault').then((m) => ({ default: m.DocumentosVault })),
  prismas: () =>
    import('./prismas/PrismaGenerator').then((m) => ({ default: m.PrismaGenerator })),
  referencia: () =>
    import('./referencia/ReferenciaElogiosaGenerator').then((m) => ({
      default: m.ReferenciaElogiosaGenerator,
    })),
  relatorio: () =>
    import('./relatorio/RelatorioGenerator').then((m) => ({ default: m.RelatorioGenerator })),
  roteiros: () =>
    import('./roteiros/RoteirosGenerator').then((m) => ({ default: m.RoteirosGenerator })),
};

function createLazyModule(screen: LazyModuleScreen): React.LazyExoticComponent<React.ComponentType> {
  return lazy(() => importWithRetry(MODULE_LOADERS[screen]));
}

const lazyModuleCache: Record<LazyModuleScreen, React.LazyExoticComponent<React.ComponentType>> = {
  admin: createLazyModule('admin'),
  agenda: createLazyModule('agenda'),
  alteracao: createLazyModule('alteracao'),
  arquivo: createLazyModule('arquivo'),
  carometro: createLazyModule('carometro'),
  cartoes: createLazyModule('cartoes'),
  crachas: createLazyModule('crachas'),
  documentos: createLazyModule('documentos'),
  prismas: createLazyModule('prismas'),
  referencia: createLazyModule('referencia'),
  relatorio: createLazyModule('relatorio'),
  roteiros: createLazyModule('roteiros'),
};

const preloadedScreens = new Set<LazyModuleScreen>();

export function preloadModule(screen: LazyModuleScreen): void {
  if (preloadedScreens.has(screen)) return;
  preloadedScreens.add(screen);
  void MODULE_LOADERS[screen]().catch(() => {
    preloadedScreens.delete(screen);
  });
}

export function resetLazyModule(screen: LazyModuleScreen): void {
  preloadedScreens.delete(screen);
  lazyModuleCache[screen] = createLazyModule(screen);
}

const AdminPanel = lazyModuleCache.admin;
const AgendaComsoc = lazyModuleCache.agenda;
const AlteracaoGenerator = lazyModuleCache.alteracao;
const ArquivoInstitucional = lazyModuleCache.arquivo;
const CarometroPage = lazyModuleCache.carometro;
const CartoesGenerator = lazyModuleCache.cartoes;
const CrachaGenerator = lazyModuleCache.crachas;
const DocumentosVault = lazyModuleCache.documentos;
const PrismaGenerator = lazyModuleCache.prismas;
const ReferenciaElogiosaGenerator = lazyModuleCache.referencia;
const RelatorioGenerator = lazyModuleCache.relatorio;
const RoteirosGenerator = lazyModuleCache.roteiros;

function PrismaSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 45L22 18H52L42 45H12Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M42 45L52 45L47.5 30"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.58"
      />
      <path
        d="M25 28.5H41M22.5 35.5H36.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CrachaSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="14"
        y="17"
        width="36"
        height="37"
        rx="5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M26.5 10.5H37.5V17H26.5V10.5Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path d="M14 26.5H50" stroke="currentColor" strokeWidth="1.9" opacity="0.65" />
      <circle
        cx="32"
        cy="36"
        r="4.5"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M23.5 47.5C25.2 44.6 28.3 43.2 32 43.2C35.7 43.2 38.8 44.6 40.5 47.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function AlteracaoSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="15"
        y="10"
        width="34"
        height="44"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M15 21.5H49V14C49 11.7909 47.2091 10 45 10H19C16.7909 10 15 11.7909 15 14V21.5Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M15 21.5H49M32 10V21.5" stroke="currentColor" strokeWidth="1.9" opacity="0.7" />
      <path
        d="M22 30H42M22 37.5H42M22 45H34"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DocumentosSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M10 20C10 17.7909 11.7909 16 14 16H24.8L29.8 21H50C52.2091 21 54 22.7909 54 25V46C54 48.2091 52.2091 50 50 50H14C11.7909 50 10 48.2091 10 46V20Z"
        fill="currentColor"
        fillOpacity="0.11"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 32.5H45.5M18.5 39.5H35.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.82"
      />
    </svg>
  );
}

function CartoesSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="10"
        y="15"
        width="44"
        height="34"
        rx="4.5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <rect
        x="15"
        y="20"
        width="34"
        height="24"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.58"
      />
      <path
        d="M22.5 27.5H41.5M20.5 33.5H43.5M26.5 39.5H37.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RelatorioSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="14"
        y="10"
        width="36"
        height="44"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <rect x="14" y="21" width="11" height="33" fill="currentColor" fillOpacity="0.1" />
      <path d="M14 21H50M25 21V54" stroke="currentColor" strokeWidth="1.8" opacity="0.68" />
      <path
        d="M30.5 29.5H44M30.5 37H44M30.5 44.5H39.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function AgendaSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="11"
        y="15"
        width="42"
        height="38"
        rx="5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M11 26H53V20C53 17.2386 50.7614 15 48 15H16C13.2386 15 11 17.2386 11 20V26Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M22 10.5V19M42 10.5V19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M11 26H53" stroke="currentColor" strokeWidth="1.9" opacity="0.72" />
      <rect
        x="19"
        y="32"
        width="7"
        height="6"
        rx="1.5"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect x="29" y="32" width="7" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.7" opacity="0.75" />
      <rect x="39" y="32" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.7" opacity="0.75" />
      <path d="M19 44.5H35" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

function ArquivoSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M10 19C10 16.7909 11.7909 15 14 15H24.8L29.8 20H50C52.2091 20 54 21.7909 54 24V46C54 48.2091 52.2091 50 50 50H14C11.7909 50 10 48.2091 10 46V19Z"
        fill="currentColor"
        fillOpacity="0.11"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M32 41.5V28.5M32 28.5L26.5 34M32 28.5L37.5 34"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M22.5 44.5H41.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

function ReferenciaSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="13"
        y="9"
        width="38"
        height="46"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <rect
        x="17"
        y="13"
        width="30"
        height="38"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.58"
      />
      <path
        d="M32 18.5L33.9 22.4L38.2 23L35.1 26L35.8 30.2L32 28.2L28.2 30.2L28.9 26L25.8 23L30.1 22.4L32 18.5Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M23 36.5H41M23 42.5H36"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RoteirosSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect
        x="13"
        y="9"
        width="38"
        height="46"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <rect
        x="18.5"
        y="15.5"
        width="27"
        height="10"
        rx="1.5"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect
        x="18.5"
        y="29"
        width="27"
        height="9.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect
        x="18.5"
        y="42"
        width="27"
        height="8"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.7"
        opacity="0.82"
      />
      <path
        d="M22.5 20.5H41.5M22.5 33.7H37.5M22.5 46H34.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CarometroSymbol({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Top commander portrait frame */}
      <rect
        x="24"
        y="9"
        width="16"
        height="18"
        rx="2.5"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="32" cy="15.8" r="2.8" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" />
      <path d="M27.5 23.5C28.7 21.5 30.2 20.8 32 20.8C33.8 20.8 35.3 21.5 36.5 23.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

      {/* Hierarchy connector lines */}
      <path d="M32 27V33M18 33H46M18 33V38M46 33V38" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.72" />

      {/* Bottom-left commander frame */}
      <rect
        x="10"
        y="38"
        width="16"
        height="17"
        rx="2.5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="18" cy="44.2" r="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M14 51.5C15 49.8 16.4 49.1 18 49.1C19.6 49.1 21 49.8 22 51.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

      {/* Bottom-right commander frame */}
      <rect
        x="38"
        y="38"
        width="16"
        height="17"
        rx="2.5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="46" cy="44.2" r="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M42 51.5C43 49.8 44.4 49.1 46 49.1C47.6 49.1 49 49.8 50 51.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export interface FeatureModuleDefinition {
  id: ModuleKey;
  title: string;
  description: string;
  keywords: readonly string[];
  externalUrl?: string;
  renderIcon: (className: string) => React.ReactNode;
  Component: React.ComponentType;
}

export const FEATURE_MODULES: readonly FeatureModuleDefinition[] = [
  {
    id: 'prismas',
    title: 'Prismas',
    description: 'Gere e gerencie prismas',
    keywords: ['prisma', 'mesa', 'autoridade', 'nome', 'placa', 'identificacao'],
    renderIcon: (className) => <PrismaSymbol className={className} />,
    Component: PrismaGenerator,
  },
  {
    id: 'crachas',
    title: 'Crachás',
    description: 'Cadastre e imprima crachás',
    keywords: ['cracha', 'credencial', 'visitante', 'acesso', 'evento', 'impressao'],
    renderIcon: (className) => <CrachaSymbol className={className} />,
    Component: CrachaGenerator,
  },
  {
    id: 'cartoes',
    title: 'Cartões',
    description: 'Produza cartões diversos',
    keywords: ['cartao', 'convite', 'aniversario', 'homenagem', 'comemorativo'],
    renderIcon: (className) => <CartoesSymbol className={className} />,
    Component: CartoesGenerator,
  },
  {
    id: 'alteracao',
    title: 'Alterações',
    description: 'Edite e formate alterações',
    keywords: ['alteracao', 'alteracoes', 'bi', 'boletim', 'ficha', 'word', 'pdf'],
    renderIcon: (className) => <AlteracaoSymbol className={className} />,
    Component: AlteracaoGenerator,
  },
  {
    id: 'referencia',
    title: 'Ref. Elogiosa',
    description: 'Elabore referências elogiosas',
    keywords: [
      'referencia',
      'elogiosa',
      'elogio',
      'homenagem',
      'despedida',
      'sampaio',
      'word',
      'pdf',
    ],
    renderIcon: (className) => <ReferenciaSymbol className={className} />,
    Component: ReferenciaElogiosaGenerator,
  },
  {
    id: 'roteiros',
    title: 'Roteiros',
    description: 'Monte roteiros de solenidades',
    keywords: [
      'roteiro',
      'roteiros',
      'solenidade',
      'cerimonia',
      'aniversariantes',
      'apresentacao',
      'despedida',
      'promocao',
      'auditorio',
      'word',
      'pdf',
    ],
    renderIcon: (className) => <RoteirosSymbol className={className} />,
    Component: RoteirosGenerator,
  },
  {
    id: 'documentos',
    title: 'Documentos',
    description: 'Acesse documentos da seção',
    keywords: ['documento', 'oficio', 'modelo', 'arquivo', 'secao'],
    renderIcon: (className) => <DocumentosSymbol className={className} />,
    Component: DocumentosVault,
  },
  {
    id: 'relatorio',
    title: 'Relatório',
    description: 'Gere relatórios e registros',
    keywords: ['relatorio', 'relatorios', 'resumo', 'atividade', 'estatistica'],
    renderIcon: (className) => <RelatorioSymbol className={className} />,
    Component: RelatorioGenerator,
  },
  {
    id: 'agenda',
    title: 'Agenda',
    description: 'Consulte e gerencie compromissos',
    keywords: ['agenda', 'calendario', 'evento', 'horario', 'google', 'reuniao', 'triagem'],
    renderIcon: (className) => <AgendaSymbol className={className} />,
    Component: AgendaComsoc,
  },
  {
    id: 'carometro',
    title: 'Carômetro',
    description: 'Edite cadeia de comando e fotos',
    keywords: [
      'carometro',
      'subordinacao',
      'comandante',
      'comandantes',
      'cadeia',
      'comando',
      'hierarquia',
      'fotos',
      'organograma',
    ],
    renderIcon: (className) => <CarometroSymbol className={className} />,
    Component: CarometroPage,
  },
  {
    id: 'arquivo',
    title: 'Arquivo',
    description: 'Abrir pasta FOTOS - 2026 no Google Drive',
    keywords: ['arquivo', 'institucional', 'drive', 'google', 'fotos', '2026', 'pasta'],
    externalUrl: ARQUIVO_DRIVE_FOLDER_URL,
    renderIcon: (className) => <ArquivoSymbol className={className} />,
    Component: ArquivoInstitucional,
  },
];

export const FEATURE_MODULE_MAP: Record<ModuleKey, FeatureModuleDefinition> =
  FEATURE_MODULES.reduce(
    (acc, mod) => {
      acc[mod.id] = mod;
      return acc;
    },
    {} as Record<ModuleKey, FeatureModuleDefinition>
  );

export const VALID_SCREENS: ReadonlySet<ActiveScreen> = new Set<ActiveScreen>([
  'home',
  'admin',
  ...FEATURE_MODULES.map((m) => m.id),
]);

export function getScreenTitle(screen: Exclude<ActiveScreen, 'home'>): string {
  if (screen === 'admin') return 'Administração';
  return FEATURE_MODULE_MAP[screen].title;
}

export function getScreenDescription(screen: Exclude<ActiveScreen, 'home'>): string {
  if (screen === 'admin') return 'Contas, permissões de acesso e histórico';
  return FEATURE_MODULE_MAP[screen].description;
}

export function renderScreenIcon(
  screen: Exclude<ActiveScreen, 'home'>,
  className: string
): React.ReactNode {
  if (screen === 'admin') return <Shield className={className} />;
  return FEATURE_MODULE_MAP[screen].renderIcon(className);
}

export function renderScreenContent(screen: Exclude<ActiveScreen, 'home'>): React.ReactNode {
  const Component = lazyModuleCache[screen];
  return <Component />;
}
