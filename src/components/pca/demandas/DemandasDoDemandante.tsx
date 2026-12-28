import React from 'react';
import { ClipboardList } from 'lucide-react';
import { NoticeBar, PageContainer, PageHeader } from '../../../design-system';
import { useMeusVinculos } from '../../../hooks/useDemandasVinculos';
import type { PapelNaColeta } from '../../../services/demandasVinculosService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { ANO_DO_PCA } from './demandasEstado';
import { texto } from './demandasEstilos';
import { Bloco, Dados } from './demandasUi';

const ROTULO: Record<PapelNaColeta, string> = { COORDENACAO: 'Sua Coordenação', TITULAR: 'Ponto focal, titular', SUBSTITUTO: 'Ponto focal, substituto' };

/** O que a pessoa da Coordenação vê enquanto a coleta não grava: a quem está ligada. Os exemplos do protótipo não aparecem. */
export const DemandasDoDemandante: React.FC = () => {
  const { data = [], isLoading, isError, error, refetch } = useMeusVinculos();
  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader title="Demandas" subtitle={`Coleta de demandas do PCA ${ANO_DO_PCA}.`} icon={<ClipboardList size={26} color="var(--primary)" aria-hidden="true" />} />
      <NoticeBar tone="info" testId="demandas-coleta-fechada">A coleta ainda não começou. Quando abrir, você cadastra aqui as demandas da sua Coordenação.</NoticeBar>
      <AdminListShell isLoading={isLoading} isError={isError} errorTitle="Não foi possível carregar o seu acesso" errorMessage={error?.message} onRetry={() => void refetch()}
        isEmpty={data.length === 0} emptyTitle="Seu acesso ainda não tem Coordenação" emptyDescription="Peça à CGLIC para ligar o seu usuário à sua Coordenação.">
        <Bloco titulo="Seu acesso" testId="demandas-meu-acesso">
          <Dados pares={data.map((v) => [ROTULO[v.papel], `${v.sigla} · ${v.nome}${v.superior ? ` (${v.superior})` : ''}`])} />
          <p style={texto}>Se algo estiver errado, peça à CGLIC para corrigir.</p>
        </Bloco>
      </AdminListShell>
    </PageContainer>
  );
};
