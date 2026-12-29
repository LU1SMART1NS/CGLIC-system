import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { ActionButton, NoticeBar, PageContainer, PageHeader, Tabs, useConfirmDialog } from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { useColeta } from '../../../hooks/useDemandasColeta';
import type { Coleta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { AcompanhamentoDaColeta } from './AcompanhamentoDaColeta';
import { textoDoPeriodo } from './coleta';
import { ConsolidacaoDemandas } from './ConsolidacaoDemandas';
import { DemandasDaDiretoria } from './DemandasDaDiretoria';
import { ANO_DO_PCA } from './demandasEstado';
import { estadoDeExemplo } from './demandasExemplo';
import { DemandasRecebidas } from './DemandasRecebidas';
import { FinalidadesInstituicoes } from './FinalidadesInstituicoes';
import { MinhasDemandas } from './MinhasDemandas';
import { PedidosDaColeta } from './PedidosDaColeta';
import { PontosFocais } from './PontosFocais';

type Aba = 'coordenacao' | 'recebidas' | 'acompanhamento' | 'pedidos' | 'pontos-focais' | 'dfds' | 'contratacoes' | 'finalidades';
const ROTULO: Record<Aba, string> = {
  coordenacao: 'Minha Coordenação', recebidas: 'Minha Diretoria', acompanhamento: 'Acompanhamento', pedidos: 'Pedidos à CGLIC', 'pontos-focais': 'Pontos focais',
  dfds: 'DFDs (protótipo)', contratacoes: 'Contratações (protótipo)', finalidades: 'Finalidades (protótipo)'
};
const DA_CGLIC: Aba[] = ['acompanhamento', 'pedidos', 'pontos-focais', 'dfds', 'contratacoes', 'finalidades'];
const PROTOTIPO: Aba[] = ['dfds', 'contratacoes', 'finalidades'];

/**
 * Planejamento › Demandas: coleta de demandas do próximo PCA (docs/pca/plano-do-modulo.md, seção 8.1). Cada pessoa vê a parte
 * dela: a Coordenação, a do Demandante; o ponto focal, a da Diretoria dele, com qualquer perfil; o coordenador e o gestor de
 * PCA, tudo. As demandas e os pedidos são gravados (migration 363). DFDs, contratações e finalidades ainda são protótipo, com
 * dados fictícios só na memória da tela, e por isso só a CGLIC vê.
 */
export const DemandasPage: React.FC = () => {
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const coleta = useColeta(ANO_DO_PCA);
  const [estado, setEstado] = useState(estadoDeExemplo);
  const [versao, setVersao] = useState(0);
  const confirm = useConfirmDialog();
  const ehCglic = role === 'admin' || role === 'gestor_pca';
  const abas: Aba[] = [...(coleta.data?.coordenacao ? ['coordenacao' as const] : []), ...(coleta.data?.pontoFocalDe ? ['recebidas' as const] : []), ...(ehCglic ? DA_CGLIC : [])];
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

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Demandas"
        subtitle={`Coleta de demandas do PCA ${ANO_DO_PCA}: do pedido da Coordenação à contratação.`}
        hint="A Coordenação cadastra a demanda e envia ao ponto focal da Diretoria. O ponto focal aceita ou devolve com o motivo. A CGLIC define o período da coleta, acompanha e responde aos pedidos."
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
        <AdminListShell isEmpty emptyTitle={role === 'demandante' ? 'Seu acesso ainda não tem Coordenação' : 'Esta tela é da coleta de demandas'}
          emptyDescription={role === 'demandante' ? 'Peça à CGLIC para ligar o seu usuário à sua Coordenação.' : 'Ela abre para as Coordenações, os pontos focais das Diretorias e a CGLIC.'}>{null}</AdminListShell>
      )) : (
        <div {...(abas.length > 1 ? { role: 'tabpanel', id: `tabpanel-${aba}`, 'aria-labelledby': `tab-${aba}` } : {})} key={`${aba}-${versao}`} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {aba === 'coordenacao' && comColeta((c) => <MinhasDemandas coleta={c} />)}
          {aba === 'recebidas' && comColeta((c) => <DemandasRecebidas coleta={c} />)}
          {aba === 'acompanhamento' && comColeta((c) => <AcompanhamentoDaColeta coleta={c} />)}
          {aba === 'pedidos' && comColeta((c) => <PedidosDaColeta coleta={c} />)}
          {aba === 'pontos-focais' && <PontosFocais />}
          {aba === 'dfds' && <DemandasDaDiretoria {...visao} />}
          {aba === 'contratacoes' && <ConsolidacaoDemandas {...visao} />}
          {aba === 'finalidades' && <FinalidadesInstituicoes {...visao} />}
        </div>
      )}
    </PageContainer>
  );
};
