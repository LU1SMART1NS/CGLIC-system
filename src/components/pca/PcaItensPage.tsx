import { useAuth } from '../../context/AuthContext';
import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Layers } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ErrorState } from '../../design-system/components/ErrorState';
import { SkeletonLoader } from '../../design-system/components/SkeletonLoader';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton, AppSelect, NoticeBar } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraPagination } from '../carteira/CarteiraPagination';
import { useCarteiraPagination } from '../carteira/useCarteiraPagination';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { usePcaConsolidacao } from '../../hooks/usePcaConsolidacao';
import { usePcaPrecosDeReferencia, podeImportarPca } from '../../hooks/usePca';
import { chavePrecoDoItem, referenciaDoItem } from '../../utils/pcaDetector';
import { ReferenciaDePreco } from './pcaTriagemUi';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { formatCurrency } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import type { GrupoDeItens } from '../../utils/pcaConsolidacao';
import { fraco, plural, rotaDoDfd, orientacaoSemCarga } from './pcaTriagem';

const POR_PAGINA = 25;
type Segmento = 'AGREGAR' | 'COM_ATA' | 'TODOS';
const ROTULO_NIVEL: Record<GrupoDeItens['nivel'], string> = { ITEM: 'Item', PDM: 'PDM', CLASSE: 'Classe' };
/** Descrição do CATMAT pode ter centenas de letras: duas linhas, o resto no título. */
const duasLinhas: React.CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };
const quantidadeBR = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/**
 * Planejamento › Itens (entrega 3): os itens de todos os DFDs agrupados pelo mesmo item (CATMAT/CATSER), PDM ou classe. O grupo
 * em mais de uma contratação é a sugestão de agregação (manual, 9.3, I); a ata vigente com o mesmo código é a Q8.
 */
export const PcaItensPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const podeImportar = podeImportarPca(useAuth().role);
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const t = usePcaConsolidacao(uasg, Number(params.get('pca')) || null, { comItens: true });
  const precosQ = usePcaPrecosDeReferencia(t.ano);
  const precos = useMemo(
    () => new Map((precosQ.data ?? []).map((p) => [chavePrecoDoItem(p.classificacao, p.codigoItem), p])),
    [precosQ.data]
  );
  /** Valor unitário do grupo: o total dividido pela quantidade (média ponderada dos DFDs). */
  const unitarioDoGrupo = (g: GrupoDeItens) => (g.quantidade > 0 ? g.valorTotal / g.quantidade : null);
  const referenciaDoGrupo = (g: GrupoDeItens) => (g.nivel === 'ITEM' && g.codigo ? referenciaDoItem({ classificacao: g.classificacao, codigoItem: g.codigo }, precos) : null);
  const navigate = useNavigateWithOrigin();
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>(null);
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  const doSegmento = (s: Segmento) => (g: GrupoDeItens) => (s === 'AGREGAR' ? g.contratacoes.length > 1 : s === 'COM_ATA' ? g.atas.length > 0 : true);
  const conta = (s: Segmento) => t.grupos.filter(doSegmento(s)).length;
  const segmento: Segmento = segmentoEscolhido ?? (conta('AGREGAR') ? 'AGREGAR' : 'TODOS');
  const daAba = useMemo(
    () => t.grupos.filter(doSegmento(segmento)).sort((a, b) => b.contratacoes.length - a.contratacoes.length || b.valorTotal - a.valorTotal),
    [t.grupos, segmento] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return daAba.filter((g) => !q || `${g.codigo ?? ''} ${g.descricao} ${g.areas.join(' ')} ${g.dfds.join(' ')} ${g.contratacoes.join(' ')}`.toLowerCase().includes(q));
  }, [daAba, busca]);
  const { currentPage, setPage, pageItems } = useCarteiraPagination(filtrados, (g: GrupoDeItens) => g.chave, POR_PAGINA);
  const grupoAberto = aberto ? t.grupos.find((g) => g.chave === aberto) ?? null : null;

  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  const colunas: Column<GrupoDeItens>[] = [
    { key: 'item', header: 'Item', priority: 'primary', minWidth: '260px', sortValue: (g) => g.descricao, render: (g) => (
      <><b title={g.descricao} style={duasLinhas}>{g.descricao}</b><div style={fraco}>{ROTULO_NIVEL[g.nivel]} {g.codigo ?? '—'} · {g.classificacao === 'MATERIAL' ? 'material' : 'serviço'}</div></>
    ) },
    { key: 'contratacoes', header: 'Contratações', sortValue: (g) => g.contratacoes.length, sortFirstDir: 'desc', render: (g) => (
      <>{g.contratacoes.join(', ') || '—'}{g.contratacoes.length > 1 && <div style={fraco}>pode agregar</div>}</>
    ) },
    { key: 'areas', header: 'Áreas', minWidth: '140px', hideBelow: 'md', sortValue: (g) => g.areas.length, render: (g) => <>{g.areas.join(', ')}<div style={fraco}>{plural(g.dfds.length, 'DFD', 'DFDs')}</div></> },
    { key: 'quantidade', header: 'Quantidade', align: 'right', hideBelow: 'md', sortValue: (g) => g.quantidade, render: (g) => <>{quantidadeBR(g.quantidade)}<div style={fraco}>{g.unidades.join(', ')}</div></> },
    { key: 'valor', header: 'Valor', align: 'right', sortValue: (g) => g.valorTotal, sortFirstDir: 'desc', render: (g) => {
      const unit = unitarioDoGrupo(g);
      return (
        <>
          {formatCurrency(g.valorTotal)}
          {unit !== null && g.nivel === 'ITEM' && g.unidades.length <= 1 && <div style={fraco}>{formatCurrency(unit)} por unidade</div>}
          <ReferenciaDePreco valorUnitario={g.unidades.length <= 1 ? unit : null} referencia={referenciaDoGrupo(g)} testId={`pca-itens-referencia-${g.chave}`} />
        </>
      );
    } },
    { key: 'atas', header: 'Ata vigente', hideBelow: 'md', sortValue: (g) => g.atas.length, render: (g) => (g.atas.length ? <>{g.atas.slice(0, 2).join(', ')}{g.atas.length > 2 && <div style={fraco}>e mais {g.atas.length - 2}</div>}</> : <span style={fraco}>—</span>) }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Itens"
        subtitle={t.ano ? `Itens do PCA ${t.ano} agrupados entre as áreas.` : 'Itens do PCA agrupados entre as áreas.'}
        hint="Agrupa os itens de todos os DFDs pelo mesmo código CATMAT/CATSER; o item que só tem o PDM ou a classe fica no grupo do PDM ou da classe. O mesmo item em mais de uma contratação pode ser agregado numa só (manual do PCA, 9.3). A ata vigente com o mesmo código pode atender sem nova licitação."
        icon={<Layers size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={t.recarregar} isRefreshing={t.atualizando} lastUpdated={t.atualizadoEm} dataTestId="pca-itens-atualizar" tooltipTitle="Recarregar os itens" />}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 220px))', gap: '0.75rem' }}>
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, pca: null })} data-testid="pca-itens-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        {t.anos.length > 1 && (
          <AppSelect label="PCA" value={String(t.ano ?? '')} onChange={(e) => mudar({ pca: e.target.value })} data-testid="pca-itens-ano">
            {t.anos.map((a) => <option key={a} value={a}>PCA {a}</option>)}
          </AppSelect>
        )}
      </div>
      {t.falhaAtas && <NoticeBar tone="warning">Não foi possível ler as atas vigentes agora: a coluna Ata vigente está incompleta.</NoticeBar>}
      {t.carregando ? (
        <SkeletonLoader variant="card" count={3} testId="pca-itens-carregando" />
      ) : t.erro ? (
        <ErrorState title="Não foi possível carregar os itens" message={mensagemDaLeitura(t.erro)} onRetry={() => void t.recarregar()} testId="pca-itens-erro" />
      ) : (
        <>
          {precosQ.isError && (
            <NoticeBar tone="warning" testId="pca-itens-sem-precos">
              A leitura dos preços de referência não carregou: a coluna Valor saiu sem a referência desta vez. Recarregue a tela.
            </NoticeBar>
          )}
          <CarteiraSegmentTabs<Segmento>
            testIdPrefix="pca-itens"
            ariaLabel="Itens"
            active={segmento}
            onSelect={setSegmento}
            segments={[
              { id: 'AGREGAR', label: 'Em mais de uma contratação', count: conta('AGREGAR') },
              { id: 'COM_ATA', label: 'Com ata vigente', count: conta('COM_ATA') },
              { id: 'TODOS', label: 'Todos', count: conta('TODOS') }
            ]}
          />
          <CarteiraFilterBar
            busca={busca}
            searchPlaceholder="Buscar por código, descrição, área, DFD ou contratação..."
            onChangeBusca={setBusca}
            hasActiveFilters={Boolean(busca)}
            onResetFilters={() => setBusca('')}
            counter={carteiraCounter(filtrados.length, daAba.length, Boolean(busca), 'item', 'itens')}
            testIdPrefix="pca-itens"
          />
          <AdminListShell
            testId="pca-itens-lista"
            isLoading={false}
            isError={false}
            isEmpty={filtrados.length === 0}
            emptyTitle={t.grupos.length === 0 ? `Nenhum PCA carregado da UASG ${uasg}.` : busca ? 'Nenhum item atende à busca.' : 'Nenhum item nesta aba.'}
            emptyDescription={t.grupos.length === 0 ? orientacaoSemCarga(podeImportar) : busca ? 'Ajuste a busca.' : 'Escolha outra aba.'}
          >
            <DataTable<GrupoDeItens> testId="pca-itens-tabela" className="data-table-container--flush" data={pageItems}
              keyExtractor={(g) => g.chave} columns={colunas} rowOpen={(g) => () => setAberto(g.chave)} />
            <CarteiraPagination page={currentPage} pageSize={POR_PAGINA} total={filtrados.length} onChange={setPage} testIdPrefix="pca-itens" />
          </AdminListShell>
        </>
      )}
      {grupoAberto && (
        <Modal isOpen onClose={() => setAberto(null)} size="lg" title={grupoAberto.descricao}
          subtitle={`${ROTULO_NIVEL[grupoAberto.nivel]} ${grupoAberto.codigo ?? '—'} · ${plural(grupoAberto.itens.length, 'item', 'itens')} em ${plural(grupoAberto.dfds.length, 'DFD', 'DFDs')}`}
          testId="pca-itens-grupo" footer={<ActionButton action="fechar" size="sm" onClick={() => setAberto(null)} />}>
          <DataTable
            testId="pca-itens-grupo-tabela"
            data={grupoAberto.itens}
            keyExtractor={(i) => `${i.numeroDfd}-${i.classificacao}-${i.numeroItem}`}
            columns={[
              { key: 'dfd', header: 'DFD', priority: 'primary', render: (i) => (
                <AppButton size="xs" variant="link" onClick={() => { setAberto(null); navigate(rotaDoDfd(uasg, i.numeroDfd, t.ano)); }}>{i.numeroDfd}</AppButton>
              ) },
              { key: 'area', header: 'Área', render: (i) => <>{i.siglaArea ?? i.area}<div style={fraco}>{i.prioridade ?? '—'}</div></> },
              { key: 'contratacao', header: 'Contratação', render: (i) => i.numeroContratacao ?? '—' },
              { key: 'descricao', header: 'Descrição', render: (i) => <>{i.descricao ?? '—'}<div style={fraco}>{i.codigoItem ?? i.codigoPdm ?? i.codigoClasse ?? ''}</div></> },
              { key: 'qtd', header: 'Quantidade', align: 'right', render: (i) => `${quantidadeBR(i.quantidade ?? 0)} ${i.unidade ?? ''}` },
              { key: 'valor', header: 'Valor', align: 'right', render: (i) => formatCurrency(i.valorTotal ?? 0) }
            ]}
          />
        </Modal>
      )}
    </PageContainer>
  );
};
