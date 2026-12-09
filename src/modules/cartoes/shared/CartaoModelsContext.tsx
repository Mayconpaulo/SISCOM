import React, { createContext, useContext } from 'react';
import type { CartaoModel } from './cartoesAssets';
import type { CustomCardTemplate } from '../livre/cartaoLivreTypes';

export interface CartaoModelsContextValue {
  activeModel: CartaoModel;
  activeTemplateId: string | null;
  templates: CustomCardTemplate[];
  loadingTemplates: boolean;
  selectBuiltinModel: (model: CartaoModel) => void;
  selectCustomTemplate: (templateId: string) => void;
  createNewFreeCard: () => void;
  registerAndSelectTemplate: (template: CustomCardTemplate, openImmediately?: boolean) => void;
}

const CartaoModelsContext = createContext<CartaoModelsContextValue | null>(null);

export const CartaoModelsProvider: React.FC<{
  value: CartaoModelsContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <CartaoModelsContext.Provider value={value}>{children}</CartaoModelsContext.Provider>
);

export function useCartaoModels(): CartaoModelsContextValue {
  const ctx = useContext(CartaoModelsContext);
  if (!ctx) {
    throw new Error('useCartaoModels deve ser utilizado dentro de CartaoModelsProvider.');
  }
  return ctx;
}
