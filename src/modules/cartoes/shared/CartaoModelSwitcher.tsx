import React from 'react';
import { Bookmark, Sparkles } from 'lucide-react';
import { TabletRibbonSegment } from '../../../shared/TabletRibbonPrimitives';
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

  return (
    <div className="space-y-2">
      <span className="siscom-field-label">Modelo</span>

      <div className="siscom-tab-track grid grid-cols-2 gap-1">
        {BUILTIN_MODELS.map((item) => {
          const isLivre = item.id === 'livre';
          const isActive =
            activeModel === item.id && (!isLivre || activeTemplateId === null);

          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (isLivre) {
                  createNewFreeCard();
                } else {
                  selectBuiltinModel(item.id);
                }
              }}
              className={`min-h-[38px] rounded-[7px] text-xs font-medium transition-all px-1.5 whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer ${
                isLivre && templates.length === 0 ? 'col-span-2' : isLivre ? 'col-span-2' : ''
              } ${
                isActive
                  ? 'bg-[#2D5A43] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_2px_8px_-2px_rgba(0,0,0,0.5)]'
                  : 'text-[#98A89F] hover:text-[#E4EAE6]'
              }`}
            >
              {isLivre && <Sparkles className="w-3 h-3 shrink-0" />}
              <span>{item.label}</span>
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
          <div className="siscom-tab-track grid grid-cols-2 gap-1 max-h-[140px] overflow-y-auto">
            {templates.map((tpl) => {
              const isSelected = activeModel === 'livre' && activeTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  title={tpl.name}
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => selectCustomTemplate(tpl.id)}
                  className={`min-h-[34px] rounded-[7px] text-xs font-medium transition-all px-2 text-left truncate cursor-pointer ${
                    isSelected
                      ? 'bg-[#2D5A43] text-[#F4E6C4] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_2px_8px_-2px_rgba(0,0,0,0.5)]'
                      : 'text-[#C8D3CD] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {tpl.name}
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
