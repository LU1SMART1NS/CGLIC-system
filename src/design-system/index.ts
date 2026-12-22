/**
 * CGLIC 3.0 — Design System
 * 
 * Barrel export com todos os design tokens, tipos e componentes base reutilizáveis.
 */

export * from './tokens';

// Base Components
export * from './components/AppCard';
export * from './components/KpiCard';
export * from './components/StatusBadge';
export * from './components/SeverityBadge';
export * from './components/AlertCard';
export * from './components/SectionHeader';
export * from './components/DataTable';
export * from './components/EmptyState';
export * from './components/ErrorState';
export * from './components/SkeletonLoader';
export * from './components/Tabs';
export * from './components/ProgressBar';
export * from './components/SummaryBar';
export * from './components/MetricStrip';
export * from './components/RowActionsMenu';
export * from './components/InfoHint';
export * from './components/NoticeBar';
export * from './components/Timeline';
export * from './components/TaskCard';
export * from './components/WorkflowStepper';
export * from './components/AppButton';
export * from './components/PageHeader';
export * from './components/PageContainer';
export * from './components/AnchoredPanel';
export * from './components/CampoComPesquisa';
export * from './components/IconButton';
export * from './components/ActionButton';
export * from './actions';
export * from './components/FormFields';
export * from './components/Tooltip';
export * from './components/HeaderRefreshAction';
export * from './components/Modal';
export * from './components/ConfirmDialog';
export * from './components/Toast';
export * from './components/Carregamento';

// Hooks
export * from './hooks/useMediaQuery';
export * from './hooks/useScrollActiveTab';
export { COR_DA_SITUACAO, type SignificadoDaCor } from './coresDaSituacao';
