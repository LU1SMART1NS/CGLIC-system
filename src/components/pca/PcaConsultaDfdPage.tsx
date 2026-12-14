import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { AppButton, AppInput, AppSelect, EmptyState, NoticeBar, StatusBadge, type StatusBadgeVariant } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { usePcaDfdsDaUasg, usePcaItensDoDfd } from '../../hooks/usePca';
import type { DfdDoPca, ItemDoDfd } from '../../services/pcaService';
import type { NivelDoItem } from '../../utils/pcaCsv';
import { numeroComAno } from '../../utils/pcaCsv';
import { agruparPorContratacao, SEM_CONTRATACAO } from '../../utils/pcaConsulta';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { formatCurrency, formatNumber } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';

const NIVEL: Record<NivelDoItem, { label: string; variant: StatusBadgeVariant }> = {
  // Padrão de cores das situações: item detalhado é o normal (neutro); PDM e classe são aviso (amarelo).
  ITEM: { label: 'Item', variant: 'neutral' },
  PDM: { label: 'PDM', variant: 'warning' },
  CLASSE: { label: 'Classe', variant: 'warning' }
};

const fraco: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-muted)' };

const descricaoDoItem = (i: ItemDoDfd) => {
  if (i.nivel === 'ITEM') return { codigo: i.codigoItem, texto: i.descricao ?? i.nomePdm };
  if (i.nivel === 'PDM') return { codigo: i.codigoPdm, texto: i.nomePdm ?? i.descricao };
  return { codigo: i.codigoClasse, texto: i.nomeClasse ?? i.descricao };
};

/**
 * Planejamento › Consulta DFD (migration 333): escolhida a UASG e informado o DFD (número/ano), mostra em que contratação do PCA
 * cada item do DFD entrou. Os dados vêm do CSV exportado do PGC (Planejamento › Cargas); o PGC é a fonte, aqui só se lê.
 */
export const PcaConsultaDfdPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  const area = params.get('area') ?? '';
  const dfd = numeroComAno(params.get('dfd') ?? undefined);
  const [digitado, setDigitado] = useState(params.get('dfd') ?? '');
  const [erroDfd, setErroDfd] = useState<string | undefined>();

  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const itensQ = usePcaItensDoDfd(uasg, dfd);

  const mudar = (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };
  const consultar = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!digitado.trim()) { setErroDfd(undefined); mudar({ dfd: null }); return; }
    const n = numeroComAno(digitado);
    if (!n) { setErroDfd('Informe número e ano, como 121/2026.'); return; }
    setErroDfd(undefined);
    setDigitado(n);
    mudar({ dfd: n });
  };
  const abrirDfd = (d: DfdDoPca) => { setDigitado(d.numeroDfd); setErroDfd(undefined); mudar({ dfd: d.numeroDfd, area: d.area }); };

  const areas = useMemo(() => [...new Set((dfdsQ.data ?? []).map((d) => d.area))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [dfdsQ.data]);
  const siglaDaArea = useMemo(() => new Map((dfdsQ.data ?? []).filter((d) => d.siglaArea).map((d) => [d.area, d.siglaArea as string])), [dfdsQ.data]);
  const dfds = useMemo(() => (dfdsQ.data ?? []).filter((d) => !area || d.area === area), [dfdsQ.data, area]);

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        title="Consulta DFD"
        subtitle="Escolha a área requisitante e o DFD: a resposta mostra em que contratação do PCA entrou cada item."
        hint="Os dados vêm do CSV do PCA exportado do PGC (Planejamento › Cargas). No PGC, a numeração dos itens recomeça entre material e serviço: um DFD pode ter o item 1 de material e o item 1 de serviço."
        icon={<Search size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={() => Promise.all([dfdsQ.refetch(), dfd ? itensQ.refetch() : Promise.resolve()])} isRefreshing={dfdsQ.isFetching || itensQ.isFetching} lastUpdated={dfdsQ.dataUpdatedAt || null} dataTestId="pca-consulta-atualizar" tooltipTitle="Recarregar o PCA" />}
      />

      <form onSubmit={consultar} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem', alignItems: 'end' }} data-testid="pca-consulta-filtros">
        <AppSelect label="Área requisitante" value={area} onChange={(e) => mudar({ area: e.target.value || null })} data-testid="pca-consulta-area">
          <option value="">Todas as áreas</option>
          {areas.map((a) => <option key={a} value={a}>{siglaDaArea.has(a) ? `${siglaDaArea.get(a)} · ${a}` : a}</option>)}
        </AppSelect>
        <AppInput label="DFD (número/ano)" placeholder="121/2026" value={digitado} error={erroDfd} inputMode="numeric"
          onChange={(e) => setDigitado(e.target.value)} data-testid="pca-consulta-dfd" />
        <AppSelect label="UASG" value={uasg} onChange={(e) => mudar({ uasg: e.target.value, area: null, dfd: null })} data-testid="pca-consulta-uasg">
          {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
        </AppSelect>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <AppButton type="submit" variant="primary" icon={<Search size={16} aria-hidden="true" />} data-testid="pca-consulta-buscar">Consultar</AppButton>
          {dfd && <AppButton type="button" variant="ghost" onClick={() => { setDigitado(''); mudar({ dfd: null }); }} data-testid="pca-consulta-limpar">Ver todos os DFDs</AppButton>}
        </div>
      </form>

      {dfd
        ? <ResultadoDoDfd dfd={dfd} uasg={uasg} area={area} q={itensQ} trocarArea={(a) => mudar({ area: a })} />
        : <ListaDeDfds dfds={dfds} q={dfdsQ} abrir={abrirDfd} />}
    </PageContainer>
  );
};

const ListaDeDfds: React.FC<{ dfds: DfdDoPca[]; q: ReturnType<typeof usePcaDfdsDaUasg>; abrir: (d: DfdDoPca) => void }> = ({ dfds, q, abrir }) => {
  const colunas: Column<DfdDoPca>[] = [
    { key: 'dfd', header: 'DFD', priority: 'primary', sortValue: (d) => d.dfdAno * 1e6 + d.dfdNumero, sortFirstDir: 'desc', render: (d) => <b>{d.numeroDfd}</b> },
    { key: 'area', header: 'Área requisitante', minWidth: '200px', sortValue: (d) => d.area, render: (d) => <>{d.siglaArea ? <><b>{d.siglaArea}</b><div style={fraco}>{d.area}</div></> : d.area}{d.prioridade && <div style={fraco}>Prioridade {d.prioridade.toLowerCase()}</div>}</> },
    { key: 'pca', header: 'PCA', align: 'right', sortValue: (d) => d.anoPca, render: (d) => d.anoPca },
    { key: 'itens', header: 'Itens', align: 'right', sortValue: (d) => d.itens, sortFirstDir: 'desc', render: (d) => <>{d.itens}{d.itensGenericos > 0 && <div style={fraco}>{d.itensGenericos} genérico{d.itensGenericos === 1 ? '' : 's'}</div>}</> },
    { key: 'contratacoes', header: 'Contratações', align: 'right', sortValue: (d) => d.contratacoes, sortFirstDir: 'desc', render: (d) => <>{d.contratacoes}{d.itensSemContratacao > 0 && <div style={fraco}>{d.itensSemContratacao} sem contratação</div>}</> },
    { key: 'valor', header: 'Valor', align: 'right', hideBelow: 'md', sortValue: (d) => d.valorTotal ?? 0, sortFirstDir: 'desc', render: (d) => formatCurrency(d.valorTotal) }
  ];
  return (
    <AdminListShell
      testId="pca-consulta-dfds"
      isLoading={q.isLoading}
      isError={q.isError}
      errorTitle="Não foi possível carregar os DFDs"
      errorMessage={mensagemDaLeitura(q.error)}
      onRetry={() => void q.refetch()}
      isEmpty={!q.isLoading && dfds.length === 0}
      emptyTitle="Nenhum DFD carregado para esta UASG."
      emptyDescription="Os DFDs entram pela carga do CSV do PCA exportado do PGC, em Planejamento › Cargas."
    >
      <DataTable<DfdDoPca> testId="pca-consulta-dfds-tabela" className="data-table-container--flush" data={dfds}
        keyExtractor={(d) => `${d.numeroDfd}|${d.anoPca}|${d.area}`} columns={colunas} rowOpen={(d) => () => abrir(d)} />
    </AdminListShell>
  );
};

interface ResultadoProps { dfd: string; uasg: string; area: string; q: ReturnType<typeof usePcaItensDoDfd>; trocarArea: (area: string | null) => void }

const ResultadoDoDfd: React.FC<ResultadoProps> = ({ dfd, uasg, area, q, trocarArea }) => {
  const itens = useMemo(() => q.data ?? [], [q.data]);
  const grupos = useMemo(() => agruparPorContratacao(itens), [itens]);
  const comContratacao = grupos.filter((g) => g.numero !== SEM_CONTRATACAO);
  const semContratacao = grupos.find((g) => g.numero === SEM_CONTRATACAO)?.itens ?? 0;
  const areas = [...new Set(itens.map((i) => i.area))];
  const anos = [...new Set(itens.map((i) => i.anoPca))].sort();
  const genericos = itens.filter((i) => i.nivel !== 'ITEM').length;

  const colunas: Column<ItemDoDfd>[] = [
    { key: 'item', header: 'Item', priority: 'primary', sortValue: (i) => `${i.classificacao}${String(i.numeroItem).padStart(5, '0')}`, render: (i) => <><b>{i.numeroItem}</b><div style={fraco}>{i.classificacao === 'MATERIAL' ? 'Material' : 'Serviço'}</div></> },
    { key: 'descricao', header: 'Descrição', minWidth: '260px', sortValue: (i) => descricaoDoItem(i).texto ?? '', render: (i) => {
      const d = descricaoDoItem(i);
      return <>
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge label={NIVEL[i.nivel].label} variant={NIVEL[i.nivel].variant} size="sm" dot={false} />
          {d.codigo && <span style={{ fontFamily: 'monospace' }}>{d.codigo}</span>}
        </div>
        <div>{d.texto ?? '—'}</div>
        {i.nivel !== 'CLASSE' && i.nomeClasse && <div style={fraco}>{i.codigoClasse} · {i.nomeClasse}</div>}
      </>;
    } },
    { key: 'quantidade', header: 'Qtd.', align: 'right', hideBelow: 'md', sortValue: (i) => i.quantidade ?? 0, render: (i) => <>{formatNumber(i.quantidade)}{i.unidade && <div style={fraco}>{i.unidade}</div>}</> },
    { key: 'valor', header: 'Valor', align: 'right', hideBelow: 'md', sortValue: (i) => i.valorTotal ?? 0, sortFirstDir: 'desc', render: (i) => formatCurrency(i.valorTotal) },
    { key: 'contratacao', header: 'Contratação', minWidth: '220px', sortValue: (i) => i.numeroContratacao ?? 'zzz', render: (i) => i.numeroContratacao
      ? <><b>{i.numeroContratacao}</b>{i.tituloContratacao && <div style={fraco}>{i.tituloContratacao}</div>}</>
      : <StatusBadge label="Sem contratação" variant="neutral" size="sm" dot={false} /> }
  ];

  if (q.isLoading) return <AdminListShell testId="pca-consulta-itens" isLoading isError={false} isEmpty={false}><span /></AdminListShell>;
  if (q.isError) return <NoticeBar tone="danger" testId="pca-consulta-erro">{mensagemDaLeitura(q.error) ?? 'Não foi possível consultar o DFD.'}</NoticeBar>;
  if (itens.length === 0) {
    return <EmptyState title={`O DFD ${dfd} não está no PCA carregado da UASG ${uasg}.`}
      description="Confira o número e o ano do DFD. Se ele foi aprovado depois da última carga, importe de novo o CSV do PCA em Planejamento › Cargas." />;
  }
  // No PGC o número do DFD é único na UASG; a área escolhida tem de ser a do DFD.
  if (area && !areas.includes(area)) {
    return <EmptyState title={`O DFD ${dfd} não é da área ${area}.`}
      description={`No PCA carregado da UASG ${uasg}, ele é da área ${areas.join(' e ')}.`}
      action={<div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        {areas.map((a) => <AppButton key={a} variant="outline" onClick={() => trocarArea(a)} data-testid="pca-consulta-trocar-area">Ver na área {a}</AppButton>)}
      </div>} />;
  }
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }} data-testid="pca-consulta-resultado">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem 1.25rem', alignItems: 'baseline' }} data-testid="pca-consulta-resumo">
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>DFD {dfd}</h2>
        <span>{areas.join(' · ')}</span>
        <span>PCA {anos.join(', ')}</span>
        {itens[0].prioridade && <span>Prioridade {itens[0].prioridade.toLowerCase()}</span>}
        <span><b>{itens.length}</b> {itens.length === 1 ? 'item' : 'itens'} em <b>{comContratacao.length}</b> {comContratacao.length === 1 ? 'contratação' : 'contratações'}</span>
      </div>
      {comContratacao.length > 1 && <NoticeBar tone="info" testId="pca-consulta-dividido">Os itens deste DFD foram distribuídos em {comContratacao.length} contratações.</NoticeBar>}
      {semContratacao > 0 && <NoticeBar tone="warning" testId="pca-consulta-sem-contratacao">{semContratacao} {semContratacao === 1 ? 'item ainda não entrou' : 'itens ainda não entraram'} em contratação.</NoticeBar>}
      {genericos > 0 && <NoticeBar tone="warning" testId="pca-consulta-genericos">{genericos} {genericos === 1 ? 'item foi cadastrado' : 'itens foram cadastrados'} no nível de PDM ou classe: o item real costuma estar na justificativa do DFD, no PGC.</NoticeBar>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '0.75rem' }} data-testid="pca-consulta-contratacoes">
        {grupos.map((g) => (
          <div key={g.numero} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.75rem', background: 'var(--surface)' }} data-testid={`pca-consulta-contratacao-${g.numero.replace('/', '-')}`}>
            <div style={{ fontWeight: 700 }}>{g.numero === SEM_CONTRATACAO ? 'Sem contratação' : `Contratação ${g.numero}`}</div>
            {g.titulo && <div style={{ fontSize: '0.85rem' }}>{g.titulo}</div>}
            <div style={fraco}>{g.itens} {g.itens === 1 ? 'item' : 'itens'} · {formatCurrency(g.valor)}{g.status ? ` · ${g.status}` : ''}</div>
          </div>
        ))}
      </div>

      <DataTable<ItemDoDfd> testId="pca-consulta-itens" data={itens}
        keyExtractor={(i) => `${i.classificacao}-${i.numeroItem}-${i.anoPca}`} columns={colunas} />
    </section>
  );
};
