import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { SelectionProvider } from './context/SelectionContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { rotaInicialDoPerfil } from './config/navigation';
import { KNOWN_APP_ROLES } from './types/rbac';
import { ToastProvider, ConfirmProvider } from './design-system';
import { supabase, isSupabaseConfigured } from './services/supabaseClient';
import fnspLogo from './assets/fnsp-logo.png';
import { LoginRoute } from './routes/LoginRoute';
import { RequireRole } from './components/auth/RequireRole';
import { AuthLoading } from './components/auth/AuthLayout';
import { AlertRulesGate } from './components/layout/AlertRulesGate';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { temSenhaPendente } from './utils/senhaPendente';
import { lazyComRecarga } from './utils/recargaAposPublicacao';
import { FalhaTelaBoundary } from './components/layout/FalhaTelaBoundary';

// Cada tela vira um pacote próprio, baixado só quando a rota é aberta. A tela de login fica no pacote principal (é a primeira de quem ainda não entrou).
// Se o pacote sumiu numa publicação nova, lazyComRecarga recarrega a página uma vez.
const GestaoInstrumentosRoute = lazyComRecarga(() => import('./routes/GestaoInstrumentosRoute').then((m) => ({ default: m.GestaoInstrumentosRoute })));
const ArpSearchRoute = lazyComRecarga(() => import('./routes/ArpSearchRoute').then((m) => ({ default: m.ArpSearchRoute })));
const AtasAMontarLista = lazyComRecarga(() => import('./components/atas/montar/AtasAMontarLista').then((m) => ({ default: m.AtasAMontarLista })));
const AtaAMontarPage = lazyComRecarga(() => import('./components/atas/montar/AtaAMontarPage').then((m) => ({ default: m.AtaAMontarPage })));
const ItemBalancesRoute = lazyComRecarga(() => import('./routes/ItemBalancesRoute').then((m) => ({ default: m.ItemBalancesRoute })));
const ItensRoute = lazyComRecarga(() => import('./routes/ItensRoute').then((m) => ({ default: m.ItensRoute })));
const DistribuicaoEquipeRoute = lazyComRecarga(() => import('./routes/DistribuicaoEquipeRoute').then((m) => ({ default: m.DistribuicaoEquipeRoute })));
const ContratosAtaPage = lazyComRecarga(() => import('./components/vinculacao/ContratosAtaPage').then((m) => ({ default: m.ContratosAtaPage })));
const EmpenhosItensPage = lazyComRecarga(() => import('./components/vinculacao/EmpenhosItensPage').then((m) => ({ default: m.EmpenhosItensPage })));
const EmpenhosAoContratoPage = lazyComRecarga(() => import('./components/vinculacao/EmpenhosAoContratoPage').then((m) => ({ default: m.EmpenhosAoContratoPage })));
const NotasForaDoContratoRedirect = lazyComRecarga(() => import('./components/vinculacao/EmpenhosAoContratoPage').then((m) => ({ default: m.NotasForaDoContratoRedirect })));
const ItensUnidadesPage = lazyComRecarga(() => import('./components/alocacao/ItensUnidadesPage').then((m) => ({ default: m.ItensUnidadesPage })));
const ContractsRoute = lazyComRecarga(() => import('./routes/ContractsRoute').then((m) => ({ default: m.ContractsRoute })));
const Contract360Route = lazyComRecarga(() => import('./routes/Contract360Route').then((m) => ({ default: m.Contract360Route })));
const Ata360Route = lazyComRecarga(() => import('./routes/Ata360Route').then((m) => ({ default: m.Ata360Route })));
const ModelosGestaoRoute = lazyComRecarga(() => import('./routes/ModelosGestaoRoute').then((m) => ({ default: m.ModelosGestaoRoute })));
const UsersRoute = lazyComRecarga(() => import('./routes/UsersRoute').then((m) => ({ default: m.UsersRoute })));
const RolesRoute = lazyComRecarga(() => import('./routes/RolesRoute').then((m) => ({ default: m.RolesRoute })));
const DepartmentsRoute = lazyComRecarga(() => import('./routes/DepartmentsRoute').then((m) => ({ default: m.DepartmentsRoute })));
const PaymentsRoute = lazyComRecarga(() => import('./routes/PaymentsRoute').then((m) => ({ default: m.PaymentsRoute })));
const PrevisaoRoute = lazyComRecarga(() => import('./routes/PrevisaoRoute').then((m) => ({ default: m.PrevisaoRoute })));
const FinancialExecutionRoute = lazyComRecarga(() => import('./routes/FinancialExecutionRoute').then((m) => ({ default: m.FinancialExecutionRoute })));
const DefinirSenhaRoute = lazyComRecarga(() => import('./routes/DefinirSenhaRoute').then((m) => ({ default: m.DefinirSenhaRoute })));
const RedefinirSenhaRoute = lazyComRecarga(() => import('./routes/RedefinirSenhaRoute').then((m) => ({ default: m.RedefinirSenhaRoute })));
const AlertRulesRoute = lazyComRecarga(() => import('./routes/AlertRulesRoute').then((m) => ({ default: m.AlertRulesRoute })));
const HolidaysRoute = lazyComRecarga(() => import('./routes/HolidaysRoute').then((m) => ({ default: m.HolidaysRoute })));
const FiscalizacaoInicioPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoInicioPage').then((m) => ({ default: m.FiscalizacaoInicioPage })));
const FiscalizacaoEntregasPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoEntregasPage').then((m) => ({ default: m.FiscalizacaoEntregasPage })));
const FiscalizacaoContratosPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoContratosPage').then((m) => ({ default: m.FiscalizacaoContratosPage })));
const FiscalizacaoBeneficiariosPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoBeneficiariosPage').then((m) => ({ default: m.FiscalizacaoBeneficiariosPage })));
const FiscalizacaoBeneficiario360Page = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoBeneficiario360Page').then((m) => ({ default: m.FiscalizacaoBeneficiario360Page })));
const FiscalizacaoProgramasPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoProgramasPage').then((m) => ({ default: m.FiscalizacaoProgramasPage })));
const FiscalizacaoPrograma360Page = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoPrograma360Page').then((m) => ({ default: m.FiscalizacaoPrograma360Page })));
const AjustesProgramasPage = lazyComRecarga(() => import('./components/fiscalizacao/AjustesProgramasPage').then((m) => ({ default: m.AjustesProgramasPage })));
const FiscalizacaoDistribuicaoPage = lazyComRecarga(() => import('./components/fiscalizacao/FiscalizacaoDistribuicaoPage').then((m) => ({ default: m.FiscalizacaoDistribuicaoPage })));
const RedirecionarConsultaDfd = lazyComRecarga(() => import('./components/pca/AbrirDfdPca').then((m) => ({ default: m.RedirecionarConsultaDfd })));
const PcaInicioPage = lazyComRecarga(() => import('./components/pca/PcaInicioPage').then((m) => ({ default: m.PcaInicioPage })));
const PontosFocaisPage = lazyComRecarga(() => import('./components/pca/PontosFocaisPage').then((m) => ({ default: m.PontosFocaisPage })));
const PcaAreasPage = lazyComRecarga(() => import('./components/pca/PcaAreasPage').then((m) => ({ default: m.PcaAreasPage })));
const PcaCargasPage = lazyComRecarga(() => import('./components/pca/PcaCargasPage').then((m) => ({ default: m.PcaCargasPage })));
const PcaDfdsPage = lazyComRecarga(() => import('./components/pca/PcaDfdsPage').then((m) => ({ default: m.PcaDfdsPage })));
const PcaContratacoesPage = lazyComRecarga(() => import('./components/pca/PcaContratacoesPage').then((m) => ({ default: m.PcaContratacoesPage })));
const PcaExecucaoPage = lazyComRecarga(() => import('./components/pca/PcaExecucaoPage').then((m) => ({ default: m.PcaExecucaoPage })));
const DemandasPage = lazyComRecarga(() => import('./components/pca/demandas/DemandasPage').then((m) => ({ default: m.DemandasPage })));
const PcaItensPage = lazyComRecarga(() => import('./components/pca/PcaItensPage').then((m) => ({ default: m.PcaItensPage })));
const EtapasLicitacaoPage = lazyComRecarga(() => import('./components/licitacao/EtapasLicitacaoPage').then((m) => ({ default: m.EtapasLicitacaoPage })));
const ModelosCronogramaPage = lazyComRecarga(() => import('./components/licitacao/ModelosCronogramaPage').then((m) => ({ default: m.ModelosCronogramaPage })));
const EpcsPage = lazyComRecarga(() => import('./components/licitacao/EpcsPage').then((m) => ({ default: m.EpcsPage })));
const PcaDfd360Page = lazyComRecarga(() => import('./components/pca/PcaDfd360Page').then((m) => ({ default: m.PcaDfd360Page })));
const EmendasInicioPage = lazyComRecarga(() => import('./components/emendas/EmendasInicioPage').then((m) => ({ default: m.EmendasInicioPage })));
const EmendasPedidosPage = lazyComRecarga(() => import('./components/emendas/EmendasPedidosPage').then((m) => ({ default: m.EmendasPedidosPage })));
const EmendasItensEKitsPage = lazyComRecarga(() => import('./components/emendas/EmendasItensEKitsPage').then((m) => ({ default: m.EmendasItensEKitsPage })));
const EmendasBeneficiariosPage = lazyComRecarga(() => import('./components/emendas/EmendasBeneficiariosPage').then((m) => ({ default: m.EmendasBeneficiariosPage })));
const EmendasGruposBeneficiariosPage = lazyComRecarga(() => import('./components/emendas/EmendasGruposBeneficiariosPage').then((m) => ({ default: m.EmendasGruposBeneficiariosPage })));
const EmendasAsparPage = lazyComRecarga(() => import('./components/emendas/EmendasAsparPage').then((m) => ({ default: m.EmendasAsparPage })));
const Pedido360Page = lazyComRecarga(() => import('./components/emendas/pedido360/Pedido360Page').then((m) => ({ default: m.Pedido360Page })));
const EmendasParlamentaresPage = lazyComRecarga(() => import('./components/emendas/parlamentares/EmendasParlamentaresPage').then((m) => ({ default: m.EmendasParlamentaresPage })));
const Parlamentar360Page = lazyComRecarga(() => import('./components/emendas/parlamentares/Parlamentar360Page').then((m) => ({ default: m.Parlamentar360Page })));
const EmendasListaPage = lazyComRecarga(() => import('./components/emendas/emendas360/EmendasListaPage').then((m) => ({ default: m.EmendasListaPage })));
const Emenda360Page = lazyComRecarga(() => import('./components/emendas/emendas360/Emenda360Page').then((m) => ({ default: m.Emenda360Page })));
const GruposUasgsRoute = lazyComRecarga(() => import('./routes/GruposUasgsRoute').then((m) => ({ default: m.GruposUasgsRoute })));

/** Redireciona um endereço antigo para o novo mantendo a busca (?prazo=…, ?fase=…). */
const RedirecionaComBusca: React.FC<{ para: string }> = ({ para }) => {
  const { search } = useLocation();
  return <Navigate to={`${para}${search}`} replace />;
};

const AuthRedirectHandler: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Intercepta parâmetros de hash do Supabase Auth nos e-mails de convite e recuperação
    const hash = window.location.hash;
    if (hash && hash.startsWith('#')) {
      const params = new URLSearchParams(hash.substring(1));
      const type = params.get('type');
      if (type === 'invite') {
        if (location.pathname !== '/definir-senha') {
          navigate('/definir-senha', { replace: true });
          return;
        }
      } else if (type === 'recovery') {
        if (location.pathname !== '/redefinir-senha') {
          navigate('/redefinir-senha', { replace: true });
          return;
        }
      }
    }

    if (isSupabaseConfigured && supabase) {
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
          if (location.pathname !== '/redefinir-senha' && location.pathname !== '/definir-senha') {
            navigate('/redefinir-senha', { replace: true });
          }
        }
      });
      return () => {
        subscription.unsubscribe();
      };
    }
  }, [navigate, location.pathname]);

  return null;
};

const AppFooter: React.FC = () => (
  <footer className="app-footer" style={{
    background: 'var(--primary)',
    color: '#ffffff',
    padding: '0.4rem var(--page-gutter)',
    fontSize: '0.75rem',
    fontFamily: 'var(--font-family)',
    marginTop: 0,
    borderTop: '2px solid #00cc55'
  }}>
    {/* Espelha a barra gov.br do topo: marca | órgão à esquerda, metadado à direita. */}
    <div className="app-footer-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.25rem 1.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <img
          src={fnspLogo}
          alt="FNSP"
          style={{ height: '12px', width: 'auto', display: 'block', filter: 'brightness(0) invert(1)' }}
        />
        <span className="app-footer-full" aria-hidden="true" style={{ opacity: 0.5, margin: '0 0.25rem' }}>|</span>
        <span className="app-footer-full" style={{ fontWeight: 600, opacity: 0.95 }}>Fundo Nacional de Segurança Pública</span>
      </div>
      <p className="app-footer-source" style={{ margin: 0, color: '#cbd5e1', opacity: 0.85, textAlign: 'right' }}>
        Dados: Compras.gov.br e PNCP · © {new Date().getFullYear()}
      </p>
    </div>
  </footer>
);

/**
 * Redirecionamento de compatibilidade para rotas legadas ("/" e "/prazos"),
 * absorvidas pela Gestão de Instrumentos (/instrumentos). Preserva a query
 * string (ex.: ?severity=CRITICA) para não quebrar favoritos e links internos.
 */
const LegacyRouteRedirect: React.FC<{ to: string }> = ({ to }) => {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}`} replace />;
};

/**
 * Entrada do sistema ("/"): o Início de cada perfil. O gestor de emendas tem o seu em /emendas/inicio; os demais,
 * o Painel. Espera o perfil ser lido para não mostrar "Acesso não autorizado" no caminho.
 */
const InicioDoPerfil: React.FC = () => {
  const { role, roleStatus } = useAuth();
  const location = useLocation();
  if (roleStatus === 'loading') return null;
  return <Navigate to={`${rotaInicialDoPerfil(role)}${location.search}`} replace />;
};

const ProtectedLayout: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f8fafc',
        color: 'var(--primary)',
        fontSize: '0.9rem',
        fontWeight: 600
      }}>
        Verificando credenciais governamentais...
      </div>
    );
  }

  // Intercepta acessos diretos via token de convite ou recuperação na URL
  if (typeof window !== 'undefined' && window.location.hash?.includes('type=invite')) {
    return <Navigate to="/definir-senha" replace />;
  }

  if (typeof window !== 'undefined' && window.location.hash?.includes('type=recovery')) {
    return <Navigate to="/redefinir-senha" replace />;
  }

  if (isSupabaseConfigured && !user) {
    return <Navigate to="/login" replace />;
  }

  // Convite aceito, mas a senha ainda não foi criada: só a tela de primeiro acesso.
  if (temSenhaPendente(user)) {
    return <Navigate to="/definir-senha" replace />;
  }

  return <AlertRulesGate>{children}</AlertRulesGate>;
};

const AppContent: React.FC = () => {
  const { pathname } = useLocation();
  const isPublicAuthRoute = ['/login', '/definir-senha', '/redefinir-senha'].includes(pathname);

  return (
    <div className="app-container">
      <AuthRedirectHandler />
      <FalhaTelaBoundary>
      <Suspense fallback={<AuthLoading />}>
        <Routes>
          {/* Rotas Públicas de Acesso e Credenciamento */}
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/definir-senha" element={<DefinirSenhaRoute />} />
          <Route path="/redefinir-senha" element={<RedefinirSenhaRoute />} />

          {/* Rotas Protegidas do Sistema */}
          <Route
            element={
              <ProtectedLayout>
                <AppShell />
              </ProtectedLayout>
            }
          >
            <Route path="/" element={<InicioDoPerfil />} />
            <Route
              path="/instrumentos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'leitor']}>
                  <GestaoInstrumentosRoute />
                </RequireRole>
              }
            />
            <Route
              path="/atas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor']}>
                  <ArpSearchRoute />
                </RequireRole>
              }
            />
            <Route
              path="/itens"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor']}>
                  <ItensRoute />
                </RequireRole>
              }
            />
            {/* Páginas antigas da Carteira, absorvidas pela aba Itens (unidade interna é filtro). */}
            <Route path="/atas/saldos-unidade" element={<LegacyRouteRedirect to="/itens" />} />
            <Route path="/atas/orgaos-participantes" element={<LegacyRouteRedirect to="/itens" />} />
            <Route
              path="/atas/distribuicao"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <DistribuicaoEquipeRoute />
                </RequireRole>
              }
            />
            <Route path="/vinculacao" element={<Navigate to="/vinculacao/contratos" replace />} />
            <Route
              path="/vinculacao/contratos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <ContratosAtaPage />
                </RequireRole>
              }
            />
            <Route
              path="/vinculacao/empenhos-itens"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <EmpenhosItensPage />
                </RequireRole>
              }
            />
            <Route
              path="/vinculacao/empenhos-contrato"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <EmpenhosAoContratoPage />
                </RequireRole>
              }
            />
            <Route path="/vinculacao/notas-fora-do-contrato" element={<NotasForaDoContratoRedirect />} />
            <Route path="/vinculacao/itens-unidades" element={<Navigate to="/alocacao" replace />} />
            <Route
              path="/alocacao"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_saldos']}>
                  <ItensUnidadesPage />
                </RequireRole>
              }
            />
            <Route
              path="/configuracoes/programas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao']}>
                  <AjustesProgramasPage />
                </RequireRole>
              }
            />
            <Route
              path="/configuracoes/modelos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <ModelosGestaoRoute />
                </RequireRole>
              }
            />
            <Route path="/atas/modelos" element={<LegacyRouteRedirect to="/configuracoes/modelos?tipo=atas" />} />
            <Route path="/contratos/modelos" element={<LegacyRouteRedirect to="/configuracoes/modelos?tipo=contratos" />} />
            {/* Ata a montar (migration 238): quem monta a ata é o gestor da ata ou o coordenador (D8). */}
            <Route
              path="/atas/montar"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <AtasAMontarLista />
                </RequireRole>
              }
            />
            <Route
              path="/atas/montar/:ano/:sequencial/:fornecedor"
              element={
                <RequireRole allowedRoles={['admin', 'gestor']}>
                  <AtaAMontarPage />
                </RequireRole>
              }
            />
            <Route
              path="/atas/detalhe/:ataKey"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor']}>
                  <Ata360Route />
                </RequireRole>
              }
            />
            <Route
              path="/atas/detalhe/:ataKey/itens/:numeroItem"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor']}>
                  <ItemBalancesRoute />
                </RequireRole>
              }
            />
            <Route
              path="/contratos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']}>
                  <ContractsRoute />
                </RequireRole>
              }
            />
            <Route
              path="/contratos/:contractKey"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']}>
                  <Contract360Route />
                </RequireRole>
              }
            />
            <Route path="/prazos" element={<LegacyRouteRedirect to="/instrumentos" />} />
            <Route
              path="/pagamentos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']}>
                  <PaymentsRoute />
                </RequireRole>
              }
            />
            <Route
              path="/pagamentos/previsao"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']}>
                  <PrevisaoRoute />
                </RequireRole>
              }
            />
            {/* A previsão era uma aba do Financeiro (PR #56): o endereço antigo leva à lista de contratos dela. */}
            <Route path="/previsao" element={<Navigate to="/pagamentos/previsao?visao=contratos" replace />} />
            <Route
              path="/empenhos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']}>
                  <FinancialExecutionRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/departamentos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'gestor_pca', 'leitor']}>
                  <DepartmentsRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/usuarios"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <UsersRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/perfis"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <RolesRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/regras-alertas"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <AlertRulesRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/grupos-uasgs"
              element={
                <RequireRole allowedRoles={['admin', 'gestor', 'gestor_saldos', 'leitor']}>
                  <GruposUasgsRoute />
                </RequireRole>
              }
            />
            <Route
              path="/admin/feriados"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <HolidaysRoute />
                </RequireRole>
              }
            />
            {/* Emendas parlamentares (migration 155): gestor de emendas (CAEP) e coordenador alteram; consulta lê. */}
            <Route path="/emendas" element={<Navigate to="/emendas/pedidos" replace />} />
            <Route
              path="/emendas/inicio"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasInicioPage />
                </RequireRole>
              }
            />
            <Route
              path="/emendas/pedidos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasPedidosPage />
                </RequireRole>
              }
            />
            {/* Emendas (aba) e Emenda 360 (protótipo aprovado em 27/10/2026): substituem Pedidos › Por emenda. */}
            <Route
              path="/emendas/emendas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasListaPage />
                </RequireRole>
              }
            />
            <Route
              path="/emendas/emendas/:ano/:numero"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <Emenda360Page />
                </RequireRole>
              }
            />
            {/* Parlamentares (aba) e Parlamentar 360 (protótipo aprovado em 27/10/2026): substituem Pedidos › Por parlamentar. */}
            <Route
              path="/emendas/parlamentares"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasParlamentaresPage />
                </RequireRole>
              }
            />
            <Route
              path="/emendas/parlamentares/:autorId"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <Parlamentar360Page />
                </RequireRole>
              }
            />
            {/* Pedido 360 (protótipo aprovado em 27/10/2026): pelo número no parlamentar e no ano (1/2026); sem número, pelo identificador interno. */}
            <Route
              path="/emendas/parlamentares/:autorId/pedidos/:ano/:ordem"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <Pedido360Page />
                </RequireRole>
              }
            />
            <Route
              path="/emendas/pedidos/id/:id"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <Pedido360Page />
                </RequireRole>
              }
            />
            <Route
              path="/emendas/itens"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasItensEKitsPage />
                </RequireRole>
              }
            />
            {/* Kits virou a visão Por kit de Emendas › Itens */}
            <Route path="/emendas/kits" element={<Navigate to="/emendas/itens?ver=kit" replace />} />
            <Route
              path="/emendas/beneficiarios"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasBeneficiariosPage />
                </RequireRole>
              }
            />
            {/* Grupo de cada beneficiário (migration 218): base da coluna Captação principal; a consulta só lê. */}
            <Route
              path="/emendas/grupos-beneficiarios"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas', 'leitor']}>
                  <EmendasGruposBeneficiariosPage />
                </RequireRole>
              }
            />
            {/* ASPAR dos órgãos estaduais (migration 205): contatos, só coordenador e gestor de emendas leem e alteram. */}
            <Route
              path="/emendas/aspar"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_emendas']}>
                  <EmendasAsparPage />
                </RequireRole>
              }
            />
            {/* Fiscalização de contratos pela SFC/CGLIC (migration 259): Painel no Início e Distribuição do coordenador. */}
            <Route
              path="/fiscalizacao/inicio"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoInicioPage />
                </RequireRole>
              }
            />
            {/* Licitação (migration 360): só o coordenador até a entrega 3. */}
            <Route path="/licitacao" element={<Navigate to="/licitacao/epcs" replace />} />
            <Route
              path="/licitacao/epcs"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <EpcsPage />
                </RequireRole>
              }
            />
            <Route
              path="/configuracoes/etapas-licitacao"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <EtapasLicitacaoPage />
                </RequireRole>
              }
            />
            <Route
              path="/configuracoes/cronogramas"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <ModelosCronogramaPage />
                </RequireRole>
              }
            />
            <Route path="/pca" element={<Navigate to="/pca/inicio" replace />} />
            <Route
              path="/pca/inicio"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaInicioPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/pontos-focais"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca']}>
                  <PontosFocaisPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/areas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaAreasPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/dfds"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaDfdsPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/dfds/:ano/:numero"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaDfd360Page />
                </RequireRole>
              }
            />
            <Route
              path="/pca/contratacoes"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaContratacoesPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/itens"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaItensPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/execucao"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaExecucaoPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/demandas"
              element={
                <RequireRole allowedRoles={[...KNOWN_APP_ROLES]}>
                  <DemandasPage />
                </RequireRole>
              }
            />
            <Route
              path="/pca/consulta"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <RedirecionarConsultaDfd />
                </RequireRole>
              }
            />
            <Route
              path="/pca/cargas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_pca', 'leitor']}>
                  <PcaCargasPage />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/programas"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoProgramasPage />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/programas/:id"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoPrograma360Page />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/contratos"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoContratosPage />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/beneficiarios"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoBeneficiariosPage />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/beneficiarios/:chave"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoBeneficiario360Page />
                </RequireRole>
              }
            />
            <Route
              path="/fiscalizacao/itens"
              element={
                <RequireRole allowedRoles={['admin', 'gestor_fiscalizacao', 'leitor']}>
                  <FiscalizacaoEntregasPage />
                </RequireRole>
              }
            />
            {/* A antiga aba Entregas virou a aba Itens (11/11/2026): o endereço antigo leva para a nova, com os filtros. */}
            <Route path="/fiscalizacao/entregas" element={<RedirecionaComBusca para="/fiscalizacao/itens" />} />
            <Route
              path="/fiscalizacao/distribuicao"
              element={
                <RequireRole allowedRoles={['admin']}>
                  <FiscalizacaoDistribuicaoPage />
                </RequireRole>
              }
            />
            {/* As abas Autores e Por autor viraram a aba Parlamentares (com "Mostrar" para quem não tem pedido). */}
            <Route path="/emendas/autores" element={<Navigate to="/emendas/parlamentares" replace />} />
            <Route path="/emendas/por-autor" element={<Navigate to="/emendas/parlamentares" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
      </FalhaTelaBoundary>

      {!isPublicAuthRoute && <AppFooter />}
    </div>
  );
};

const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <SelectionProvider>
                <AppContent />
              </SelectionProvider>
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
