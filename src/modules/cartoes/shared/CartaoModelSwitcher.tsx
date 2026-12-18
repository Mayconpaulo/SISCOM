import React from 'react';
import { Bookmark, Sparkles } from 'lucide-react';
import { TabletRibbonSegment } from '../../../shared/TabletRibbonPrimitives';
import { useSlidingTabIndicator } from '../../../shared/ui';
import type { CartaoModel } from './cartoesAssets';
import { useCartaoModels } from './CartaoModelsContext';

const BUILTIN_MODELS: { id: CartaoModel; label: string }[] = [
  { id: 'boas_vindas', label: 'Boas-Vindas' },
  { id: 'aniversario', label: 'Aniversário' },
  { id: 'pesames', label: 'Pêsames' },
  { id: 'promocao', label: 'Promoção' },
  { id: 'livre', label: 'Cartão Livre' },
];

export const CartaoModelSwitcherSidebar: React.FC = () => {
  const {
    activeModel,
    activeTemplateId,
    templates,
    selectBuiltinModel,
    selectCustomTemplate,
    createNewFreeCard,
  } = useCartaoModels();

  const activeBuiltinIndex =
    activeModel === 'livre' && activeTemplateId !== null
      ? -1
      : BUILTIN_MODELS.findIndex((item) => item.id === activeModel);

  const activeSavedIndex =
    activeModel === 'livre' && activeTemplateId !== null
      ? templates.findIndex((tpl) => tpl.id === activeTemplateId)
      : -1;

  const builtinTabs = useSlidingTabIndicator(
    activeBuiltinIndex,
    BUILTIN_MODELS.length,
    'cartao-model-switcher-sidebar'
  );

  const savedTabs = useSlidingTabIndicator(
    activeSavedIndex,
    templates.length,
    'cartao-saved-templates-sidebar'
  );

  return (
    <div className="space-y-2">
      <span className="siscom-field-label">Modelo</span>

      <div
        ref={builtinTabs.trackRef}
        role="tablist"
        aria-label="Modelo de cartão"
        className="siscom-tab-track relative grid grid-cols-2 gap-1"
      >
        {builtinTabs.ready && (
          <span
            aria-hidden="true"
            style={builtinTabs.indicatorStyle}
            className="siscom-tab-lens pointer-events-none absolute rounded-[7px]"
          />
        )}
        {BUILTIN_MODELS.map((item, idx) => {
          const isLivre = item.id === 'livre';
          const isActive = idx === activeBuiltinIndex;

          return (
            <button
              key={item.id}
              ref={(el) => {
                builtinTabs.tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (isLivre) {
                  createNewFreeCard();
                } else {
                  selectBuiltinModel(item.id);
                }
              }}
              className={`relative z-10 min-h-[38px] rounded-[7px] text-xs font-medium transition-colors duration-150 px-1.5 whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer ${
                isLivre ? 'col-span-2' : ''
              } ${
                isActive
                  ? 'text-[#FAF3E3]'
                  : 'text-[#98A89F] hover:text-[#E4EAE6]'
              }`}
            >
              {isLivre && <Sparkles className="relative z-10 w-3 h-3 shrink-0" />}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {templates.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#98A89F] inline-flex items-center gap-1">
              <Bookmark className="w-3 h-3 text-[#C9A961]" />
              Modelos salvos ({templates.length})
            </span>
          </div>
          <div
            ref={savedTabs.trackRef}
            role="tablist"
            aria-label="Modelos de cartão salvos"
            className="siscom-tab-track relative grid grid-cols-2 gap-1 max-h-[140px] overflow-y-auto"
          >
            {savedTabs.ready && (
              <span
                aria-hidden="true"
                style={savedTabs.indicatorStyle}
                className="siscom-tab-lens pointer-events-none absolute rounded-[7px]"
              />
            )}
            {templates.map((tpl, idx) => {
              const isSelected = idx === activeSavedIndex;
              return (
                <button
                  key={tpl.id}
                  ref={(el) => {
                    savedTabs.tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  title={tpl.name}
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => selectCustomTemplate(tpl.id)}
                  className={`relative z-10 min-h-[34px] rounded-[7px] text-xs font-medium transition-colors duration-150 px-2 text-left truncate cursor-pointer ${
                    isSelected
                      ? 'text-[#F4E6C4]'
                      : 'text-[#C8D3CD] hover:text-white'
                  }`}
                >
                  <span className="relative z-10">{tpl.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const CartaoModelSwitcherTablet: React.FC = () => {
  const {
    activeModel,
    activeTemplateId,
    templates,
    selectBuiltinModel,
    selectCustomTemplate,
    createNewFreeCard,
  } = useCartaoModels();

  const segmentValue: CartaoModel = activeModel;

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <TabletRibbonSegment<CartaoModel>
        layoutId="cartao-model-switcher-tablet"
        ariaLabel="Modelo de cartão"
        value={segmentValue}
        onChange={(val) => {
          if (val === 'livre') {
            createNewFreeCard();
          } else {
            selectBuiltinModel(val);
          }
        }}
        options={[
          { value: 'boas_vindas', label: 'Boas-Vindas' },
          { value: 'aniversario', label: 'Aniversário' },
          { value: 'pesames', label: 'Pêsames' },
          { value: 'promocao', label: 'Promoção' },
          { value: 'livre', label: 'Livre' },
        ]}
      />

      {templates.length > 0 && (
        <select
          aria-label="Modelos de cartão salvos"
          value={activeModel === 'livre' && activeTemplateId ? activeTemplateId : ''}
          onChange={(e) => {
            if (e.target.value) {
              selectCustomTemplate(e.target.value);
            }
          }}
          className="min-h-[40px] max-w-[180px] rounded-xl border border-[#C9A961]/35 bg-black/45 px-2.5 text-xs font-medium text-[#F4E6C4] outline-none cursor-pointer"
        >
          <option value="" className="bg-[#111916] text-[#98A89F]">
            Salvos ({templates.length})...
          </option>
          {templates.map((tpl) => (
            <option key={tpl.id} value={tpl.id} className="bg-[#111916] text-white">
              {tpl.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};
