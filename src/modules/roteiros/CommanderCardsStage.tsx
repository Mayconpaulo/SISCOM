import React, { useMemo } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { useTabletCanvasBounds } from '../../shared/WorkspaceSplitLayout';
import { ZoomablePreviewFrame } from '../../shared/ui';
import {
  COMMANDER_CEREMONY_META,
  COMMANDER_FONT_SIZE_CONFIG,
  CommanderCardDocument,
  CommanderCeremonyKind,
  CommanderFontSizePreset,
  PaginatedCommanderPage,
} from './commanderCardBuilder';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

interface CommanderCardsStageProps {
  doc: CommanderCardDocument;
  pages: PaginatedCommanderPage[];
  selectedKinds: readonly CommanderCeremonyKind[];
  onToggleKind: (kind: CommanderCeremonyKind) => void;
  fontPreset: CommanderFontSizePreset;
  zoomPercent: number;
  isTabletPortrait: boolean;
  stageAvailableWidth: number;
  statusMessage: string | null;
  onDismissStatus: () => void;
}

const COMMANDER_KINDS: readonly CommanderCeremonyKind[] = [
  'apresentacao',
  'despedida',
  'promocao',
];

export const CommanderCardsStage: React.FC<CommanderCardsStageProps> = ({
  doc,
  pages,
  selectedKinds,
  onToggleKind,
  fontPreset,
  zoomPercent,
  isTabletPortrait,
  stageAvailableWidth,
  statusMessage,
  onDismissStatus,
}) => {
  const tabletBounds = useTabletCanvasBounds();
  const typeCfg = COMMANDER_FONT_SIZE_CONFIG[fontPreset];

  const effectiveScale = useMemo(() => {
    const userFactor = zoomPercent / 100;
    if (isTabletPortrait && tabletBounds && tabletBounds.width > 0 && tabletBounds.height > 0) {
      const fitWidth = (tabletBounds.width - 12) / A4_WIDTH_PX;
      const fitHeight = (tabletBounds.height - 24) / A4_HEIGHT_PX;
      const baseFit = Math.max(0.32, Math.min(fitWidth, fitHeight));
      return baseFit * userFactor;
    }
    const fitToWidth =
      stageAvailableWidth > 0
        ? Math.min(1, Math.max(0.28, stageAvailableWidth / A4_WIDTH_PX))
        : 1;
    return fitToWidth * userFactor;
  }, [isTabletPortrait, tabletBounds, zoomPercent, stageAvailableWidth]);

  return (
    <div className="print-wrapper w-full flex flex-col items-center gap-5 py-2 sm:py-4 px-0.5 sm:px-3">
      {/* Non-printing multi-select Commander ceremony bar */}
      <div className="no-print w-full max-w-[794px] flex flex-wrap items-center justify-between gap-2.5 px-1">
        <div
          role="group"
          aria-label="Roteiros incluídos no cartão do Comandante"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/35 border border-white/[0.12]"
        >
          {COMMANDER_KINDS.map((kind) => {
            const orderIdx = selectedKinds.indexOf(kind);
            const active = orderIdx !== -1;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleKind(kind)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2C5640] text-white shadow-sm'
                    : 'text-[#B5C5BC] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                    active
                      ? 'bg-[#3A7456] border-[#9BD0B3] text-white'
                      : 'border-white/30 bg-black/30'
                  }`}
                >
                  {active && <Check className="w-2.5 h-2.5" />}
                </span>
                <span>{COMMANDER_CEREMONY_META[kind].shortLabel}</span>
                {active && selectedKinds.length > 1 && (
                  <span className="text-[10px] font-mono text-[#F3D797] tabular-nums">
                    {orderIdx + 1}º
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="text-[11.5px] text-[#B5C5BC] whitespace-nowrap">
          Cartão de leitura · A4 alto contraste ·{' '}
          <strong className="text-[#E6EFEA] tabular-nums">{doc.totalMilitaryCount}</strong>{' '}
          {doc.totalMilitaryCount === 1 ? 'militar' : 'militares'}
        </span>
      </div>

      {statusMessage && isTabletPortrait && (
        <div className="no-print rounded-lg bg-[#1F4030]/95 border border-[#7CB698]/50 px-3.5 py-2 text-xs text-[#E6F5EC] flex items-center gap-2 shadow-lg">
          <Sparkles className="w-3.5 h-3.5 text-[#D8B870]" />
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={onDismissStatus}
            className="ml-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <ZoomablePreviewFrame zoomScale={1.45} className="flex flex-col items-center gap-6">
        {pages.map((page) => {
          const scaledWidth = Math.round(A4_WIDTH_PX * effectiveScale);
          const scaledHeight = Math.round(A4_HEIGHT_PX * effectiveScale);

          return (
            <div
              key={`${doc.kinds.join('_')}_${page.pageIndex}`}
              className="print-page-item flex flex-col items-center max-w-full"
            >
              {/* Non-printing sheet caption */}
              <div
                className="no-print flex items-center justify-between gap-2 mb-1.5 px-0.5 text-[10.5px] sm:text-[11px] text-[#9FB0A7] font-mono"
                style={{ width: `${scaledWidth}px`, maxWidth: '100%' }}
              >
                <span className="shrink-0 tabular-nums">
                  Cartão Comandante · Folha {page.pageIndex + 1} de {pages.length}
                </span>
                <span className="truncate text-right">
                  A4 Retrato · Fundo branco na impressão
                </span>
              </div>

              <div
                className="print-zoom-reset relative overflow-hidden"
                style={{
                  width: `${scaledWidth}px`,
                  height: `${scaledHeight}px`,
                }}
              >
                <article
                  className="print-a4-sheet bg-white text-black shadow-[0_22px_55px_-16px_rgba(0,0,0,0.75)] origin-top-left box-border flex flex-col"
                  style={{
                    width: `${A4_WIDTH_PX}px`,
                    height: `${A4_HEIGHT_PX}px`,
                    transform: `scale(${effectiveScale})`,
                    padding: '54px 58px',
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    backgroundColor: '#ffffff',
                    color: '#000000',
                  }}
                >
                  {/* Card Header */}
                  {page.pageIndex === 0 ? (
                    <header
                      className="pb-3.5 mb-5"
                      style={{ borderBottom: '2.5px solid #000000' }}
                    >
                      <div className="flex items-baseline justify-between gap-4">
                        <h1
                          className="font-bold tracking-[0.02em] text-black m-0"
                          style={{
                            fontSize: `${typeCfg.titlePt}pt`,
                            lineHeight: 1.15,
                          }}
                        >
                          {doc.title}
                        </h1>
                        {pages.length > 1 && (
                          <span
                            className="font-semibold text-black shrink-0 tabular-nums"
                            style={{ fontSize: '11pt' }}
                          >
                            1/{pages.length}
                          </span>
                        )}
                      </div>

                      <div
                        className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-black"
                        style={{ fontSize: `${typeCfg.metaPt}pt`, lineHeight: 1.3 }}
                      >
                        <div>
                          <span className="font-bold">Local: </span>
                          <span className="font-semibold">{doc.local}</span>
                        </div>
                        <div className="font-semibold tabular-nums">
                          {doc.totalMilitaryCount}{' '}
                          {doc.totalMilitaryCount === 1 ? 'militar' : 'militares'}
                        </div>
                      </div>
                    </header>
                  ) : (
                    <header
                      className="pb-2.5 mb-4 flex items-baseline justify-between gap-4"
                      style={{ borderBottom: '1.5px solid #000000' }}
                    >
                      <div className="font-bold text-black" style={{ fontSize: '12.5pt' }}>
                        {doc.title}{' '}
                        <span className="font-normal">(continuação)</span> · Local: {doc.local}
                      </div>
                      <span
                        className="font-semibold text-black shrink-0 tabular-nums"
                        style={{ fontSize: '11pt' }}
                      >
                        {page.pageIndex + 1}/{pages.length}
                      </span>
                    </header>
                  )}

                  {/* Paginated Sections & Blocks */}
                  <div className="flex flex-col gap-3.5">
                    {page.items.map((item) => {
                      const hasFacts = Boolean(item.block && item.block.facts.length > 0);
                      return (
                        <div key={item.key} className="flex flex-col gap-3">
                          {item.sectionHeader && (
                            <div
                              className="pt-1 pb-1.5 flex items-baseline justify-between gap-3 text-black"
                              style={{ borderBottom: '1.5px solid #000000' }}
                            >
                              <h2
                                className="font-bold tracking-[0.02em] text-black m-0"
                                style={{
                                  fontSize: `${typeCfg.sectionPt}pt`,
                                  lineHeight: 1.2,
                                }}
                              >
                                {item.sectionHeader.orderNumber}. {item.sectionHeader.title}
                              </h2>
                              <span
                                className="font-semibold text-black shrink-0 tabular-nums"
                                style={{ fontSize: '11pt' }}
                              >
                                {item.sectionHeader.count}{' '}
                                {item.sectionHeader.count === 1 ? 'militar' : 'militares'}
                              </span>
                            </div>
                          )}

                          {item.emptyHint && (
                            <div
                              className="py-8 px-6 text-center"
                              style={{ border: '1.5px dashed #000000' }}
                            >
                              <p
                                className="font-semibold text-black m-0"
                                style={{ fontSize: '13.5pt', lineHeight: 1.45 }}
                              >
                                {item.emptyHint}
                              </p>
                            </div>
                          )}

                          {item.block && (
                            <section
                              className="bg-white text-black"
                              style={{
                                border: '1.5px solid #000000',
                                padding: hasFacts ? '14px 18px' : '11px 18px',
                                breakInside: 'avoid',
                              }}
                            >
                              <div
                                className={hasFacts ? 'pb-2 mb-2.5' : ''}
                                style={
                                  hasFacts
                                    ? { borderBottom: '1px solid #000000' }
                                    : undefined
                                }
                              >
                                <h3
                                  className="font-bold text-black m-0 break-words"
                                  style={{
                                    fontSize: `${typeCfg.headingPt}pt`,
                                    lineHeight: 1.22,
                                  }}
                                >
                                  {item.block.headingPrimary}
                                </h3>
                                {item.block.headingSecondary && (
                                  <div
                                    className="font-semibold text-black mt-0.5 break-words"
                                    style={{
                                      fontSize: `${typeCfg.secondaryPt}pt`,
                                      lineHeight: 1.3,
                                    }}
                                  >
                                    {item.block.headingSecondary}
                                  </div>
                                )}
                              </div>

                              {hasFacts && (
                                <div className="flex flex-col gap-1.5">
                                  {item.block.facts.map((fact, factIdx) => (
                                    <div
                                      key={`${item.block!.id}_fact_${factIdx}`}
                                      className="text-black break-words"
                                      style={{
                                        fontSize: `${typeCfg.bodyPt}pt`,
                                        lineHeight: typeCfg.lineHeight,
                                      }}
                                    >
                                      {fact.subLines && fact.subLines.length > 0 ? (
                                        <div>
                                          <div className="font-bold">{fact.label}:</div>
                                          <div className="pl-4 mt-0.5 flex flex-col gap-0.5">
                                            {fact.subLines.map((sub, subIdx) => (
                                              <div key={subIdx} className="leading-snug">
                                                • {sub}
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : (
                                        <div>
                                          <span className="font-bold">{fact.label}: </span>
                                          <span
                                            className={
                                              fact.emphasis ? 'font-bold' : 'font-normal'
                                            }
                                          >
                                            {fact.value}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </section>
                          )}

                          {item.footerNote && (
                            <footer
                              className="pt-2.5 text-black font-bold"
                              style={{
                                borderTop: '2px solid #000000',
                                fontSize: `${typeCfg.bodyPt}pt`,
                                lineHeight: 1.38,
                              }}
                            >
                              {item.footerNote}
                            </footer>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </article>
              </div>
            </div>
          );
        })}
      </ZoomablePreviewFrame>
    </div>
  );
};
