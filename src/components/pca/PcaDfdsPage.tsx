import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ErrorState } from '../../design-system/components/ErrorState';
import { SkeletonLoader } from '../../design-system/components/SkeletonLoader';
import { AppSelect, NoticeBar } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraPagination } from '../carteira/CarteiraPagination';
import { useCarteiraPagination } from '../carteira/useCarteiraPagination';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { usePcaTriagem, type DfdNaTriagem } from '../../hooks/usePcaTriagem';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { ROTULO_REGRA, dataBR, type RegraPca, type SituacaoDfdPca } from '../../utils/pcaDetector';
import { formatCurrency } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { SituacaoDoDfdBadge } from './pcaTriagemUi';
import { fraco, plural, rotaDoDfd } from './pcaTriagem';

const POR_PAGINA = 25;
type Segmento = SituacaoDfdPca | 'TODOS';
const ORDEM_REGRAS: RegraPca[] = ['Q3', 'Q1', 'Q2', 'Q8', 'Q7', 'Q9'];

/** Resumo dos achados abertos: "Q1 ×3 · Q8" vira rótulos curtos, os de devolução primeiro. */
function resumoDosAchados(t: DfdNaTriagem): string {
  const conta = new Map<RegraPca, number>();
  for (const a of t.abertos) conta.set(a.regra, (conta.get(a.regra) ?? 0) + 1);
  return ORDEM_REGRAS.filter((r) => conta.has(r))
    .map((r) => (r === 'Q3' || r === 'Q7' ? ROTULO_REGRA[r] : `${ROTULO_REGRA[r]} (${conta.get(r)})`))
    .join(' · ');
}

/**
 * PCA › DFDs (entrega 2, migration 338): fila de triagem dos DFDs do PCA. Trilho Devolver · Devolvidos · Atenção ·
 * Aptos · Todos, pelas regras do detector (src/utils/pcaDetector.ts) e pelas devoluções registradas. A linha abre o
 * DFD 360, onde se aceita achado com motivo, se gera o despacho e se registra a devolução feita no PGC.
 */
export const PcaDfdsPage: React.FC = () => {
  const navigate = useNavigateWithOrigin();
  const [params, setParams] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const t = usePcaTriagem(uasg, Number(params.get('pca')) || null);
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>((params.get('situacao') as Segmento) || null);
  const [busca, setBusca] = useState('');

  const conta = (s: Segmento) => (s === 'TODOS' ? t.triagem.length : t.triagem.filter((d) => d.situacao === s).length);
  const segmento: Segmento = segmentoEscolhido ?? (conta('DEVOLVER') ? 'DEVOLVER' : 'TODOS');
  const daAba = useMemo(() => t.triagem.filter((d) => segmento === 'TODOS' || d.situacao === segmento), [t.triagem, segmento]);
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return daAba.filter((d) => !q || `${d.dfd.numeroDfd} ${d.dfd.area} ${d.dfd.siglaArea ?? ''}`.toLowerCase().includes(q));
  }, [daAba, busca]);
  const { currentPage, setPage, pageItems } = useCarteiraPagination(filtrados, (d: DfdNaTriagem) => d.dfd.numeroDfd, POR_PAGINA);

  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  const colunas: Column<DfdNaTriagem>[] = [
    { key: 'dfd', header: 'DFD', priority: 'primary', sortValue: (d) => d.dfd.dfdAno * 1e6 + d.dfd.dfdNumero, sortFirstDir: 'desc', render: (d) => <b>{d.dfd.numeroDfd}</b> },
    { key: 'area', header: 'Área requisitante', minWidth: '180px', sortValue: (d) => d.dfd.siglaArea ?? d.dfd.area, render: (d) => (d.dfd.siglaArea ? <><b>{d.dfd.siglaArea}</b><div style={fraco}>{d.dfd.area}</div></> : d.dfd.area) },
    { key: 'situacao', header: 'Situação', sortValue: (d) => d.situacao, render: (d) => (
      <>
        <SituacaoDoDfdBadge situacao={d.situacao} prazoVencido={d.prazoVencido} reenviado={d.reenviado} />
        {d.situacao === 'DEVOLVIDO' && d.devolucao && (
          <div style={fraco}>{d.devolucao.prazoReenvio ? `${d.prazoVencido ? 'prazo venceu' : 'reenvio até'} ${dataBR(d.devolucao.prazoReenvio)}` : `devolvido em ${dataBR(d.devolucao.devolvidoEm)}`}</div>
        )}
      </>
    ) },
    { key: 'achados', header: 'Achados abertos', minWidth: '220px', sortValue: (d) => d.abertos.length, sortFirstDir: 'desc', render: (d) => (d.abertos.length ? <span style={{ fontSize: '0.85rem' }}>{resumoDosAchados(d)}</span> : <span style={fraco}>nenhum</span>) },
    { key: 'itens', header: 'Itens', align: 'right', sortValue: (d) => d.dfd.itens, sortFirstDir: 'desc', render: (d) => <>{d.dfd.itens}{d.dfd.itensGenericos > 0 && <div style={fraco}>{d.dfd.itensGenericos} no PDM ou na classe</div>}</> },
    { key: 'valor', header: 'Valor', align: 'right', hideBelow: 'md', sortValue: (d) => d.dfd.valorTotal ?? 0, sortFirstDir: 'desc', render: (d) => formatCurrency(d.dfd.valorTotal) }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="DFDs"
        subtitle={t.ano ? `Triagem dos DFDs do PCA ${t.ano}: o que devolver, o que conferir e o que está apto.` : 'Triagem dos DFDs do PCA.'}
        hint="Os achados vêm das regras de qualidade do manual (seção 9.2): item só na classe ou no PDM, DFD só com itens genéricos, ata vigente com saldo para o item, data concentrada e a mesma demanda em outra área. A devolução é feita no PGC; aqui se prepara o despacho e se registra que foi devolvido. O reenvio é reconhecido na carga seguinte do CSV."
        icon={<ListChecks size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={t.recarregar} isRefreshing={t.atualizando} lastUpdated={t.atualizadoEm} dataTestId="pca-dfds-atualizar" tooltipTitle="Recarregar a triagem" />}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 220px))', gap: '0.75rem' }}>
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, pca: null })} data-testid="pca-dfds-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        {t.anos.length > 1 && (
          <AppSelect label="PCA" value={String(t.ano ?? '')} onChange={(e) => mudar({ pca: e.target.value })} data-testid="pca-dfds-ano">
            {t.anos.map((a) => <option key={a} value={a}>PCA {a}</option>)}
          </AppSelect>
        )}
      </div>
      {t.falhaAtas && (
        <NoticeBar tone="warning" testId="pca-dfds-sem-atas">
          A leitura das atas vigentes não carregou: a regra "ata vigente com saldo" ficou de fora desta vez. Recarregue a triagem.
        </NoticeBar>
      )}
      {t.carregando ? (
        <SkeletonLoader variant="card" count={3} testId="pca-dfds-carregando" />
      ) : t.erro ? (
        <ErrorState title="Não foi possível carregar a triagem" message={mensagemDaLeitura(t.erro)} onRetry={() => void t.recarregar()} testId="pca-dfds-erro" />
      ) : (
        <>
          <CarteiraSegmentTabs<Segmento>
            testIdPrefix="pca-dfds"
            ariaLabel="Situação dos DFDs"
            active={segmento}
            onSelect={setSegmento}
            segments={[
              { id: 'DEVOLVER', label: 'Devolver', count: conta('DEVOLVER'), dot: conta('DEVOLVER') ? 'var(--color-warning-solid)' : undefined },
              { id: 'DEVOLVIDO', label: 'Devolvidos', count: conta('DEVOLVIDO') },
              { id: 'ATENCAO', label: 'Atenção', count: conta('ATENCAO') },
              { id: 'APTO', label: 'Aptos', count: conta('APTO') },
              { id: 'TODOS', label: 'Todos', count: conta('TODOS') }
            ]}
          />
          <CarteiraFilterBar
            busca={busca}
            searchPlaceholder="Buscar por DFD ou área..."
            onChangeBusca={setBusca}
            hasActiveFilters={Boolean(busca)}
            onResetFilters={() => setBusca('')}
            counter={carteiraCounter(filtrados.length, daAba.length, Boolean(busca), 'DFD', 'DFDs')}
            testIdPrefix="pca-dfds"
          />
          <AdminListShell
            testId="pca-dfds-lista"
            isLoading={false}
            isError={false}
            isEmpty={filtrados.length === 0}
            emptyTitle={t.triagem.length === 0 ? `Nenhum PCA carregado da UASG ${uasg}.` : busca ? 'Nenhum DFD atende à busca.' : 'Nenhum DFD nesta situação.'}
            emptyDescription={t.triagem.length === 0 ? 'Importe o CSV do PCA exportado do PGC em PCA › Cargas.' : busca ? 'Ajuste a busca.' : `Os ${plural(t.triagem.length, 'DFD', 'DFDs')} do PCA estão nas outras abas.`}
          >
            <DataTable<DfdNaTriagem> testId="pca-dfds-tabela" className="data-table-container--flush" data={pageItems}
              keyExtractor={(d) => d.dfd.numeroDfd} columns={colunas} rowOpen={(d) => () => navigate(rotaDoDfd(uasg, d.dfd.numeroDfd, t.ano))} />
            <CarteiraPagination page={currentPage} pageSize={POR_PAGINA} total={filtrados.length} onChange={setPage} testIdPrefix="pca-dfds" />
          </AdminListShell>
        </>
      )}
    </PageContainer>
  );
};
