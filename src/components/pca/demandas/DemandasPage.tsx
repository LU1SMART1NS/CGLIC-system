import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { ActionButton, NoticeBar, PageContainer, PageHeader, Tabs, useConfirmDialog } from '../../../design-system';
import { ANO_DO_PCA } from './demandasEstado';
import { estadoDeExemplo } from './demandasExemplo';
import { MinhasDemandas } from './MinhasDemandas';
import { DemandasDaDiretoria } from './DemandasDaDiretoria';
import { ConsolidacaoDemandas } from './ConsolidacaoDemandas';
import { FinalidadesInstituicoes } from './FinalidadesInstituicoes';
import { PontosFocais } from './PontosFocais';
import { DemandasDoDemandante } from './DemandasDoDemandante';
import { useAuth } from '../../../context/AuthContext';

const ABAS = [
  { id: 'coordenacao', label: 'Coordenação' },
  { id: 'ponto-focal', label: 'Ponto focal' },
  { id: 'consolidacao', label: 'Consolidação' },
  { id: 'finalidades', label: 'Finalidades' },
  { id: 'pontos-focais', label: 'Pontos focais' }
];

/**
 * Planejamento › Demandas: protótipo da coleta de demandas do próximo PCA (docs/pca/plano-do-modulo.md, seção 8.1), já no
 * padrão visual do sistema. Uma aba para cada papel do fluxo. Dados fictícios e só na memória da tela: nada é gravado, e
 * recarregar volta ao começo. Por isso só o coordenador e o gestor de PCA veem. A aba Pontos focais já é de verdade
 * (migration 362). O Demandante vê só a que Coordenação está ligado.
 */
export const DemandasPage: React.FC = () => {
  const { role } = useAuth();
  return role === 'demandante' ? <DemandasDoDemandante /> : <PrototipoDaColeta />;
};

const PrototipoDaColeta: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [estado, setEstado] = useState(estadoDeExemplo);
  const [versao, setVersao] = useState(0);
  const confirm = useConfirmDialog();
  const aba = ABAS.some((a) => a.id === params.get('aba')) ? (params.get('aba') as string) : 'coordenacao';

  const recomecar = async () => {
    if (!(await confirm({ title: 'Recomeçar o protótipo?', message: 'Tudo o que foi mudado nesta tela volta aos dados de exemplo.', confirmLabel: 'Recomeçar' }))) return;
    setEstado(estadoDeExemplo());
    setVersao((v) => v + 1);
  };
  const gravaNoBanco = aba === 'pontos-focais';
  const visao = { estado, mudar: setEstado };

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Demandas"
        subtitle={`Coleta de demandas do PCA ${ANO_DO_PCA}: do pedido da Coordenação à contratação.`}
        hint="A Coordenação cadastra a demanda e envia ao ponto focal da Diretoria. O ponto focal aceita ou devolve, agrupa os itens em DFDs, lança no PGC e registra o nº. A CGLIC consolida os itens lançados e forma as contratações. Cada aba mostra a tela de um desses papéis; o que muda numa aba aparece nas outras."
        icon={<ClipboardList size={26} color="var(--primary)" aria-hidden="true" />}
        actions={!gravaNoBanco && <ActionButton action="restaurar" size="sm" label="Recomeçar" onClick={() => void recomecar()} data-testid="demandas-recomecar" />}
      />
      {gravaNoBanco ? (
        <NoticeBar tone="info" testId="demandas-aviso-gravado">Esta aba já grava: os pontos focais são os de verdade. As outras abas ainda são protótipo, com pontos focais fictícios.</NoticeBar>
      ) : (
        <NoticeBar tone="warning" testId="demandas-aviso-prototipo">
          Protótipo com dados fictícios: nada do que for mudado aqui é gravado, e recarregar a página volta ao começo. Não use para registrar demandas reais.
        </NoticeBar>
      )}
      <Tabs tabs={ABAS} activeTabId={aba} onTabChange={(id) => setParams({ aba: id }, { replace: true })} ariaLabel="Papéis da coleta de demandas" testId="demandas-abas" />
      <div role="tabpanel" id={`tabpanel-${aba}`} aria-labelledby={`tab-${aba}`} key={`${aba}-${versao}`} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {aba === 'coordenacao' && <MinhasDemandas {...visao} />}
        {aba === 'ponto-focal' && <DemandasDaDiretoria {...visao} />}
        {aba === 'consolidacao' && <ConsolidacaoDemandas {...visao} />}
        {aba === 'finalidades' && <FinalidadesInstituicoes {...visao} />}
        {aba === 'pontos-focais' && <PontosFocais />}
      </div>
    </PageContainer>
  );
};
