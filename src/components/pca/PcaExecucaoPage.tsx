import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ErrorState } from '../../design-system/components/ErrorState';
import { SkeletonLoader } from '../../design-system/components/SkeletonLoader';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppSelect, InfoHint, NoticeBar, StatusBadge, Tabs } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraPagination } from '../carteira/CarteiraPagination';
import { useCarteiraPagination } from '../carteira/useCarteiraPagination';
import { useAuth } from '../../context/AuthContext';
import { podeImportarPca, usePcaUltimaCarga, usePcaComprasDaUasg, usePcaExecucaoGravada, usePcaItensDoPca, usePedirLeituraPcaCompras } from '../../hooks/usePca';
import { useToast } from '../../design-system/components/Toast';
import { usePcaConsolidacao } from '../../hooks/usePcaConsolidacao';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { formatCurrency, formatDataHoraBR } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { hojeEmBrasilia } from '../../utils/fiscalizacao';
import { dataBR } from '../../utils/pcaDetector';
import {
  DIAS_DE_RISCO,
  ROTULO_SITUACAO_EXECUCAO,
  montarExecucao,
  resumirExecucao,
  rotuloDaCompra,
  situacaoDaCompra,
  type CompraDaUasg,
  type ContratacaoNaExecucao,
  type SituacaoDaCompra,
  type SituacaoNaExecucao
} from '../../utils/pcaExecucao';
import { LigarCompraPcaModal } from './LigarCompraPcaModal';
import { ExecucaoContratacaoModal } from './ExecucaoContratacaoModal';
import { RelatorioRiscosPcaModal } from './RelatorioRiscosPcaModal';
import { COR_SITUACAO_EXECUCAO, fraco, plural, orientacaoSemCarga } from './pcaTriagem';

const POR_PAGINA = 25;
type Segmento = SituacaoNaExecucao | 'TODAS';
type FiltroDeCompras = SituacaoDaCompra | 'TODAS';
const ROTULO_DA_COMPRA: Record<SituacaoDaCompra, string> = { SEM_LIGACAO: 'Sem ligação', LIGADA: 'Ligada ao PCA', FORA_DO_PCA: 'Fora do PCA' };
const COR_DA_COMPRA: Record<SituacaoDaCompra, 'warning' | 'info' | 'neutral'> = { SEM_LIGACAO: 'warning', LIGADA: 'info', FORA_DO_PCA: 'neutral' };
const ORDEM_DOS_SEGMENTOS: SituacaoNaExecucao[] = ['VENCIDA', 'EM_RISCO', 'EM_DIA', 'CONCLUIDA', 'NAO_REALIZADA'];
const ROTULO_DO_SEGMENTO: Record<SituacaoNaExecucao, string> = {
  VENCIDA: 'Vencidas',
  EM_RISCO: 'Em risco',
  EM_DIA: 'Em dia',
  CONCLUIDA: 'Concluídas',
  NAO_REALIZADA: 'Não realizadas'
};

/**
 * Planejamento › Execução (entrega 5, migration 343; Decreto 10.947/2022, art. 19). Cada contratação do PCA com a fase
 * que o CSV do PGC traz, a situação calculada pela data e pela fase (ajustável pela gestora, com motivo) e a ata ou o
 * contrato que a executou. "Relatório de riscos" sai em texto para o SEI e em Excel.
 * Aba Compras (entrega 6b, migration 347): as compras publicadas pela UASG no ano do PCA, lidas todo dia pelo servidor;
 * a gestora liga cada uma a uma contratação ou a marca como fora do PCA (Q11).
 */
export const PcaExecucaoPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const t = usePcaConsolidacao(uasg, Number(params.get('pca')) || null);
  const { role } = useAuth();
  const podeGravar = podeImportarPca(role);
  const gravado = usePcaExecucaoGravada(uasg);
  const itensQ = usePcaItensDoPca(uasg, t.ano);
  const temSeguinte = Boolean(t.ano && t.anos.includes(t.ano + 1));
  const seguinteQ = usePcaItensDoPca(uasg, temSeguinte ? (t.ano as number) + 1 : null);
  const cargasQ = usePcaUltimaCarga(uasg, t.ano);
  const [hoje] = useState(() => hojeEmBrasilia());
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>(null);
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [relatorio, setRelatorio] = useState(false);
  const comprasQ = usePcaComprasDaUasg(uasg, t.ano);
  const pedirCompras = usePedirLeituraPcaCompras();
  const toast = useToast();
  const [filtroCompras, setFiltroCompras] = useState<FiltroDeCompras>('SEM_LIGACAO');
  const [compraAberta, setCompraAberta] = useState<string | null>(null);

  const compras = useMemo(() => comprasQ.data ?? [], [comprasQ.data]);
  const comprasValidas = useMemo(() => compras.filter((k) => !k.excluida), [compras]);
  const semLigacao = comprasValidas.filter((k) => situacaoDaCompra(k) === 'SEM_LIGACAO').length;
  const execucao = useMemo(
    () => montarExecucao(t.linhas, gravado.ajustes.data ?? [], gravado.vinculos.data ?? [], seguinteQ.data ?? [], itensQ.data ?? [], hoje, compras),
    [t.linhas, gravado.ajustes.data, gravado.vinculos.data, seguinteQ.data, itensQ.data, hoje, compras]
  );
  const resumo = useMemo(() => resumirExecucao(execucao), [execucao]);
  const posicaoPgc = cargasQ.data?.importadoEm ?? null;
  // O PCA seguinte só entra no relatório quando foi lido: falha ou carregando diria "nenhum item de mesmo código".
  const seguinteLido = temSeguinte && seguinteQ.isSuccess;

  const conta = (s: Segmento) => (s === 'TODAS' ? execucao.length : resumo.contagem[s]);
  const segmento: Segmento = segmentoEscolhido ?? (ORDEM_DOS_SEGMENTOS.find((s) => (s === 'VENCIDA' || s === 'EM_RISCO') && resumo.contagem[s]) ?? 'TODAS');
  const daAba = useMemo(() => execucao.filter((e) => segmento === 'TODAS' || e.situacao === segmento), [execucao, segmento]);
  const comprasDaAba = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return comprasValidas
      .filter((k) => filtroCompras === 'TODAS' || situacaoDaCompra(k) === filtroCompras)
      .filter((k) => !q || `${rotuloDaCompra(k)} ${k.processo ?? ''} ${k.objeto ?? ''} ${k.ligacao?.numeroContratacao ?? ''}`.toLowerCase().includes(q));
  }, [comprasValidas, filtroCompras, busca]);
  const compraEmAberto = compraAberta ? compras.find((k) => k.idCompra === compraAberta) ?? null : null;
  const lerCompras = async () => {
    try {
      const pedido = await pedirCompras.mutateAsync();
      toast.success(pedido ? 'Leitura das compras pedida ao servidor. Recarregue em alguns minutos.' : 'O agendamento ainda não está ativo no servidor.');
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível pedir a leitura.');
    }
  };
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return q ? daAba.filter((e) => `${e.linha.contratacao.numero} ${e.linha.contratacao.titulo} ${e.linha.resumo.areas.join(' ')} ${e.linha.contratacao.situacaoExecucao ?? ''}`.toLowerCase().includes(q)) : daAba;
  }, [daAba, busca]);
  const { currentPage, setPage, pageItems } = useCarteiraPagination(filtradas, (e: ContratacaoNaExecucao) => e.linha.contratacao.numero, POR_PAGINA);
  const itemAberto = aberta ? execucao.find((e) => e.linha.contratacao.numero === aberta) ?? null : null;
  const falhaGravado = gravado.ajustes.isError || gravado.vinculos.isError;
  // As compras entram na situação (compra ligada conclui): sem esperar por elas, a situação mudaria depois de aberta.
  const carregando = t.carregando || gravado.ajustes.isLoading || gravado.vinculos.isLoading || itensQ.isLoading || comprasQ.isLoading;

  // Abas da tela (padrão da Previsão e dos Modelos): as contratações do PCA e as compras da UASG, cada uma com o seu trilho.
  const visao: 'contratacoes' | 'compras' = params.get('aba') === 'compras' ? 'compras' : 'contratacoes';
  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  const colunas: Column<ContratacaoNaExecucao>[] = [
    { key: 'numero', header: 'Contratação', priority: 'primary', minWidth: '240px', sortValue: (e) => Number(e.linha.contratacao.numero.split('/')[0]), render: (e) => <><b>{e.linha.contratacao.numero}</b><div style={fraco}>{e.linha.contratacao.titulo}</div></> },
    { key: 'areas', header: 'Áreas', minWidth: '120px', hideBelow: 'md', sortValue: (e) => e.linha.resumo.areas.join(', '), render: (e) => e.linha.resumo.areas.join(', ') || '—' },
    { key: 'valor', header: 'Valor', align: 'right', sortValue: (e) => e.linha.resumo.valorTotal, sortFirstDir: 'desc', render: (e) => formatCurrency(e.linha.resumo.valorTotal) },
    { key: 'conclusao', header: 'Conclusão no PGC', sortValue: (e) => e.linha.contratacao.conclusao ?? '9999', render: (e) => dataBR(e.linha.contratacao.conclusao) || <span style={fraco}>—</span> },
    { key: 'fase', header: 'Situação no PGC', sortValue: (e) => e.fase, render: (e) => e.linha.contratacao.situacaoExecucao ?? <span style={fraco}>não iniciada</span> },
    { key: 'vinculos', header: 'Ata ou contrato', hideBelow: 'md', render: (e) => (e.vinculos.length
      ? e.vinculos.map((v) => <div key={v.id}>{v.tipo === 'ATA' ? 'Ata' : 'Contrato'} {v.numeroInstrumento ?? '?'}</div>)
      : <span style={fraco}>—</span>) },
    { key: 'situacao', header: 'Situação', sortValue: (e) => ORDEM_DOS_SEGMENTOS.indexOf(e.situacao), render: (e) => (
      <>
        <StatusBadge label={ROTULO_SITUACAO_EXECUCAO[e.situacao]} variant={COR_SITUACAO_EXECUCAO[e.situacao]} size="sm" />
        <div style={fraco}>{e.ajuste ? `ajustada: ${e.ajuste.motivo}` : e.motivoCalculado}</div>
      </>
    ) }
  ];

  const colunasDasCompras: Column<CompraDaUasg>[] = [
    { key: 'compra', header: 'Compra', priority: 'primary', minWidth: '260px', sortValue: (k) => k.publicadaEm ?? '', render: (k) => <><b>{rotuloDaCompra(k)}</b><div style={fraco}>{(k.objeto ?? '').slice(0, 160)}</div></> },
    { key: 'processo', header: 'Processo', hideBelow: 'md', sortValue: (k) => k.processo ?? '', render: (k) => k.processo ?? <span style={fraco}>—</span> },
    { key: 'valor', header: 'Estimado', align: 'right', sortValue: (k) => k.valorEstimado ?? 0, sortFirstDir: 'desc', render: (k) => (k.valorEstimado != null ? formatCurrency(k.valorEstimado) : <span style={fraco}>—</span>) },
    { key: 'publicada', header: 'Publicada', sortValue: (k) => k.publicadaEm ?? '', render: (k) => <>{dataBR(k.publicadaEm) || '—'}<div style={fraco}>{k.existeResultado ? 'com resultado' : 'sem resultado'}</div></> },
    { key: 'ligacao', header: 'No PCA', sortValue: (k) => situacaoDaCompra(k), render: (k) => {
      const s = situacaoDaCompra(k);
      return (
        <>
          <StatusBadge label={ROTULO_DA_COMPRA[s]} variant={COR_DA_COMPRA[s]} size="sm" />
          {k.ligacao && <div style={fraco}>{k.ligacao.foraDoPca ? (k.ligacao.justificativa ?? '').slice(0, 80) : `Contratação ${k.ligacao.numeroContratacao}`}</div>}
        </>
      );
    } }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Execução"
        subtitle={t.ano ? `Execução do PCA ${t.ano}: o que está em risco de não ser concluído no ano.` : 'Execução do PCA.'}
        hint={`A fase de cada contratação vem do último CSV do PGC. Vencida: passou da conclusão prevista sem estar encerrada. Em risco: conclusão em até ${DIAS_DE_RISCO} dias e ainda na fase interna ou não iniciada. Concluída: encerrada no PGC ou ligada a uma ata ou contrato do sistema. Terminado o ano, o que não concluiu vira não realizada (art. 19, § 3º). A gestora pode ajustar a situação com motivo, que vai para o relatório.`}
        icon={<Activity size={26} color="var(--primary)" aria-hidden="true" />}
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {podeGravar && visao === 'compras' && <ActionButton action="sincronizar" size="sm" label="Ler as compras agora" onClick={() => void lerCompras()} disabled={pedirCompras.isPending} data-testid="pca-execucao-ler-compras" />}
            <ActionButton action="abrir" size="sm" label="Relatório de riscos" onClick={() => setRelatorio(true)} disabled={!t.ano || carregando || execucao.length === 0} data-testid="pca-execucao-relatorio" />
            <HeaderRefreshAction
              onRefresh={() => Promise.all([t.recarregar(), gravado.ajustes.refetch(), gravado.vinculos.refetch(), comprasQ.refetch()])}
              isRefreshing={t.atualizando || gravado.ajustes.isFetching || gravado.vinculos.isFetching || comprasQ.isFetching}
              lastUpdated={t.atualizadoEm}
              dataTestId="pca-execucao-atualizar"
              tooltipTitle="Recarregar a execução"
            />
          </div>
        }
      />
      <Tabs
        tabs={[{ id: 'contratacoes', label: 'Contratações' }, { id: 'compras', label: 'Compras', count: semLigacao || undefined }]}
        activeTabId={visao}
        onTabChange={(id) => mudar({ aba: id === 'compras' ? 'compras' : null })}
        ariaLabel="Visão da execução"
        testId="pca-execucao-visao"
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 220px))', gap: '0.75rem' }}>
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, pca: null })} data-testid="pca-execucao-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        {t.anos.length > 1 && (
          <AppSelect label="PCA" value={String(t.ano ?? '')} onChange={(e) => mudar({ pca: e.target.value })} data-testid="pca-execucao-ano">
            {t.anos.map((a) => <option key={a} value={a}>PCA {a}</option>)}
          </AppSelect>
        )}
      </div>
      {visao === 'contratacoes' && !carregando && !t.erro && execucao.length > 0 && posicaoPgc && (
        // As contagens já estão no trilho: aqui fica só a data da posição do PGC, que o trilho não diz.
        <div style={{ ...fraco, fontSize: '0.85rem' }} data-testid="pca-execucao-resumo">
          {plural(resumo.total, 'contratação', 'contratações')} ({formatCurrency(resumo.valorTotal)}), com as fases do CSV do PGC importado em {formatDataHoraBR(posicaoPgc)}.
        </div>
      )}
      {comprasQ.isError && <NoticeBar tone="warning" testId="pca-execucao-falha-compras">Não foi possível ler as compras da UASG: a ligação das compras não entra nas situações abaixo.</NoticeBar>}
      {falhaGravado && <NoticeBar tone="warning" testId="pca-execucao-falha">Não foi possível ler os ajustes e vínculos gravados: as situações abaixo são só as calculadas.</NoticeBar>}
      {(itensQ.isError || (temSeguinte && seguinteQ.isError) || cargasQ.isError) && (
        <NoticeBar tone="warning" testId="pca-execucao-falha-leituras">
          Não carregou: {[itensQ.isError && `os itens do PCA ${t.ano}`, temSeguinte && seguinteQ.isError && `os itens do PCA ${(t.ano ?? 0) + 1}`, cargasQ.isError && 'a data da última carga do CSV'].filter(Boolean).join(', ')}. As situações e o relatório saem sem isso; recarregue a tela.
        </NoticeBar>
      )}
      {carregando ? (
        <SkeletonLoader variant="card" count={3} testId="pca-execucao-carregando" />
      ) : t.erro ? (
        <ErrorState title="Não foi possível carregar a execução" message={mensagemDaLeitura(t.erro)} onRetry={() => void t.recarregar()} testId="pca-execucao-erro" />
      ) : (
        visao === 'compras' ? (
            <>
              <CarteiraSegmentTabs<FiltroDeCompras>
                testIdPrefix="pca-execucao-compras"
                ariaLabel="Situação das compras"
                active={filtroCompras}
                onSelect={setFiltroCompras}
                segments={[
                  { id: 'SEM_LIGACAO', label: 'Sem ligação', count: semLigacao, dot: semLigacao ? 'var(--color-warning-solid)' : undefined },
                  { id: 'LIGADA', label: 'Ligadas ao PCA', count: comprasValidas.filter((k) => situacaoDaCompra(k) === 'LIGADA').length },
                  { id: 'FORA_DO_PCA', label: 'Fora do PCA', count: comprasValidas.filter((k) => situacaoDaCompra(k) === 'FORA_DO_PCA').length },
                  { id: 'TODAS', label: 'Todas', count: comprasValidas.length }
                ]}
              />
              <CarteiraFilterBar
                busca={busca}
                searchPlaceholder="Buscar por número, processo, objeto ou contratação..."
                onChangeBusca={setBusca}
                hasActiveFilters={Boolean(busca)}
                onResetFilters={() => setBusca('')}
                counter={carteiraCounter(comprasDaAba.length, comprasValidas.length, Boolean(busca) || filtroCompras !== 'TODAS', 'compra', 'compras')}
                testIdPrefix="pca-execucao-compras"
              >
                <InfoHint label="Como ligar as compras" content={`Compras publicadas no PNCP pela UASG ${uasg} em ${t.ano}, lidas todo dia pelo servidor. A fonte não diz a qual contratação do PCA a compra pertence: ligue cada uma, ou marque como fora do PCA com justificativa. A compra com resultado conclui a contratação.`} testId="pca-execucao-compras-regra" />
              </CarteiraFilterBar>
              <AdminListShell
                testId="pca-execucao-compras-lista"
                isLoading={comprasQ.isLoading}
                isError={false}
                isEmpty={!comprasQ.isLoading && comprasDaAba.length === 0}
                emptyTitle={comprasValidas.length === 0 ? `Nenhuma compra da UASG ${uasg} publicada em ${t.ano} foi lida ainda.` : filtroCompras === 'SEM_LIGACAO' ? 'Todas as compras do ano estão ligadas ao PCA ou marcadas como fora dele.' : 'Nenhuma compra aqui.'}
                emptyDescription={comprasValidas.length === 0 ? 'O servidor lê as compras uma vez por dia.' : 'Escolha outra situação.'}
              >
                <DataTable<CompraDaUasg> testId="pca-execucao-compras-tabela" className="data-table-container--flush" data={comprasDaAba}
                  keyExtractor={(k) => k.idCompra} columns={colunasDasCompras} rowOpen={(k) => () => setCompraAberta(k.idCompra)} />
              </AdminListShell>
            </>
        ) : (
        <>
          <CarteiraSegmentTabs<Segmento>
            testIdPrefix="pca-execucao"
            ariaLabel="Situação na execução"
            active={segmento}
            onSelect={setSegmento}
            segments={[
              ...ORDEM_DOS_SEGMENTOS.map((s) => ({
                id: s as Segmento,
                label: ROTULO_DO_SEGMENTO[s],
                count: conta(s),
                dot: s === 'VENCIDA' && conta(s) ? 'var(--color-danger-solid)' : s === 'EM_RISCO' && conta(s) ? 'var(--color-warning-solid)' : undefined
              })),
              { id: 'TODAS', label: 'Todas', count: conta('TODAS') }
            ]}
          />
          <>
          <CarteiraFilterBar
            busca={busca}
            searchPlaceholder="Buscar por contratação, título, área ou situação no PGC..."
            onChangeBusca={setBusca}
            hasActiveFilters={Boolean(busca)}
            onResetFilters={() => setBusca('')}
            counter={carteiraCounter(filtradas.length, daAba.length, Boolean(busca), 'contratação', 'contratações')}
            testIdPrefix="pca-execucao"
          />
          <AdminListShell
            testId="pca-execucao-lista"
            isLoading={false}
            isError={false}
            isEmpty={filtradas.length === 0}
            emptyTitle={execucao.length === 0 ? `Nenhum PCA carregado da UASG ${uasg}.` : busca ? 'Nenhuma contratação atende à busca.' : 'Nenhuma contratação nesta situação.'}
            emptyDescription={execucao.length === 0 ? orientacaoSemCarga(podeGravar) : busca ? 'Ajuste a busca.' : 'Escolha outra aba.'}
          >
            <DataTable<ContratacaoNaExecucao> testId="pca-execucao-tabela" className="data-table-container--flush" data={pageItems}
              keyExtractor={(e) => e.linha.contratacao.numero} columns={colunas} rowOpen={(e) => () => setAberta(e.linha.contratacao.numero)} />
            <CarteiraPagination page={currentPage} pageSize={POR_PAGINA} total={filtradas.length} onChange={setPage} testIdPrefix="pca-execucao" />
          </AdminListShell>
          </>
        </>
        )
      )}
      {compraEmAberto && (
        <LigarCompraPcaModal compra={compraEmAberto} contratacoes={execucao} anoPca={t.ano} podeGravar={podeGravar} onClose={() => setCompraAberta(null)} />
      )}
      {itemAberto && <ExecucaoContratacaoModal item={itemAberto} podeGravar={podeGravar} onClose={() => setAberta(null)} />}
      {relatorio && t.ano && (
        <RelatorioRiscosPcaModal ano={t.ano} uasg={uasg} hoje={hoje} posicaoPgc={posicaoPgc ? posicaoPgc.slice(0, 10) : null}
          linhas={execucao} pcaSeguinteCarregado={seguinteLido} compras={comprasQ.isSuccess ? compras : undefined} onClose={() => setRelatorio(false)} />
      )}
    </PageContainer>
  );
};
