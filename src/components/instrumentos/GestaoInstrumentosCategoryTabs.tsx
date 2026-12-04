import React from 'react';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';

export type GestaoInstrumentosCategoryTab =
  | 'TODAS'
  | 'SALDOS'
  | 'REAJUSTES'
  | 'PAGAMENTOS'
  | 'TAREFAS'
  | 'LEMBRETES';

interface TabDef {
  id: GestaoInstrumentosCategoryTab;
  label: string;
}

const TABS: TabDef[] = [
  { id: 'SALDOS', label: 'Saldos' },
  { id: 'REAJUSTES', label: 'Reajustes' },
  { id: 'PAGAMENTOS', label: 'Pagamentos' },
  { id: 'TAREFAS', label: 'Tarefas' },
  { id: 'LEMBRETES', label: 'Lembretes' },
  { id: 'TODAS', label: 'Todas' }
];

interface GestaoInstrumentosCategoryTabsProps {
  counts: Record<GestaoInstrumentosCategoryTab, number>;
  active: GestaoInstrumentosCategoryTab;
  onSelect: (tab: GestaoInstrumentosCategoryTab) => void;
  /** Painel ainda lendo: o trilho fica sem números em vez de mostrar 0. */
  carregando?: boolean;
}

/** Categorias do Início no mesmo trilho das carteiras. */
export const GestaoInstrumentosCategoryTabs: React.FC<GestaoInstrumentosCategoryTabsProps> = ({
  counts,
  active,
  onSelect,
  carregando = false
}) => (
  <CarteiraSegmentTabs
    segments={TABS.map((tab) => ({ ...tab, count: carregando ? undefined : counts[tab.id] ?? 0 }))}
    active={active}
    onSelect={onSelect}
    testIdPrefix="instrumentos-tab"
    ariaLabel="Filtrar por categoria de atenção"
  />
);
