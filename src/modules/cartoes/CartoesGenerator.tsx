import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ErrorBoundary } from '../../core/ErrorBoundary';
import { useAuth } from '../../core/auth/AuthContext';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import { SISCOM_EASE } from '../../shared/motion';
import { AniversarioCardWorkspace } from './aniversario/AniversarioCardWorkspace';
import { BoasVindasWorkspace } from './boasVindas/BoasVindasWorkspace';
import { CartaoLivreWorkspace } from './livre/CartaoLivreWorkspace';
import { subscribeCustomCardTemplates } from './livre/cartaoLivreStore';
import type { CustomCardTemplate } from './livre/cartaoLivreTypes';
import { PesamesCardWorkspace } from './pesames/PesamesCardWorkspace';
import { PromocaoCardWorkspace } from './promocao/PromocaoCardWorkspace';
import type { CartaoModel } from './shared/cartoesAssets';
import { CartaoModelsProvider } from './shared/CartaoModelsContext';

const STORAGE_KEY = 'siscom_cartoes_state_v1';
const MODEL_ORDER: readonly CartaoModel[] = [
  'boas_vindas',
  'aniversario',
  'pesames',
  'promocao',
  'livre',
];

function loadInitialSelection(): { model: CartaoModel; activeTemplateId: string | null } {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) return { model: 'boas_vindas', activeTemplateId: null };
    const parsed = JSON.parse(raw) as { model?: unknown; activeTemplateId?: unknown };
    const activeTemplateId =
      typeof parsed.activeTemplateId === 'string' && parsed.activeTemplateId.trim()
        ? parsed.activeTemplateId
        : null;
    if (
      parsed.model === 'aniversario' ||
      parsed.model === 'pesames' ||
      parsed.model === 'promocao' ||
      parsed.model === 'livre'
    ) {
      return {
        model: parsed.model,
        activeTemplateId: parsed.model === 'livre' ? activeTemplateId : null,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { model: 'boas_vindas', activeTemplateId: null };
}

function persistSelection(model: CartaoModel, activeTemplateId: string | null): void {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    setSecureVaultItem(
      STORAGE_KEY,
      JSON.stringify({ ...existing, model, activeTemplateId: model === 'livre' ? activeTemplateId : null })
    );
  } catch {
    // Ignore storage errors
  }
}

export interface CartoesGeneratorProps {
  externalDownloadSignal?: number;
}

export const CartoesGenerator: React.FC<CartoesGeneratorProps> = ({
  externalDownloadSignal = 0,
}) => {
  const { account } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const initialSelection = useMemo(() => loadInitialSelection(), []);

  const [model, setModel] = useState<CartaoModel>(initialSelection.model);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(
    initialSelection.activeTemplateId
  );
  const [templates, setTemplates] = useState<CustomCardTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState<boolean>(true);

  const [boasVindasDownloadSignal, setBoasVindasDownloadSignal] = useState<number>(0);
  const [anivDownloadSignal, setAnivDownloadSignal] = useState<number>(0);
  const [pesamesDownloadSignal, setPesamesDownloadSignal] = useState<number>(0);
  const [promocaoDownloadSignal, setPromocaoDownloadSignal] = useState<number>(0);
  const [livreDownloadSignal, setLivreDownloadSignal] = useState<number>(0);

  useEffect(() => {
    if (!account) {
      setTemplates([]);
      setLoadingTemplates(false);
      return;
    }
    setLoadingTemplates(true);
    const unsub = subscribeCustomCardTemplates(
      (list) => {
        setTemplates(list);
        setLoadingTemplates(false);
      },
      () => {
        setLoadingTemplates(false);
      }
    );
    return () => unsub();
  }, [account]);

  // If the currently selected template was deleted remotely, fall back gracefully to unsaved free card
  useEffect(() => {
    if (!loadingTemplates && activeTemplateId && !templates.some((t) => t.id === activeTemplateId)) {
      setActiveTemplateId(null);
    }
  }, [loadingTemplates, activeTemplateId, templates]);

  useEffect(() => {
    persistSelection(model, activeTemplateId);
  }, [model, activeTemplateId]);

  useEffect(() => {
    const handlePurged = () => {
      setModel('boas_vindas');
      setActiveTemplateId(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  useEffect(() => {
    if (externalDownloadSignal <= 0) return;
    if (model === 'boas_vindas') {
      setBoasVindasDownloadSignal((prev) => prev + 1);
    } else if (model === 'aniversario') {
      setAnivDownloadSignal((prev) => prev + 1);
    } else if (model === 'promocao') {
      setPromocaoDownloadSignal((prev) => prev + 1);
    } else if (model === 'livre') {
      setLivreDownloadSignal((prev) => prev + 1);
    } else {
      setPesamesDownloadSignal((prev) => prev + 1);
    }
  }, [externalDownloadSignal, model]);

  const updateModelWithDirection = useCallback((nextModel: CartaoModel) => {
    setModel((prev) => {
      if (prev !== nextModel) {
        const prevIdx = MODEL_ORDER.indexOf(prev);
        const nextIdx = MODEL_ORDER.indexOf(nextModel);
        if (prevIdx !== -1 && nextIdx !== -1) {
          setSlideDir(nextIdx > prevIdx ? 1 : -1);
        }
      }
      return nextModel;
    });
  }, []);

  const selectBuiltinModel = useCallback(
    (nextModel: CartaoModel) => {
      updateModelWithDirection(nextModel);
      if (nextModel !== 'livre') {
        setActiveTemplateId(null);
      }
    },
    [updateModelWithDirection]
  );

  const selectCustomTemplate = useCallback(
    (templateId: string) => {
      updateModelWithDirection('livre');
      setActiveTemplateId(templateId);
    },
    [updateModelWithDirection]
  );

  const createNewFreeCard = useCallback(() => {
    updateModelWithDirection('livre');
    setActiveTemplateId(null);
  }, [updateModelWithDirection]);

  const registerAndSelectTemplate = useCallback(
    (template: CustomCardTemplate, openImmediately = true) => {
      setTemplates((prev) => {
        const filtered = prev.filter((item) => item.id !== template.id);
        return [...filtered, template].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      });
      if (openImmediately) {
        updateModelWithDirection('livre');
        setActiveTemplateId(template.id);
      }
    },
    [updateModelWithDirection]
  );

  const directionalCardVariants = useMemo(
    () => ({
      initial: (dir: number) =>
        prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: dir * 10 },
      animate: {
        opacity: 1,
        x: 0,
        transition: { duration: prefersReducedMotion ? 0 : 0.14, ease: SISCOM_EASE },
      },
      exit: (dir: number) =>
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, x: dir * -8, transition: { duration: 0.1, ease: SISCOM_EASE } },
    }),
    [prefersReducedMotion]
  );

  const contextValue = useMemo(
    () => ({
      activeModel: model,
      activeTemplateId,
      templates,
      loadingTemplates,
      selectBuiltinModel,
      selectCustomTemplate,
      createNewFreeCard,
      registerAndSelectTemplate,
    }),
    [
      model,
      activeTemplateId,
      templates,
      loadingTemplates,
      selectBuiltinModel,
      selectCustomTemplate,
      createNewFreeCard,
      registerAndSelectTemplate,
    ]
  );

  return (
    <CartaoModelsProvider value={contextValue}>
      <AnimatePresence mode="wait" initial={false} custom={slideDir}>
        {model === 'aniversario' ? (
          <motion.div
            key="cartao-aniversario"
            custom={slideDir}
            variants={directionalCardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="workspace-split-container flex-1 min-h-0 lg:h-full lg:overflow-hidden flex flex-col"
          >
            <ErrorBoundary inline scopeLabel="Cartão de Aniversário">
              <AniversarioCardWorkspace
                onSwitchToBoasVindas={() => selectBuiltinModel('boas_vindas')}
                onSwitchToPesames={() => selectBuiltinModel('pesames')}
                onSwitchToPromocao={() => selectBuiltinModel('promocao')}
                externalDownloadSignal={anivDownloadSignal}
              />
            </ErrorBoundary>
          </motion.div>
        ) : model === 'pesames' ? (
          <motion.div
            key="cartao-pesames"
            custom={slideDir}
            variants={directionalCardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="workspace-split-container flex-1 min-h-0 lg:h-full lg:overflow-hidden flex flex-col"
          >
            <ErrorBoundary inline scopeLabel="Cartão de Pêsames">
              <PesamesCardWorkspace
                onSwitchToBoasVindas={() => selectBuiltinModel('boas_vindas')}
                onSwitchToAniversario={() => selectBuiltinModel('aniversario')}
                onSwitchToPromocao={() => selectBuiltinModel('promocao')}
                externalDownloadSignal={pesamesDownloadSignal}
              />
            </ErrorBoundary>
          </motion.div>
        ) : model === 'promocao' ? (
          <motion.div
            key="cartao-promocao"
            custom={slideDir}
            variants={directionalCardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="workspace-split-container flex-1 min-h-0 lg:h-full lg:overflow-hidden flex flex-col"
          >
            <ErrorBoundary inline scopeLabel="Cartão de Promoção">
              <PromocaoCardWorkspace
                onSwitchToBoasVindas={() => selectBuiltinModel('boas_vindas')}
                onSwitchToAniversario={() => selectBuiltinModel('aniversario')}
                onSwitchToPesames={() => selectBuiltinModel('pesames')}
                externalDownloadSignal={promocaoDownloadSignal}
              />
            </ErrorBoundary>
          </motion.div>
        ) : model === 'livre' ? (
          <motion.div
            key="cartao-livre"
            custom={slideDir}
            variants={directionalCardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="workspace-split-container flex-1 min-h-0 lg:h-full lg:overflow-hidden flex flex-col"
          >
            <ErrorBoundary inline scopeLabel="Cartão Livre">
              <CartaoLivreWorkspace externalDownloadSignal={livreDownloadSignal} />
            </ErrorBoundary>
          </motion.div>
        ) : (
          <motion.div
            key="cartao-boas-vindas"
            custom={slideDir}
            variants={directionalCardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="workspace-split-container flex-1 min-h-0 lg:h-full lg:overflow-hidden flex flex-col"
          >
            <ErrorBoundary inline scopeLabel="Cartão de Boas-Vindas">
              <BoasVindasWorkspace
                onSwitchToAniversario={() => selectBuiltinModel('aniversario')}
                onSwitchToPesames={() => selectBuiltinModel('pesames')}
                onSwitchToPromocao={() => selectBuiltinModel('promocao')}
                externalDownloadSignal={boasVindasDownloadSignal}
              />
            </ErrorBoundary>
          </motion.div>
        )}
      </AnimatePresence>
    </CartaoModelsProvider>
  );
};
