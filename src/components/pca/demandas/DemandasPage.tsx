import React, { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { ActionButton, NoticeBar, PageContainer, PageHeader, Tabs, useConfirmDialog } from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { useColeta } from '../../../hooks/useDemandasColeta';
import type { Coleta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { AcompanhamentoDaColeta } from './AcompanhamentoDaColeta';
import { textoDoPeriodo } from './coleta';
import { ConsolidacaoDemandas } from './ConsolidacaoDemandas';
import { ANO_DO_PCA } from './demandasEstado';
import { estadoDeExemplo } from './demandasExemplo';
import { DemandasRecebidas } from './DemandasRecebidas';
import { DfdsDaColeta } from './DfdsDaColeta';
import { FinalidadesInstituicoes } from './FinalidadesInstituicoes';
import { MinhasDemandas } from './MinhasDemandas';
import { PedidosDaColeta } from './PedidosDaColeta';

type Aba = 'coordenacao' | 'recebidas' | 'acompanhamento' | 'pedidos' | 'dfds' | 'contratacoes' | 'finalidades';
const ROTULO: Record<Aba, string> = {
  coordenacao: 'Minhas demandas', recebidas: 'Demandas recebidas', acompanhamento: 'Acompanhamento', pedidos: 'Pedidos à CGLIC',
  dfds: 'DFDs', contratacoes: 'Contratações (protótipo)', finalidades: 'Finalidades'
};
const DA_CGLIC: Aba[] = ['acompanhamento', 'pedidos', 'finalidades', 'dfds', 'contratacoes'];
const PROTOTIPO: Aba[] = ['contratacoes'];

/**
 * Planejamento › Demandas: coleta de demandas do próximo PCA (docs/pca/plano-do-modulo.md, seção 8.1). Cada pessoa vê a parte
 * dela, pela unidade a que é ligada e com qualquer perfil: Minhas demandas e, na unidade requisitante, também Demandas recebidas
 * (migration 366) e DFDs (367); o coordenador e o gestor de PCA, tudo. As demandas, os pedidos (migration 363), a tabela de finalidades (364) e os DFDs são gravados. As contratações ainda são
 * protótipo, com dados fictícios só na memória da tela, e por isso só a CGLIC vê.
 */
export const DemandasPage: React.FC = () => {
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const coleta = useColeta(ANO_DO_PCA);
  const [estado, setEstado] = useState(estadoDeExemplo);
  const [versao, setVersao] = useState(0);
  const confirm = useConfirmDialog();
  const ehCglic = role === 'admin' || role === 'gestor_pca';
  const abas: Aba[] = [...new Set<Aba>([...(coleta.data?.coordenacao ? ['coordenacao' as const] : []), ...(coleta.data?.pontoFocalDe ? ['recebidas' as const, 'dfds' as const] : []), ...(ehCglic ? DA_CGLIC : [])])];
  const padrao = ehCglic ? 'acompanhamento' : abas[0];
  const aba = abas.find((a) => a === params.get('aba')) ?? padrao;
  const prototipo = PROTOTIPO.includes(aba);
  const visao = { estado, mudar: setEstado };

  const recomecar = async () => {
    if (!(await confirm({ title: 'Recomeçar o protótipo?', message: 'Tudo o que foi mudado nas abas de protótipo volta aos dados de exemplo.', confirmLabel: 'Recomeçar' }))) return;
    setEstado(estadoDeExemplo());
    setVersao((v) => v + 1);
  };
  const comColeta = (tela: (c: Coleta) => React.ReactNode) => coleta.data ? tela(coleta.data)
    : <AdminListShell isLoading={coleta.isLoading} isError={coleta.isError} errorTitle="Não foi possível carregar as demandas" errorMessage={coleta.error?.message} onRetry={() => void coleta.refetch()}>{null}</AdminListShell>;

  // A aba foi para Ajustes › Pontos focais: o endereço antigo continua valendo.
  if (ehCglic && params.get('aba') === 'pontos-focais') return <Navigate to="/pca/pontos-focais" replace />;
  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Demandas"
        subtitle={`Coleta de demandas do PCA ${ANO_DO_PCA}: do pedido da unidade à contratação.`}
        hint="O Demandante cadastra as demandas da unidade dele e envia à unidade requisitante. O Requisitante aceita ou devolve com o motivo e junta as demandas para formar os DFDs. A CGLIC define o período da coleta, acompanha e responde aos pedidos."
        icon={<ClipboardList size={26} color="var(--primary)" aria-hidden="true" />}
        actions={prototipo && <ActionButton action="restaurar" size="sm" label="Recomeçar" onClick={() => void recomecar()} data-testid="demandas-recomecar" />}
      />
      {prototipo && (
        <NoticeBar tone="warning" testId="demandas-aviso-prototipo">
          Protótipo com dados fictícios: nada do que for mudado nesta aba é gravado, e recarregar a página volta ao começo. As demandas reais não aparecem aqui.
        </NoticeBar>
      )}
      {coleta.data && (aba === 'coordenacao' || aba === 'recebidas') && (
        <NoticeBar tone={coleta.data.aberta ? 'success' : 'info'} testId="demandas-periodo-aviso">
          {textoDoPeriodo(coleta.data)}{!coleta.data.aberta && aba === 'coordenacao' && ' Agora só dá para consultar; a demanda devolvida ainda pode ser corrigida e reenviada.'}
        </NoticeBar>
      )}
      {abas.length > 1 && <Tabs tabs={abas.map((id) => ({ id, label: ROTULO[id] }))} activeTabId={aba} onTabChange={(id) => setParams({ aba: id }, { replace: true })} ariaLabel="Partes da coleta de demandas" testId="demandas-abas" />}
      {!aba ? comColeta(() => (
        <AdminListShell isEmpty emptyTitle={role === 'demandante' ? 'Seu acesso ainda não tem unidade' : 'Esta tela é da coleta de demandas'}
          emptyDescription={role === 'demandante' ? 'Peça à CGLIC para ligar o seu usuário à sua unidade.' : 'Ela abre para os Demandantes, os Requisitantes e a CGLIC.'}>{null}</AdminListShell>
      )) : (
        <div {...(abas.length > 1 ? { role: 'tabpanel', id: `tabpanel-${aba}`, 'aria-labelledby': `tab-${aba}` } : {})} key={`${aba}-${versao}`} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {aba === 'coordenacao' && comColeta((c) => <MinhasDemandas coleta={c} />)}
          {aba === 'recebidas' && comColeta((c) => <DemandasRecebidas coleta={c} />)}
          {aba === 'acompanhamento' && comColeta((c) => <AcompanhamentoDaColeta coleta={c} />)}
          {aba === 'pedidos' && comColeta((c) => <PedidosDaColeta coleta={c} />)}
          {aba === 'dfds' && comColeta((c) => <DfdsDaColeta coleta={c} />)}
          {aba === 'contratacoes' && <ConsolidacaoDemandas {...visao} />}
          {aba === 'finalidades' && <FinalidadesInstituicoes />}
        </div>
      )}
    </PageContainer>
  );
};
