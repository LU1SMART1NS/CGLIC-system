import React, { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building, CalendarRange, FileWarning, LayoutDashboard, Upload } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { SectionHeader } from '../../design-system/components/SectionHeader';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ErrorState } from '../../design-system/components/ErrorState';
import { SkeletonLoader } from '../../design-system/components/SkeletonLoader';
import { AppSelect } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraPagination } from '../carteira/CarteiraPagination';
import { useCarteiraPagination } from '../carteira/useCarteiraPagination';
import { PainelCartao, PainelCartoes } from '../instrumentos/PainelCartao';
import { PainelComFaixa, PainelFaixa, type PainelFaixaChip } from '../instrumentos/PainelFaixa';
import { scrollToDock } from '../instrument360/instrument360Dock';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { podeImportarPca, usePcaAreas, usePcaDfdsDaUasg, usePcaUltimaCarga } from '../../hooks/usePca';
import { useAuth } from '../../context/AuthContext';
import type { DfdDoPca } from '../../services/pcaService';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { etapaDoCiclo } from '../../utils/pcaCiclo';
import { hojeEmBrasilia } from '../../utils/fiscalizacao';
import { formatCurrency } from '../../utils/format';
import { rotaDoDfd } from './pcaTriagem';

const POR_PAGINA = 25;
/** Carga mais velha que isto pede nova exportação do PGC (o PGC muda sem avisar). */
const DIAS_CARGA_VELHA = 30;

type Segmento = 'SO_GENERICOS' | 'COM_GENERICOS' | 'SEM_CONTRATACAO' | 'TODOS';

const fraco: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-muted)' };
const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const doSegmento = (d: DfdDoPca, s: Segmento) =>
  s === 'SO_GENERICOS' ? d.itens > 0 && d.itensGenericos === d.itens
    : s === 'COM_GENERICOS' ? d.itensGenericos > 0 && d.itensGenericos < d.itens
      : s === 'SEM_CONTRATACAO' ? d.itensSemContratacao > 0
        : true;

/**
 * Planejamento › Início (migration 333): o Painel do gestor de PCA, no padrão dos outros Inícios (faixa, cartões, pendências).
 * Mostra a etapa do ciclo (manual, seção 5), a idade da última carga do CSV, a qualidade dos DFDs do PCA mais recente
 * carregado da UASG (itens só no PDM ou na classe) e as áreas do PGC ainda sem unidade interna. As pendências são os
 * DFDs desse PCA, por trilho; a linha abre o DFD 360. O coordenador e a consulta veem o mesmo Painel.
 */
export const PcaInicioPage: React.FC = () => {
  const navigate = useNavigateWithOrigin();
  const [params, setParams] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const areasQ = usePcaAreas();
  const dockRef = useRef<HTMLDivElement>(null);
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>(null);
  const [busca, setBusca] = useState('');

  const hoje = hojeEmBrasilia();
  const ciclo = etapaDoCiclo(hoje);

  // O PCA mais recente carregado desta UASG é o do Painel (o 2028 durante a elaboração, quando houver carga dele).
  const todos = useMemo(() => dfdsQ.data ?? [], [dfdsQ.data]);
  const anos = useMemo(() => [...new Set(todos.map((d) => d.anoPca))].sort((a, b) => b - a), [todos]);
  const anoEscolhido = Number(params.get('ano')) || anos[0] || null;
  const dfds = useMemo(() => todos.filter((d) => d.anoPca === anoEscolhido), [todos, anoEscolhido]);
  // Só a carga desta UASG e ano: a lista geral das últimas cargas pode não trazê-la.
  const cargasQ = usePcaUltimaCarga(uasg, anoEscolhido);
  // A consulta só lê: não recebe "importe" nem "exporte de novo", que são tarefas da gestora.
  const { role } = useAuth();
  const podeImportar = podeImportarPca(role);

  const ultimaCarga = cargasQ.data ?? null;
  const idadeDaCarga = ultimaCarga ? Math.max(0, Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(ultimaCarga.importadoEm)) / 86_400_000)) : null;
  const cargaVelha = idadeDaCarga !== null && idadeDaCarga > DIAS_CARGA_VELHA;

  const itens = dfds.reduce((s, d) => s + d.itens, 0);
  const genericos = dfds.reduce((s, d) => s + d.itensGenericos, 0);
  const pctGenericos = itens ? Math.round((genericos / itens) * 100) : 0;
  const conta = (s: Segmento) => dfds.filter((d) => doSegmento(d, s)).length;
  const soGenericos = conta('SO_GENERICOS');
  const semContratacao = conta('SEM_CONTRATACAO');
  const areasSemUnidade = (areasQ.data ?? []).filter((a) => !a.sigla).length;

  const segmento: Segmento = segmentoEscolhido ?? (soGenericos ? 'SO_GENERICOS' : 'TODOS');
  const daAba = useMemo(() => dfds.filter((d) => doSegmento(d, segmento)), [dfds, segmento]);
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return daAba.filter((d) => !q || `${d.numeroDfd} ${d.area} ${d.siglaArea ?? ''}`.toLowerCase().includes(q));
  }, [daAba, busca]);
  const { currentPage, setPage, pageItems } = useCarteiraPagination(filtrados, (d: DfdDoPca) => `${d.numeroDfd}|${d.anoPca}`, POR_PAGINA);

  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };
  const irPara = (s: Segmento) => { setSegmento(s); scrollToDock(dockRef.current); };
  // A linha abre o DFD 360 (triagem, entrega 2).
  const abrirDfd = (d: DfdDoPca) => navigate(rotaDoDfd(uasg, d.numeroDfd, d.anoPca));

  const chips: PainelFaixaChip[] = [
    { id: 'etapa', rotulo: 'Próximo marco', valor: dataBR(ciclo.proximoMarco.data), onClick: () => scrollToDock(dockRef.current) },
    { id: 'so-genericos', rotulo: 'DFDs só genéricos', valor: String(soGenericos), ativo: segmento === 'SO_GENERICOS', onClick: () => irPara('SO_GENERICOS') },
    { id: 'sem-contratacao', rotulo: 'Sem contratação', valor: String(semContratacao), ativo: segmento === 'SEM_CONTRATACAO', onClick: () => irPara('SEM_CONTRATACAO') },
    { id: 'areas', rotulo: 'Áreas sem unidade', valor: areasQ.isLoading ? '…' : areasQ.isError ? 'Não carregou' : String(areasSemUnidade), onClick: () => navigate('/pca/areas') }
  ];

  const colunas: Column<DfdDoPca>[] = [
    { key: 'dfd', header: 'DFD', priority: 'primary', sortValue: (d) => d.dfdAno * 1e6 + d.dfdNumero, sortFirstDir: 'desc', render: (d) => <b>{d.numeroDfd}</b> },
    { key: 'area', header: 'Área requisitante', minWidth: '200px', sortValue: (d) => d.siglaArea ?? d.area, render: (d) => (d.siglaArea ? <><b>{d.siglaArea}</b><div style={fraco}>{d.area}</div></> : d.area) },
    { key: 'itens', header: 'Itens', align: 'right', sortValue: (d) => d.itens, sortFirstDir: 'desc', render: (d) => <>{d.itens}{d.itensGenericos > 0 && <div style={fraco}>{d.itensGenericos} no PDM ou na classe</div>}</> },
    { key: 'contratacoes', header: 'Contratações', align: 'right', sortValue: (d) => d.contratacoes, sortFirstDir: 'desc', render: (d) => <>{d.contratacoes}{d.itensSemContratacao > 0 && <div style={fraco}>{plural(d.itensSemContratacao, 'item sem contratação', 'itens sem contratação')}</div>}</> },
    { key: 'valor', header: 'Valor', align: 'right', hideBelow: 'md', sortValue: (d) => d.valorTotal ?? 0, sortFirstDir: 'desc', render: (d) => formatCurrency(d.valorTotal) }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        title="Início"
        subtitle="A etapa do ciclo do PCA e os DFDs que pedem atenção."
        hint="Os DFDs vêm do CSV do PCA exportado do PGC (Ajustes › Cargas); o PGC continua sendo o sistema oficial e nada é gravado nele. Item no PDM ou na classe é o sinal de DFD a devolver: o item real costuma estar só na justificativa (Portaria MJSP 405/2020, art. 14)."
        icon={<LayoutDashboard size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={() => Promise.all([dfdsQ.refetch(), cargasQ.refetch(), areasQ.refetch()])} isRefreshing={dfdsQ.isFetching || cargasQ.isFetching} lastUpdated={dfdsQ.dataUpdatedAt || null} dataTestId="pca-inicio-atualizar" tooltipTitle="Recarregar o PCA" />}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 220px))', gap: '0.75rem' }} data-testid="pca-inicio-filtros">
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, ano: null })} data-testid="pca-inicio-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        {anos.length > 1 && (
          <AppSelect label="PCA" value={String(anoEscolhido ?? '')} onChange={(e) => mudar({ ano: e.target.value })} data-testid="pca-inicio-ano">
            {anos.map((a) => <option key={a} value={a}>PCA {a}</option>)}
          </AppSelect>
        )}
      </div>
      {dfdsQ.isLoading ? (
        <SkeletonLoader variant="card" count={3} testId="pca-inicio-carregando" />
      ) : dfdsQ.isError ? (
        <ErrorState title="Não foi possível carregar o PCA" message={dfdsQ.error?.message || 'Falha ao consultar os DFDs carregados.'} onRetry={() => dfdsQ.refetch()} testId="pca-inicio-erro" />
      ) : (
        <PainelComFaixa
          dockRef={dockRef}
          faixa={<PainelFaixa titulo={anoEscolhido ? `Início · PCA ${anoEscolhido}` : 'Início'} chips={chips} testId="pca-inicio-faixa" />}
          topo={
            <>
              <PainelCartoes testId="pca-inicio-cartoes">
                <PainelCartao
                  rotulo="Etapa do ciclo"
                  icone={<CalendarRange size={16} />}
                  tom={ciclo.diasAteOMarco <= 7 ? 'amber' : 'primary'}
                  valor={<span style={{ fontSize: '1.05rem' }}>{ciclo.rotulo}</span>}
                  linhas={[
                    { rotulo: ciclo.proximoMarco.rotulo, valor: dataBR(ciclo.proximoMarco.data), tom: ciclo.diasAteOMarco <= 7 ? 'warning' : undefined },
                    { rotulo: 'Faltam', valor: plural(ciclo.diasAteOMarco, 'dia', 'dias') },
                    { rotulo: 'Quem age', valor: ciclo.responsavel }
                  ]}
                  onClick={() => scrollToDock(dockRef.current)}
                  testId="pca-cartao-ciclo"
                />
                <PainelCartao
                  rotulo="Última carga"
                  icone={<Upload size={16} />}
                  tom={cargasQ.isError || !ultimaCarga ? 'amber' : cargaVelha ? 'amber' : 'success'}
                  valor={cargasQ.isLoading ? '…' : cargasQ.isError ? 'Não carregou' : idadeDaCarga === null ? 'Nenhuma' : idadeDaCarga === 0 ? 'Hoje' : `há ${plural(idadeDaCarga, 'dia', 'dias')}`}
                  linhas={ultimaCarga
                    ? [
                        { rotulo: 'PCA', valor: `${ultimaCarga.anoPca} · UASG ${ultimaCarga.uasg}` },
                        { rotulo: 'Conteúdo', valor: `${plural(ultimaCarga.itens, 'item', 'itens')} · ${plural(ultimaCarga.dfds, 'DFD', 'DFDs')}` },
                        ...(cargaVelha && podeImportar ? [{ rotulo: 'Exporte de novo do PGC', valor: '', tom: 'warning' as const }] : [])
                      ]
                    : cargasQ.isError
                      ? [{ rotulo: 'Recarregue a página', valor: '' }]
                      : podeImportar ? [{ rotulo: 'Importe o CSV do PCA exportado do PGC', valor: '' }] : []}
                  onClick={() => navigate('/pca/cargas')}
                  testId="pca-cartao-carga"
                />
                <PainelCartao
                  rotulo="Itens genéricos"
                  icone={<FileWarning size={16} />}
                  tom={genericos ? 'amber' : 'success'}
                  valor={itens ? `${pctGenericos}%` : '—'}
                  unidade={itens ? 'dos itens' : undefined}
                  linhas={[
                    { rotulo: 'No PDM ou na classe', valor: `${genericos} de ${itens}` },
                    { rotulo: 'DFDs só com genéricos', valor: String(soGenericos), tom: soGenericos ? 'warning' : undefined }
                  ]}
                  onClick={() => irPara(soGenericos ? 'SO_GENERICOS' : 'COM_GENERICOS')}
                  testId="pca-cartao-genericos"
                />
                <PainelCartao
                  rotulo="Áreas sem unidade"
                  icone={<Building size={16} />}
                  tom={areasSemUnidade ? 'amber' : 'success'}
                  valor={areasQ.isLoading ? '…' : areasQ.isError ? <span style={{ fontSize: '1rem' }}>não carregou</span> : areasSemUnidade ? String(areasSemUnidade) : 'Todas ligadas'}
                  unidade={areasSemUnidade ? (areasSemUnidade === 1 ? 'área' : 'áreas') : undefined}
                  linhas={[{ rotulo: 'Área do PGC → unidade interna', valor: '' }]}
                  onClick={() => navigate('/pca/areas')}
                  testId="pca-cartao-areas"
                />
              </PainelCartoes>
              <SectionHeader
                className="section-header--flush"
                title={anoEscolhido ? `DFDs do PCA ${anoEscolhido}` : 'DFDs'}
                subtitle="DFDs com itens só no PDM ou na classe e itens que não entraram em contratação. A linha abre o DFD 360."
              />
            </>
          }
          trilho={
            <CarteiraSegmentTabs<Segmento>
              testIdPrefix="pca-inicio"
              ariaLabel="DFDs do PCA"
              active={segmento}
              onSelect={irPara}
              segments={[
                { id: 'SO_GENERICOS', label: 'Só genéricos', count: soGenericos, dot: soGenericos ? 'var(--color-warning-solid)' : undefined },
                { id: 'COM_GENERICOS', label: 'Com genéricos', count: conta('COM_GENERICOS') },
                { id: 'SEM_CONTRATACAO', label: 'Sem contratação', count: semContratacao },
                { id: 'TODOS', label: 'Todos', count: dfds.length }
              ]}
            />
          }
        >
          <CarteiraFilterBar
            busca={busca}
            searchPlaceholder="Buscar por DFD ou área..."
            onChangeBusca={setBusca}
            hasActiveFilters={Boolean(busca)}
            onResetFilters={() => setBusca('')}
            counter={carteiraCounter(filtrados.length, daAba.length, Boolean(busca), 'DFD', 'DFDs')}
            testIdPrefix="pca-inicio"
          />
          <AdminListShell
            testId="pca-inicio-lista"
            isLoading={false}
            isError={false}
            isEmpty={filtrados.length === 0}
            emptyTitle={dfds.length === 0 ? `Nenhum PCA carregado da UASG ${uasg}.` : busca ? 'Nenhum DFD atende à busca.' : 'Nenhum DFD aqui.'}
            emptyDescription={dfds.length === 0 ? (podeImportar ? 'Importe o CSV do PCA exportado do PGC em Ajustes › Cargas.' : 'A gestora de PCA importa o CSV do PGC.') : busca ? 'Ajuste a busca.' : 'Escolha outra aba para ver os demais DFDs.'}
          >
            <DataTable<DfdDoPca> testId="pca-inicio-tabela" className="data-table-container--flush" data={pageItems}
              keyExtractor={(d) => `${d.numeroDfd}|${d.anoPca}`} columns={colunas} rowOpen={(d) => () => abrirDfd(d)} />
            <CarteiraPagination page={currentPage} pageSize={POR_PAGINA} total={filtrados.length} onChange={setPage} testIdPrefix="pca-inicio" />
          </AdminListShell>
        </PainelComFaixa>
      )}
    </PageContainer>
  );
};
