import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ErrorState } from '../../design-system/components/ErrorState';
import { SkeletonLoader } from '../../design-system/components/SkeletonLoader';
import { ActionButton } from '../../design-system/components/ActionButton';
import { useToast } from '../../design-system/components/Toast';
import { AppSelect, COR_DA_SITUACAO, NoticeBar, StatusBadge, Tabs, useConfirmDialog, type StatusBadgeVariant } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraPagination } from '../carteira/CarteiraPagination';
import { useCarteiraPagination } from '../carteira/useCarteiraPagination';
import { useAuth } from '../../context/AuthContext';
import { podeImportarPca, useGravarPlanejamentoPca, usePcaPublicado, usePedirLeituraPcaPublicado } from '../../hooks/usePca';
import { usePcaConsolidacao } from '../../hooks/usePcaConsolidacao';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { formatCurrency, formatDataHoraBR } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { copiar } from '../../utils/copiarQuadro';
import { dataBR } from '../../utils/pcaDetector';
import {
  ROTULO_COMPLEXIDADE,
  ROTULO_SITUACAO_PLANEJAMENTO,
  TEXTO_DO_AVISO,
  prazoSugerido,
  quadroDoCalendario,
  rotuloCategoria,
  type ContratacaoNaConsolidacao,
  type LinhaDoMes,
  type SituacaoDoPlanejamento
} from '../../utils/pcaConsolidacao';
import { PlanejamentoContratacaoModal } from './PlanejamentoContratacaoModal';
import { COR_NO_PUBLICADO, fraco, plural, orientacaoSemCarga } from './pcaTriagem';
import {
  ROTULO_NO_PUBLICADO,
  chaveDoItemPublicado,
  conferirComPublicado,
  historicoDaContratacao,
  type ItemPublicado,
  type SituacaoNoPublicado
} from '../../utils/pcaPublicado';

const POR_PAGINA = 25;
type Segmento = SituacaoDoPlanejamento | 'TODAS';

const COR_PLANEJAMENTO: Record<SituacaoDoPlanejamento, StatusBadgeVariant> = {
  A_DEFINIR: COR_DA_SITUACAO.NEUTRO,
  COM_AVISO: COR_DA_SITUACAO.ATENCAO,
  DEFINIDA: COR_DA_SITUACAO.CONCLUIDO
};
const NOME_DO_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloDoMes = (m: string) => (m === 'ANTES' ? 'Antes do ano' : m === 'DEPOIS' ? 'Depois do ano' : `${NOME_DO_MES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`);

/**
 * Planejamento › Contratações (entrega 3, migration 340): consolidação. Por contratação do PGC, a gestora de PCA define a
 * complexidade e o prazo para a área mandar o ETP e o TR (calendário de contratação), com sugestões e avisos. "Por mês"
 * põe lado a lado o que as áreas pediram (data do DFD), a conclusão no PGC e os prazos de ETP+TR (a antiga Q7).
 * A coluna "Publicado" confere cada contratação com o PCA publicado que o servidor lê todo dia (entrega 4, migration 341).
 */
export const PcaContratacoesPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const t = usePcaConsolidacao(uasg, Number(params.get('pca')) || null);
  const { role } = useAuth();
  const podeGravar = podeImportarPca(role);
  const gravar = useGravarPlanejamentoPca();
  const confirmar = useConfirmDialog();
  const toast = useToast();
  const [segmentoEscolhido, setSegmento] = useState<Segmento | null>(null);
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [filtroPublicado, setFiltroPublicado] = useState<SituacaoNoPublicado | ''>('');
  const pub = usePcaPublicado(uasg, t.ano);
  const pedirLeitura = usePedirLeituraPcaPublicado();
  // Momento da abertura da tela: decide se o item sumido da fonte já saiu do publicado (7 dias).
  const [agora] = useState(() => Date.now());
  const conferencia = useMemo(
    () => conferirComPublicado(t.linhas, pub.itens.data ?? [], pub.leituras.data ?? [], agora),
    [t.linhas, pub.itens.data, pub.leituras.data, agora]
  );
  const itensPublicados = useMemo(
    () => new Map<string, ItemPublicado>((pub.itens.data ?? []).map((i) => [chaveDoItemPublicado(i.orgao, i.numeroItemPncp), i])),
    [pub.itens.data]
  );
  const falhaPublicado = pub.itens.isError || pub.leituras.isError || pub.alteracoes.isError;
  const situacaoPublicada = (l: ContratacaoNaConsolidacao) => conferencia.porContratacao.get(l.contratacao.numero)?.situacao ?? 'SEM_LEITURA';

  const conta = (s: Segmento) => (s === 'TODAS' ? t.linhas.length : t.linhas.filter((l) => l.situacao === s).length);
  const segmento: Segmento = segmentoEscolhido ?? (conta('A_DEFINIR') ? 'A_DEFINIR' : 'TODAS');
  const daAba = useMemo(() => t.linhas.filter((l) => segmento === 'TODAS' || l.situacao === segmento), [t.linhas, segmento]);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return daAba.filter((l) =>
      (!filtroPublicado || situacaoPublicada(l) === filtroPublicado) &&
      (!q || `${l.contratacao.numero} ${l.contratacao.titulo} ${l.resumo.areas.join(' ')} ${l.resumo.dfds.join(' ')}`.toLowerCase().includes(q)));
  }, [daAba, busca, filtroPublicado, conferencia]); // eslint-disable-line react-hooks/exhaustive-deps
  const { currentPage, setPage, pageItems } = useCarteiraPagination(filtradas, (l: ContratacaoNaConsolidacao) => l.contratacao.numero, POR_PAGINA);
  const linhaAberta = aberta ? t.linhas.find((l) => l.contratacao.numero === aberta) ?? null : null;

  // Abas da tela (padrão da Previsão e dos Modelos): a lista com o trilho de situações e a visão por mês.
  const visao: 'lista' | 'mes' = params.get('aba') === 'mes' ? 'mes' : 'lista';
  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  const copiarCalendario = async () => {
    if (!t.ano) return;
    const q = quadroDoCalendario(t.ano, t.linhas);
    if (!q.quantidade) {
      toast.show('Nenhuma contratação com prazo de ETP+TR gravado ainda.', 'warning');
      return;
    }
    try {
      await copiar(q.html, q.texto);
      toast.success(`Calendário copiado: ${plural(q.quantidade, 'contratação', 'contratações')}.`);
    } catch {
      toast.error('Não foi possível copiar.');
    }
  };

  const lerPublicado = async () => {
    try {
      const pediu = await pedirLeitura.mutateAsync();
      if (!pediu) {
        toast.show('O agendamento do servidor ainda não está ativo: a leitura não foi pedida.', 'warning');
        return;
      }
      toast.success('Leitura pedida ao servidor. O resultado aparece em até 2 minutos.');
      // Leitura feita há menos de 1 hora não se repete; a tela recarrega sozinha depois.
      window.setTimeout(() => void Promise.all([pub.itens.refetch(), pub.leituras.refetch(), pub.alteracoes.refetch()]), 90_000);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Não foi possível pedir a leitura.');
    }
  };

  const aDefinir = t.linhas.filter((l) => l.situacao === 'A_DEFINIR');
  const aplicarSugestoes = async () => {
    const itens = aDefinir.map((l) => {
      const complexidade = l.planejamento?.complexidade ?? l.complexidadeSugerida.valor;
      const prazo = l.planejamento?.prazoEtpTr ?? prazoSugerido(l.contratacao.anoPca, complexidade, l.contratacao.inicio)?.valor ?? null;
      return { numero: l.contratacao.numero, complexidade, prazoEtpTr: prazo, observacao: l.planejamento?.observacao ?? null };
    });
    const ok = await confirmar({
      title: 'Aplicar as sugestões?',
      message: `${plural(itens.length, 'contratação a definir recebe', 'contratações a definir recebem')} a complexidade e o prazo de ETP+TR sugeridos. O que já foi gravado em cada uma não muda. Confira depois as que ficarem com aviso.`,
      confirmLabel: 'Aplicar'
    });
    if (!ok) return;
    try {
      const n = await gravar.mutateAsync({ uasg, itens });
      toast.success(`${plural(n, 'contratação gravada', 'contratações gravadas')}.`);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Não foi possível gravar.');
    }
  };

  const colunas: Column<ContratacaoNaConsolidacao>[] = [
    { key: 'numero', header: 'Contratação', priority: 'primary', minWidth: '240px', sortValue: (l) => Number(l.contratacao.numero.split('/')[0]), render: (l) => <><b>{l.contratacao.numero}</b><div style={fraco}>{l.contratacao.titulo}</div></> },
    { key: 'areas', header: 'Áreas', minWidth: '140px', sortValue: (l) => l.resumo.areas.join(', '), render: (l) => <>{l.resumo.areas.join(', ') || '—'}<div style={fraco}>{plural(l.resumo.dfds.length, 'DFD', 'DFDs')} · {rotuloCategoria(l.contratacao.categoria)}</div></> },
    { key: 'prioridade', header: 'Prioridade dos DFDs', hideBelow: 'md', render: (l) => (l.resumo.prioridades.length ? <>{l.resumo.prioridades.join(' · ')}{l.resumo.prioridades.length > 1 && <div style={fraco}>DFDs com prioridades diferentes</div>}</> : '—') },
    { key: 'valor', header: 'Valor', align: 'right', sortValue: (l) => l.resumo.valorTotal, sortFirstDir: 'desc', render: (l) => formatCurrency(l.resumo.valorTotal) },
    { key: 'complexidade', header: 'Complexidade', sortValue: (l) => l.planejamento?.complexidade ?? '', render: (l) => (l.planejamento?.complexidade
      ? <b>{ROTULO_COMPLEXIDADE[l.planejamento.complexidade]}</b>
      : <span style={fraco}>sugestão: {ROTULO_COMPLEXIDADE[l.complexidadeSugerida.valor]}</span>) },
    { key: 'prazo', header: 'Prazo ETP+TR', sortValue: (l) => l.planejamento?.prazoEtpTr ?? '9999', render: (l) => (l.planejamento?.prazoEtpTr
      ? <b>{dataBR(l.planejamento.prazoEtpTr)}</b>
      : <span style={fraco}>{l.prazoSugerido ? `sugestão: ${dataBR(l.prazoSugerido.valor)}` : '—'}</span>) },
    { key: 'pgc', header: 'No PGC', hideBelow: 'md', sortValue: (l) => l.contratacao.conclusao ?? '', render: (l) => <><span style={fraco}>início</span> {dataBR(l.contratacao.inicio)}<div><span style={fraco}>conclusão</span> {dataBR(l.contratacao.conclusao)}</div></> },
    { key: 'publicado', header: 'Publicado', sortValue: (l) => situacaoPublicada(l), render: (l) => {
      const c = conferencia.porContratacao.get(l.contratacao.numero);
      if (!c || c.situacao === 'SEM_LEITURA') return <span style={fraco}>—</span>;
      return (
        <>
          <StatusBadge label={ROTULO_NO_PUBLICADO[c.situacao]} variant={COR_NO_PUBLICADO[c.situacao]} size="sm" />
          {c.situacao === 'DIFERENTE' && <div style={fraco}>publicado: {plural(c.itensPublicados, 'item', 'itens')}, {formatCurrency(c.valorPublicado)}</div>}
        </>
      );
    } },
    { key: 'situacao', header: 'Situação', sortValue: (l) => l.situacao, render: (l) => (
      <>
        <StatusBadge label={ROTULO_SITUACAO_PLANEJAMENTO[l.situacao]} variant={COR_PLANEJAMENTO[l.situacao]} size="sm" />
        {l.avisos.map((a) => <div key={a} style={fraco}>{TEXTO_DO_AVISO[a]}</div>)}
      </>
    ) }
  ];

  const colunasMes: Column<LinhaDoMes>[] = [
    { key: 'mes', header: 'Mês', priority: 'primary', render: (m) => <b>{rotuloDoMes(m.mes)}</b> },
    { key: 'dfds', header: 'Áreas pediram a conclusão', align: 'right', render: (m) => (m.dfdsPedidos ? plural(m.dfdsPedidos, 'DFD', 'DFDs') : <span style={fraco}>—</span>) },
    { key: 'pgc', header: 'Conclusão no PGC', align: 'right', render: (m) => (m.conclusoesPgc ? <>{plural(m.conclusoesPgc, 'contratação', 'contratações')}<div style={fraco}>{formatCurrency(m.valorConclusoesPgc)}</div></> : <span style={fraco}>—</span>) },
    { key: 'etp', header: 'Prazos de ETP+TR', align: 'right', render: (m) => (m.prazosEtpTr ? plural(m.prazosEtpTr, 'contratação', 'contratações') : <span style={fraco}>—</span>) }
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Contratações"
        subtitle={t.ano ? `Consolidação do PCA ${t.ano}: complexidade e calendário de contratação.` : 'Consolidação do PCA.'}
        hint="As contratações vêm do CSV do PGC. Aqui se define a complexidade (Portaria MJSP 405/2020, art. 12) e até quando cada área manda o ETP e o TR à CGLIC (Decreto 10.947/2022, art. 11, III). As demandas de alta complexidade vão no 1º semestre (Portaria 405, art. 13). O PGC continua oficial: ajuste lá a data de início quando o calendário mudar."
        icon={<CalendarClock size={26} color="var(--primary)" aria-hidden="true" />}
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <ActionButton action="copiar" size="sm" label="Copiar calendário" onClick={() => void copiarCalendario()} data-testid="pca-contratacoes-copiar" />
            {podeGravar && (
              <ActionButton action="sincronizar" size="sm" label="Ler o publicado agora" onClick={() => void lerPublicado()} disabled={pedirLeitura.isPending} data-testid="pca-contratacoes-ler-publicado" />
            )}
            {podeGravar && aDefinir.length > 0 && (
              <ActionButton action="aplicarSugestao" size="sm" label={`Aplicar sugestões (${aDefinir.length})`} onClick={() => void aplicarSugestoes()} disabled={gravar.isPending} data-testid="pca-contratacoes-aplicar" />
            )}
            <HeaderRefreshAction onRefresh={t.recarregar} isRefreshing={t.atualizando} lastUpdated={t.atualizadoEm} dataTestId="pca-contratacoes-atualizar" tooltipTitle="Recarregar as contratações" />
          </div>
        }
      />
      <Tabs
        tabs={[{ id: 'lista', label: 'Contratações' }, { id: 'mes', label: 'Por mês' }]}
        activeTabId={visao}
        onTabChange={(id) => mudar({ aba: id === 'mes' ? 'mes' : null })}
        ariaLabel="Visão das contratações"
        testId="pca-contratacoes-visao"
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 220px))', gap: '0.75rem' }}>
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, pca: null })} data-testid="pca-contratacoes-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        {t.anos.length > 1 && (
          <AppSelect label="PCA" value={String(t.ano ?? '')} onChange={(e) => mudar({ pca: e.target.value })} data-testid="pca-contratacoes-ano">
            {t.anos.map((a) => <option key={a} value={a}>PCA {a}</option>)}
          </AppSelect>
        )}
        {visao === 'lista' && conferencia.lidoEm && (
          <AppSelect label="No PCA publicado" value={filtroPublicado} onChange={(e) => setFiltroPublicado(e.target.value as SituacaoNoPublicado | '')} data-testid="pca-contratacoes-filtro-publicado">
            <option value="">Todas</option>
            {(['DIFERENTE', 'NAO_PUBLICADA', 'IGUAL'] as SituacaoNoPublicado[]).map((k) => (
              <option key={k} value={k}>{ROTULO_NO_PUBLICADO[k]} ({conferencia.contagem[k]})</option>
            ))}
          </AppSelect>
        )}
      </div>
      {visao === 'lista' && !t.carregando && !t.erro && t.linhas.length > 0 && (
        falhaPublicado ? (
          <NoticeBar tone="warning" testId="pca-contratacoes-publicado-falha">Não foi possível ler o PCA publicado: a coluna "Publicado" ficou vazia.</NoticeBar>
        ) : !pub.leituras.isLoading && (
          <div style={{ ...fraco, fontSize: '0.85rem' }} data-testid="pca-contratacoes-publicado-resumo">
            {conferencia.lidoEm
              ? <>PCA publicado lido pelo servidor em {formatDataHoraBR(conferencia.lidoEm)}: {plural(conferencia.contagem.IGUAL, 'igual', 'iguais')}, {plural(conferencia.contagem.DIFERENTE, 'diferente', 'diferentes')} e {conferencia.contagem.NAO_PUBLICADA} não publicada{conferencia.contagem.NAO_PUBLICADA === 1 ? '' : 's'}. A comparação é pela quantidade de itens e pelo valor.</>
              : 'O servidor ainda não leu o PCA publicado desta UASG e ano: a leitura é diária.'}
          </div>
        )
      )}
      {conferencia.soNoPublicado.length > 0 && (
        <NoticeBar tone="warning" testId="pca-contratacoes-so-publicado">
          {plural(conferencia.soNoPublicado.length, 'contratação está', 'contratações estão')} no PCA publicado e não na última carga do CSV:{' '}
          {conferencia.soNoPublicado.map((c) => `${c.numero}${c.titulo ? ` (${c.titulo})` : ''}`).join('; ')}.{podeGravar ? ' Importe um CSV novo do PGC em Ajustes › Cargas.' : ''}
        </NoticeBar>
      )}
      {t.limite?.desatualizado && (
        <NoticeBar tone="warning">O limite da dispensa de pequeno valor de {t.ano} não está cadastrado: a sugestão usa o de {t.limite.ano}. O coordenador cadastra o novo em Regras de Alertas.</NoticeBar>
      )}
      {t.carregando ? (
        <SkeletonLoader variant="card" count={3} testId="pca-contratacoes-carregando" />
      ) : t.erro ? (
        <ErrorState title="Não foi possível carregar as contratações" message={mensagemDaLeitura(t.erro)} onRetry={() => void t.recarregar()} testId="pca-contratacoes-erro" />
      ) : (
        visao === 'mes' ? (
          <>
              <p style={{ ...fraco, fontSize: '0.85rem', margin: 0 }}>
                Lado a lado, por mês do PCA {t.ano}: quando as áreas pediram a contratação concluída (data do DFD), quando o PGC prevê a conclusão e os prazos de ETP+TR já gravados. Mostra onde a CGLIC vai ter mais trabalho.
              </p>
              <DataTable<LinhaDoMes> testId="pca-contratacoes-meses" className="data-table-container--flush" data={t.meses} keyExtractor={(m) => m.mes} columns={colunasMes} />
          </>
        ) : (
        <>
          <CarteiraSegmentTabs<Segmento>
            testIdPrefix="pca-contratacoes"
            ariaLabel="Situação do planejamento"
            active={segmento}
            onSelect={setSegmento}
            segments={[
              { id: 'A_DEFINIR', label: 'A definir', count: conta('A_DEFINIR') },
              { id: 'COM_AVISO', label: 'Com aviso', count: conta('COM_AVISO'), dot: conta('COM_AVISO') ? 'var(--color-warning-solid)' : undefined },
              { id: 'DEFINIDA', label: 'Definidas', count: conta('DEFINIDA') },
              { id: 'TODAS', label: 'Todas', count: conta('TODAS') }
            ]}
          />
              <CarteiraFilterBar
                busca={busca}
                searchPlaceholder="Buscar por contratação, título, área ou DFD..."
                onChangeBusca={setBusca}
                hasActiveFilters={Boolean(busca || filtroPublicado)}
                onResetFilters={() => { setBusca(''); setFiltroPublicado(''); }}
                counter={carteiraCounter(filtradas.length, daAba.length, Boolean(busca || filtroPublicado), 'contratação', 'contratações')}
                testIdPrefix="pca-contratacoes"
              />
              <AdminListShell
                testId="pca-contratacoes-lista"
                isLoading={false}
                isError={false}
                isEmpty={filtradas.length === 0}
                emptyTitle={t.linhas.length === 0 ? `Nenhum PCA carregado da UASG ${uasg}.` : busca || filtroPublicado ? 'Nenhuma contratação atende à busca e ao filtro.' : 'Nenhuma contratação nesta situação.'}
                emptyDescription={t.linhas.length === 0 ? orientacaoSemCarga(podeGravar) : busca || filtroPublicado ? 'Ajuste a busca ou o filtro.' : 'Escolha outra aba.'}
              >
                <DataTable<ContratacaoNaConsolidacao> testId="pca-contratacoes-tabela" className="data-table-container--flush" data={pageItems}
                  keyExtractor={(l) => l.contratacao.numero} columns={colunas} rowOpen={(l) => () => setAberta(l.contratacao.numero)} />
                <CarteiraPagination page={currentPage} pageSize={POR_PAGINA} total={filtradas.length} onChange={setPage} testIdPrefix="pca-contratacoes" />
              </AdminListShell>
        </>
        )
      )}
      {linhaAberta && (
        <PlanejamentoContratacaoModal
          linha={linhaAberta}
          podeGravar={podeGravar}
          onClose={() => setAberta(null)}
          publicado={falhaPublicado ? undefined : {
            conferencia: conferencia.porContratacao.get(linhaAberta.contratacao.numero) ?? null,
            historico: historicoDaContratacao(linhaAberta.contratacao.numero, pub.alteracoes.data ?? []),
            itens: itensPublicados,
            lidoEm: conferencia.lidoEm
          }}
        />
      )}
    </PageContainer>
  );
};
