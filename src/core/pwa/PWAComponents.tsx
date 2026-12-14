import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';
import { useOnlineStatus } from './useOnlineStatus';
import { SiscomModal } from '../../shared/ui';
import { SISCOM_EASE } from '../../shared/motion';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isMobileOrTablet, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || !isMobileOrTablet) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Instalar SISCOM como aplicativo"
        className={`siscom-btn siscom-btn-secondary !min-h-[40px] sm:!min-h-[38px] text-xs shrink-0 ${
          compact ? '!px-2.5 sm:!px-3' : 'w-full !px-3.5'
        }`}
      >
        {isIOS ? (
          <Smartphone className="w-4 h-4 text-[#C8A461] shrink-0" />
        ) : (
          <Download className="w-4 h-4 text-[#C8A461] shrink-0" />
        )}
        <span>Instalar</span>
      </button>

      <SiscomModal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title="Instalar SISCOM"
        labelledBy="pwa-guide-title"
        maxWidthClass="max-w-sm"
        zIndexClass="z-[120]"
      >
        {isIOS ? (
          <ol className="space-y-2.5 text-sm text-[#C6D4CC] leading-relaxed">
            <li>1. Toque em Compartilhar no Safari.</li>
            <li>2. Selecione Adicionar à Tela de Início.</li>
            <li>3. Confirme em Adicionar.</li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-sm text-[#C6D4CC] leading-relaxed">
            <li>1. Abra o menu do navegador.</li>
            <li>2. Selecione Instalar SISCOM ou Adicionar à tela inicial.</li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="w-full siscom-btn siscom-btn-primary !min-h-[44px] text-sm"
        >
          Fechar
        </button>
      </SiscomModal>
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = React.useRef(false);
  const [justReconnected, setJustReconnected] = useState(false);

  React.useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setJustReconnected(false);
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setJustReconnected(true);
      const timer = window.setTimeout(() => setJustReconnected(false), 2400);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline]);

  const showBanner = !isOnline || justReconnected;

  return (
    <AnimatePresence>
      {showBanner && (
        <motion.div
          key={!isOnline ? 'offline' : 'reconnected'}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.2, ease: SISCOM_EASE }}
          className={`no-print fixed top-0 inset-x-0 z-[130] px-3 py-1.5 text-center text-[11.5px] font-medium backdrop-blur-md border-b flex items-center justify-center gap-2 shadow-lg ${
            !isOnline
              ? 'bg-[#221B0F]/95 border-[#D8B46E]/45 text-[#F6DFA8]'
              : 'bg-[#0F241A]/95 border-[#83B499]/45 text-[#CBEFD9]'
          }`}
        >
          {!isOnline ? (
            <>
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-[#E5C17B]" />
              <span>Sem conexão — alterações sincronizam ao reconectar</span>
            </>
          ) : (
            <span>Conexão restabelecida</span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
