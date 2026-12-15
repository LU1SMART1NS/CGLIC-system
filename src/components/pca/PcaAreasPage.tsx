import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ActionButton, AppSelect, StatusBadge, Tabs, useToast } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { useAuth } from '../../context/AuthContext';
import { useDepartments } from '../../hooks/useDepartments';
import { podeImportarPca, useDefinirAreaPca, usePcaAreas } from '../../hooks/usePca';
import type { AreaDoPca } from '../../services/pcaService';
import { sugerirUnidade } from '../../utils/pcaAreas';
import { formatDataHoraBR } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { QualidadeDasAreas } from './QualidadeDasAreas';

type Segmento = 'SEM_UNIDADE' | 'LIGADAS' | 'TODAS';

const fraco: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-muted)' };

/**
 * Ajustes › Áreas (migration 333): liga cada área requisitante do PGC (o CSV traz o nome por extenso) a uma unidade
 * interna (Ajustes › Unidades Internas). Não cria unidade: só o de-para. Com a ligação, os DFDs e o Início
 * mostram a sigla, e a unidade ligada passa a "em uso" (só desativa). O gestor de PCA e o coordenador ligam; a
 * consulta lê. A sugestão aparece quando o nome bate com uma única unidade ativa.
 * "Qualidade por ciclo" (entrega 6a): itens genéricos, devoluções e aceitos por área em cada PCA.
 */
export const PcaAreasPage: React.FC = () => {
  const { role } = useAuth();
  const toast = useToast();
  const areasQ = usePcaAreas();
  const unidadesQ = useDepartments();
  const definir = useDefinirAreaPca();
  const [salvando, setSalvando] = useState<string | null>(null);
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>(null);
  const pode = podeImportarPca(role);
  // Abas da tela (padrão da Previsão e dos Modelos): a ligação das áreas e a qualidade por ciclo.
  const [params, setParams] = useSearchParams();
  const visao: 'unidades' | 'qualidade' = params.get('aba') === 'qualidade' ? 'qualidade' : 'unidades';
  const trocarVisao = (id: string) => {
    const p = new URLSearchParams(params);
    if (id === 'qualidade') p.set('aba', 'qualidade');
    else p.delete('aba');
    setParams(p, { replace: true });
  };

  const areas = useMemo(() => areasQ.data ?? [], [areasQ.data]);
  const unidades = useMemo(() => unidadesQ.data ?? [], [unidadesQ.data]);
  const ativas = useMemo(() => unidades.filter((u) => u.ativo), [unidades]);
  const semUnidade = areas.filter((a) => !a.sigla);
  const segmento: Segmento = segmentoEscolhido ?? (semUnidade.length ? 'SEM_UNIDADE' : 'TODAS');
  const lista = segmento === 'SEM_UNIDADE' ? semUnidade : segmento === 'LIGADAS' ? areas.filter((a) => a.sigla) : areas;

  const ligar = async (a: AreaDoPca, sigla: string | null) => {
    setSalvando(a.areaPgc);
    try {
      await definir.mutateAsync({ areaPgc: a.areaPgc, sigla });
      toast.success(sigla ? `${a.areaPgc} ligada à unidade ${sigla}.` : `${a.areaPgc} ficou sem unidade.`);
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível gravar a unidade.');
    } finally {
      setSalvando(null);
    }
  };

  const colunas: Column<AreaDoPca>[] = [
    { key: 'area', header: 'Área requisitante no PGC', priority: 'primary', minWidth: '260px', sortValue: (a) => a.areaPgc, render: (a) => <>
      <b>{a.areaPgc}</b>
      <div style={fraco}>{a.dfds} {a.dfds === 1 ? 'DFD' : 'DFDs'} · {a.itens} {a.itens === 1 ? 'item' : 'itens'} · último PCA {a.ultimoAnoPca}</div>
    </> },
    { key: 'unidade', header: 'Unidade interna', minWidth: '220px', sortValue: (a) => a.sigla ?? '', render: (a) => {
      const sugestao = a.sigla ? null : sugerirUnidade(a.areaPgc, unidades);
      if (!pode) {
        return a.sigla ? <b>{a.sigla}</b> : <StatusBadge label="Sem unidade" variant="neutral" size="sm" dot={false} />;
      }
      const opcoes = a.sigla && !ativas.some((u) => u.sigla === a.sigla) ? [{ sigla: a.sigla, nomeCompleto: '(desativada)' }, ...ativas] : ativas;
      return (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <AppSelect
            aria-label={`Unidade interna de ${a.areaPgc}`}
            value={a.sigla ?? ''}
            disabled={salvando === a.areaPgc || unidadesQ.isLoading}
            onChange={(e) => void ligar(a, e.target.value || null)}
            data-testid={`pca-areas-unidade-${a.areaPgc}`}
          >
            <option value="">Sem unidade</option>
            {opcoes.map((u) => <option key={u.sigla} value={u.sigla}>{u.sigla} · {u.nomeCompleto}</option>)}
          </AppSelect>
          {sugestao && (
            <ActionButton action="aplicarSugestao" label={`Usar ${sugestao}`} size="sm" disabled={salvando === a.areaPgc}
              onClick={() => void ligar(a, sugestao)} data-testid={`pca-areas-sugestao-${a.areaPgc}`} />
          )}
        </div>
      );
    } },
    { key: 'quem', header: 'Ligada por', hideBelow: 'md', sortValue: (a) => a.definidoEm ?? '', render: (a) => (a.sigla && a.definidoEm
      ? <>{a.definidoPorNome ?? '—'}<div style={fraco}>{formatDataHoraBR(a.definidoEm)}</div></>
      : <span style={fraco}>—</span>) }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        title="Áreas requisitantes"
        subtitle="Ligue cada área do PGC à unidade interna, para ver os DFDs pela sigla."
        hint="O CSV do PGC traz a área pelo nome por extenso. Aqui ela é ligada a uma unidade de Ajustes › Unidades Internas; nenhuma unidade é criada. Uma unidade ligada a uma área do PCA só pode ser desativada, não excluída."
        icon={<Building size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={() => areasQ.refetch()} isRefreshing={areasQ.isFetching} lastUpdated={areasQ.dataUpdatedAt || null} dataTestId="pca-areas-atualizar" tooltipTitle="Recarregar as áreas" />}
      />
      <Tabs
        tabs={[{ id: 'unidades', label: 'Unidades' }, { id: 'qualidade', label: 'Qualidade por ciclo' }]}
        activeTabId={visao}
        onTabChange={trocarVisao}
        ariaLabel="Visão das áreas"
        testId="pca-areas-visao"
      />
      {visao === 'qualidade' ? <QualidadeDasAreas /> : (
      <>
      <CarteiraSegmentTabs<Segmento>
        testIdPrefix="pca-areas"
        ariaLabel="Áreas requisitantes"
        active={segmento}
        onSelect={setSegmento}
        segments={[
          { id: 'SEM_UNIDADE', label: 'Sem unidade', count: semUnidade.length, dot: semUnidade.length ? 'var(--color-warning-solid)' : undefined },
          { id: 'LIGADAS', label: 'Ligadas', count: areas.length - semUnidade.length },
          { id: 'TODAS', label: 'Todas', count: areas.length }
        ]}
      />
      <AdminListShell
        testId="pca-areas-lista"
        isLoading={areasQ.isLoading}
        isError={areasQ.isError}
        errorTitle="Não foi possível carregar as áreas"
        errorMessage={mensagemDaLeitura(areasQ.error)}
        onRetry={() => void areasQ.refetch()}
        isEmpty={!areasQ.isLoading && lista.length === 0}
        emptyTitle={areas.length === 0 ? 'Nenhuma área ainda.' : segmento === 'SEM_UNIDADE' ? 'Todas as áreas estão ligadas a uma unidade.' : 'Nenhuma área aqui.'}
        emptyDescription={areas.length === 0 ? 'As áreas aparecem com a carga do CSV do PCA, em Ajustes › Cargas.' : 'Escolha outra situação para ver as demais.'}
      >
        <DataTable<AreaDoPca> testId="pca-areas-tabela" className="data-table-container--flush" data={lista}
          keyExtractor={(a) => a.areaPgc} columns={colunas} />
      </AdminListShell>
      </>
      )}
    </PageContainer>
  );
};
