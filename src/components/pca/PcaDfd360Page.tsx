import React, { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Instrument360Page } from '../instrument360/Instrument360Page';
import { InstrumentPageState } from '../instrument360/InstrumentPageState';
import { Instrument360Head } from '../instrument360/Instrument360Head';
import { Instrument360Hero } from '../instrument360/Instrument360Hero';
import { HealthTile, HealthTileGrid } from '../instrument360/HealthStripParts';
import { Instrument360Tabs } from '../instrument360/Instrument360Tabs';
import { Instrument360TabPanel } from '../instrument360/Instrument360TabPanel';
import { useInstrumentTab } from '../instrument360/useInstrumentTab';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton, EmptyState, NoticeBar, StatusBadge, useConfirmDialog, type StatusBadgeVariant } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import { useAuth } from '../../context/AuthContext';
import { useBackTarget } from '../../hooks/useDetailOrigin';
import { podeImportarPca, useDesfazerDevolucaoPca, usePcaAlteracoesDoDfd } from '../../hooks/usePca';
import { usePcaTriagem } from '../../hooks/usePcaTriagem';
import { useResolverAviso } from '../avisos/ResolverAviso';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import type { ItemDoDfd, AlteracaoDoDfd } from '../../services/pcaService';
import type { NivelDoItem } from '../../utils/pcaCsv';
import { ROTULO_REGRA, ROTULO_SITUACAO, dataBR, referenciaDoItem, type AchadoPca, type DevolucaoPca } from '../../utils/pcaDetector';
import { formatCurrency, formatDataHoraBR as dataHoraBR, formatNumber } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { chaveDoItemPca } from '../../utils/pcaInstrumentos';
import { DespachoPcaModal } from './DespachoPcaModal';
import { GravidadeBadge, InstrumentosDoPca, ReferenciaDePreco } from './pcaTriagemUi';
import { fraco, plural } from './pcaTriagem';

type Aba = 'achados' | 'itens' | 'devolucoes' | 'historico';
const ABAS: readonly Aba[] = ['achados', 'itens', 'devolucoes', 'historico'];

const NIVEL: Record<NivelDoItem, { label: string; variant: StatusBadgeVariant }> = {
  ITEM: { label: 'Item', variant: 'neutral' },
  PDM: { label: 'PDM', variant: 'warning' },
  CLASSE: { label: 'Classe', variant: 'warning' }
};
const CLASSIFICACAO = { MATERIAL: 'material', SERVICO: 'serviço' } as const;
const TIPO_ALTERACAO = { INCLUIDO: 'Incluído', ALTERADO: 'Alterado', EXCLUIDO: 'Excluído' } as const;
const chaveDoItem = (c: string, n: number) => `${c}-${n}`;

const descricaoDoItem = (i: ItemDoDfd) =>
  i.nivel === 'ITEM' ? { codigo: i.codigoItem, texto: i.descricao ?? i.nomePdm }
    : i.nivel === 'PDM' ? { codigo: i.codigoPdm, texto: i.nomePdm ?? i.descricao }
      : { codigo: i.codigoClasse, texto: i.nomeClasse ?? i.descricao };

const linha: React.CSSProperties = { display: 'flex', gap: '0.6rem', alignItems: 'flex-start', padding: '0.65rem 0.25rem', borderBottom: '1px solid var(--border-subtle, #e2e8f0)' };

/** O que mudou num item, em poucas palavras. */
function resumoDaAlteracao(a: AlteracaoDoDfd): string {
  if (a.tipo !== 'ALTERADO' || !a.campos) return '';
  return Object.entries(a.campos)
    .slice(0, 4)
    .map(([campo, v]) => {
      const par = v as { antes?: unknown; depois?: unknown };
      return `${campo.replace(/_/g, ' ')}: ${par.antes ?? '—'} → ${par.depois ?? '—'}`;
    })
    .join(' · ');
}

/**
 * DFD 360 (entrega 2, migration 338): achados do detector (com "aceitar com motivo"), itens com o nível, devoluções
 * registradas e o histórico das cargas. "Gerar despacho" monta o texto do modelo do manual para o PGC e registra a
 * devolução feita lá. Entrega 2b (migration 339): na aba Itens, as atas e os contratos vigentes no ano do PCA de cada
 * item, de qualquer UASG, com o link.
 */
export const PcaDfd360Page: React.FC = () => {
  const { ano = '', numero = '' } = useParams<{ ano: string; numero: string }>();
  const [params] = useSearchParams();
  const uasg = UASGS_CGLIC.includes(params.get('uasg') ?? '') ? (params.get('uasg') as string) : UASG_DO_PCA;
  // Abas no padrão das telas 360 (Ata, Contrato, Pedido): `?aba=` no endereço, mantendo a UASG e o PCA.
  const { activeTab: aba, goToTab, tabsRef } = useInstrumentTab<Aba>({ tabs: ABAS, defaultTab: 'achados' });
  const setAba = (a: Aba) => goToTab(a, Object.fromEntries(['uasg', 'pca'].flatMap((k) => (params.get(k) ? [[k, params.get(k) as string]] : []))));
  const numeroDfd = `${Number(numero) || numero}/${ano}`;
  const back = useBackTarget({ path: '/pca/dfds', label: 'Voltar para DFDs' });
  const t = usePcaTriagem(uasg, Number(params.get('pca')) || null);
  const alteracoesQ = usePcaAlteracoesDoDfd(uasg, numeroDfd);
  const { role } = useAuth();
  const podeGerir = podeImportarPca(role);
  const resolverAviso = useResolverAviso();
  const desfazer = useDesfazerDevolucaoPca();
  const confirmar = useConfirmDialog();
  const toast = useToast();
  const [despachando, setDespachando] = useState(false);

  if (t.carregando) return <Instrument360Page><InstrumentPageState kind="loading" title="Carregando o DFD" /></Instrument360Page>;
  if (t.erro) return <Instrument360Page><InstrumentPageState kind="error" title="Não foi possível carregar o DFD" message={mensagemDaLeitura(t.erro)} onRetry={() => void t.recarregar()} backLabel={back.label} onBack={back.back} /></Instrument360Page>;
  const d = t.triagem.find((x) => x.dfd.numeroDfd === numeroDfd);
  if (!d) return <Instrument360Page><InstrumentPageState kind="notFound" title={`DFD ${numeroDfd} não encontrado`} message={`O DFD não está no PCA ${t.ano ?? ''} carregado da UASG ${uasg}. Confira o número ou importe o CSV mais recente em Ajustes › Cargas.`} backLabel={back.label} onBack={back.back} /></Instrument360Page>;

  const devolver = d.abertos.filter((a) => a.gravidade === 'DEVOLVER').length;
  const alertas = d.abertos.length - devolver;
  const aceitos = d.achados.filter((a) => t.aceitos.has(a.chave));
  const achadosPorItem = new Map<string, AchadoPca[]>();
  for (const a of d.abertos) if (a.item) achadosPorItem.set(chaveDoItem(a.item.classificacao, a.item.numeroItem), [...(achadosPorItem.get(chaveDoItem(a.item.classificacao, a.item.numeroItem)) ?? []), a]);
  const genericos = d.itens.filter((i) => i.nivel !== 'ITEM').length;
  const contratacoes = [...new Set(d.itens.map((i) => i.numeroContratacao).filter(Boolean))];

  const aceitar = (a: AchadoPca) =>
    resolverAviso.abrir({
      tipo: 'AVISO',
      chave: a.chave,
      titulo: `${ROTULO_REGRA[a.regra]}${a.item ? ` · item ${a.item.numeroItem} (${CLASSIFICACAO[a.item.classificacao]})` : ''}`,
      contexto: `DFD ${numeroDfd} · ${a.detalhe}`
    });

  const desfazerDevolucao = async (dev: DevolucaoPca) => {
    const ok = await confirmar({
      title: 'Desfazer o registro da devolução?',
      message: `O registro de ${dataBR(dev.devolvidoEm)} sai do histórico deste DFD. Use só se a devolução não foi feita no PGC.`,
      confirmLabel: 'Desfazer',
      tone: 'danger'
    });
    if (!ok) return;
    try {
      await desfazer.mutateAsync(dev.id);
      toast.success('Registro da devolução desfeito.');
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Não foi possível desfazer.');
    }
  };

  const linhaDoAchado = (a: AchadoPca, aceito: boolean) => {
    const r = resolverAviso.porChave.get(a.chave);
    return (
      <div key={a.chave} style={linha} data-testid={`pca-dfd-achado-${a.regra}`}>
        <GravidadeBadge gravidade={a.gravidade} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
            {ROTULO_REGRA[a.regra]}
            {a.item && <span style={{ fontWeight: 400 }}> · item {a.item.numeroItem} ({CLASSIFICACAO[a.item.classificacao]})</span>}
          </div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #334155)' }}>{a.detalhe}</div>
          {aceito && r && <div style={fraco}>Aceito por {r.resolvidoPorNome ?? '—'} em {dataHoraBR(r.resolvidoEm)}: {r.justificativa}</div>}
        </div>
        {podeGerir && (aceito
          ? <ActionButton action="reexibir" size="sm" onClick={() => resolverAviso.reexibir.mutate({ chave: a.chave })} disabled={resolverAviso.reexibir.isPending} />
          : <ActionButton action="resolvido" size="sm" label="Aceitar com motivo" onClick={() => aceitar(a)} data-testid="pca-dfd-aceitar" />)}
      </div>
    );
  };

  const colunasItens: Column<ItemDoDfd>[] = [
    { key: 'n', header: 'Nº', priority: 'primary', sortValue: (i) => (i.classificacao === 'MATERIAL' ? 0 : 1e6) + i.numeroItem, render: (i) => <><b>{i.numeroItem}</b><div style={fraco}>{CLASSIFICACAO[i.classificacao]}</div></> },
    { key: 'nivel', header: 'Nível', sortValue: (i) => i.nivel, render: (i) => <StatusBadge label={NIVEL[i.nivel].label} variant={NIVEL[i.nivel].variant} size="sm" dot={false} /> },
    { key: 'descricao', header: 'Item', minWidth: '260px', render: (i) => { const x = descricaoDoItem(i); return <>{x.texto ?? '—'}{x.codigo && <div style={fraco}>{i.nivel === 'ITEM' ? (i.classificacao === 'MATERIAL' ? 'CATMAT' : 'CATSER') : i.nivel === 'PDM' ? 'PDM' : 'Classe'} {x.codigo}</div>}</>; } },
    { key: 'qtd', header: 'Quantidade', align: 'right', hideBelow: 'md', sortValue: (i) => i.quantidade ?? 0, render: (i) => (i.quantidade !== null ? `${formatNumber(i.quantidade)}${i.unidade ? ` ${i.unidade}` : ''}` : '—') },
    { key: 'valor', header: 'Valor', align: 'right', sortValue: (i) => i.valorTotal ?? 0, render: (i) => (
      <>
        {formatCurrency(i.valorTotal)}
        {i.valorUnitario !== null && <div style={fraco}>{formatCurrency(i.valorUnitario)} por unidade</div>}
        <ReferenciaDePreco valorUnitario={i.valorUnitario} referencia={referenciaDoItem(i, t.precos)} testId={`pca-dfd-referencia-${i.classificacao}-${i.numeroItem}`} />
      </>
    ) },
    { key: 'instrumentos', header: 'Atas e contratos', minWidth: '220px', render: (i) => (
      <InstrumentosDoPca instrumentos={t.instrumentosPorItem.get(chaveDoItemPca(i.numeroDfd, i.classificacao, i.numeroItem)) ?? []} testId={`pca-dfd-instrumentos-${i.classificacao}-${i.numeroItem}`} />
    ) },
    { key: 'contratacao', header: 'Contratação', hideBelow: 'md', render: (i) => i.numeroContratacao ?? <span style={fraco}>sem contratação</span> },
    { key: 'achados', header: 'Achados', render: (i) => {
      const l = achadosPorItem.get(chaveDoItem(i.classificacao, i.numeroItem)) ?? [];
      return l.length ? <span style={{ fontSize: '0.8rem' }}>{l.map((a) => ROTULO_REGRA[a.regra]).join(' · ')}</span> : <span style={fraco}>—</span>;
    } }
  ];

  const alteracoes = alteracoesQ.data ?? [];

  return (
    <Instrument360Page>
      <Instrument360Head resumoNoCelular>
        <Instrument360Hero
          backLabel={back.label}
          onBack={back.back}
          backTestId="pca-dfd-voltar"
          title={`DFD ${numeroDfd}`}
          eyebrow={[d.dfd.siglaArea, `PCA ${d.dfd.anoPca}`, `UASG ${uasg}`].filter(Boolean).join(' · ')}
          subtitle={d.dfd.area}
          status={{ faixa: 'REGULAR', label: ROTULO_SITUACAO[d.situacao], neutral: true }}
          statusAlert={d.prazoVencido ? 'Prazo de reenvio vencido' : d.situacao === 'DEVOLVER' ? plural(devolver, 'motivo para devolver', 'motivos para devolver') : undefined}
          actions={<ActionButton action="copiar" size="sm" label="Gerar despacho" onClick={() => setDespachando(true)} data-testid="pca-dfd-gerar-despacho" />}
          notice={
            d.situacao === 'DEVOLVIDO' && d.devolucao ? (
              <NoticeBar tone={d.prazoVencido ? 'danger' : 'info'} testId="pca-dfd-aguardando">
                Devolvido no PGC em {dataBR(d.devolucao.devolvidoEm)}{d.devolucao.prazoReenvio ? `, ${d.prazoVencido ? 'prazo de reenvio vencido em' : 'reenvio até'} ${dataBR(d.devolucao.prazoReenvio)}` : ''}. O reenvio é reconhecido na próxima carga do CSV que trouxer mudança nos itens.
              </NoticeBar>
            ) : t.falhaAtas || t.falhaContratos ? (
              <NoticeBar tone="warning">
                {t.falhaAtas ? 'A leitura das atas vigentes não carregou: a regra "ata vigente com saldo" e as atas dos itens ficaram de fora.' : 'A leitura dos contratos vigentes não carregou: os itens aparecem só com as atas.'}
              </NoticeBar>
            ) : undefined
          }
          identifiers={[
            { label: 'Prioridade', value: d.dfd.prioridade ?? undefined },
            { label: 'Contratações', value: contratacoes.length ? contratacoes.join(', ') : undefined }
          ]}
          identifiersTestId="pca-dfd-ids"
          dates={[
            ...(d.itens[0]?.dataConclusaoDfd ? [{ label: 'Data pretendida', value: dataBR(d.itens[0].dataConclusaoDfd) }] : [])
          ]}
        >
          <HealthTileGrid columns={4}>
            <HealthTile label="Para devolver" value={String(devolver)} hint={devolver ? 'item genérico ou DFD só com genéricos' : 'nenhum motivo de devolução'} tone={devolver ? 'ATENCAO' : undefined} badge={devolver ? 'Devolver' : undefined} positive={!devolver} onClick={() => setAba('achados')} testId="pca-dfd-tile-devolver" />
            <HealthTile label="Alertas e sugestões" value={String(alertas)} hint={alertas ? 'ata com o mesmo item ou outra área' : 'nenhum'} onClick={() => setAba('achados')} testId="pca-dfd-tile-alertas" />
            <HealthTile label="Itens" value={String(d.itens.length)} hint={genericos ? `${genericos} no PDM ou na classe` : 'todos no nível do item'} tone={genericos ? 'ATENCAO' : undefined} badge={genericos ? 'Genéricos' : undefined} onClick={() => setAba('itens')} testId="pca-dfd-tile-itens" />
            <HealthTile label="Valor" value={formatCurrency(d.dfd.valorTotal)} hint={plural(contratacoes.length, 'contratação', 'contratações')} compact testId="pca-dfd-tile-valor" />
          </HealthTileGrid>
        </Instrument360Hero>
        <Instrument360Tabs
          ref={tabsRef}
          idPrefix="pca-dfd"
          ariaLabel="Seções do DFD"
          active={aba}
          onSelect={setAba}
          tabs={[
            { id: 'achados', label: d.abertos.length ? `Achados (${d.abertos.length})` : 'Achados' },
            { id: 'itens', label: `Itens (${d.itens.length})` },
            { id: 'devolucoes', label: d.devolucoes.length ? `Devoluções (${d.devolucoes.length})` : 'Devoluções' },
            // Sem número enquanto carrega ou se a leitura falhou: "Histórico (0)" diria que não há histórico.
            { id: 'historico', label: alteracoesQ.isSuccess && alteracoes.length ? `Histórico (${alteracoes.length})` : 'Histórico' }
          ]}
        />
      </Instrument360Head>

      <Instrument360TabPanel idPrefix="pca-dfd" activeTab={aba}>
        {aba === 'achados' && (
          <div data-testid="pca-dfd-achados">
            {d.abertos.length === 0 && aceitos.length === 0 && <EmptyState title="Nenhum achado neste DFD" description="Os itens estão no nível do item, sem ata com o mesmo item vigente no ano do PCA e sem repetição em outra área." />}
            {d.abertos.map((a) => linhaDoAchado(a, false))}
            {aceitos.length > 0 && (
              <>
                <div style={{ ...fraco, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: '1rem' }}>Aceitos com motivo</div>
                {aceitos.map((a) => linhaDoAchado(a, true))}
              </>
            )}
          </div>
        )}

        {aba === 'itens' && (
          <DataTable<ItemDoDfd> testId="pca-dfd-itens" className="data-table-container--flush" data={d.itens}
            keyExtractor={(i) => chaveDoItem(i.classificacao, i.numeroItem)} columns={colunasItens} />
        )}

        {aba === 'devolucoes' && (
          <div data-testid="pca-dfd-devolucoes">
            {d.devolucoes.length === 0 && <EmptyState title="Nenhuma devolução registrada" description='Depois de devolver o DFD no PGC, registre em "Gerar despacho".' />}
            {[...d.devolucoes].sort((a, b) => b.registradoEm.localeCompare(a.registradoEm)).map((dev) => (
              <div key={dev.id} style={{ ...linha, flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
                  <b>Devolvido em {dataBR(dev.devolvidoEm)}</b>
                  {dev.prazoReenvio && <span style={fraco}>reenvio até {dataBR(dev.prazoReenvio)}</span>}
                  {dev.reenviadoEm
                    ? <StatusBadge label={`Reenviado (carga de ${dataBR(dev.reenviadoEm)})`} variant="info" size="sm" dot={false} />
                    : <StatusBadge label="Aguardando reenvio" variant="info" size="sm" dot={false} />}
                  <span style={{ ...fraco, marginLeft: 'auto' }}>registrado por {dev.registradoPorNome ?? '—'} em {dataHoraBR(dev.registradoEm)}</span>
                  {podeGerir && !dev.reenviadoEm && <ActionButton action="desfazer" size="sm" onClick={() => void desfazerDevolucao(dev)} disabled={desfazer.isPending} />}
                </div>
                <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit', fontSize: '0.85rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '0.6rem 0.75rem', width: '100%' }}>{dev.despacho}</pre>
              </div>
            ))}
          </div>
        )}

        {aba === 'historico' && (
          <div data-testid="pca-dfd-historico">
            {alteracoesQ.isError && <NoticeBar tone="warning">O histórico não carregou. <AppButton size="xs" variant="link" onClick={() => void alteracoesQ.refetch()}>Tentar de novo</AppButton></NoticeBar>}
            {!alteracoesQ.isError && alteracoes.length === 0 && <EmptyState title="Sem histórico" description="O histórico mostra o que cada carga do CSV incluiu, alterou ou excluiu nos itens deste DFD." />}
            {alteracoes.map((a) => (
              <div key={a.id} style={linha}>
                <StatusBadge label={TIPO_ALTERACAO[a.tipo]} variant={a.tipo === 'EXCLUIDO' ? 'warning' : a.tipo === 'INCLUIDO' ? 'info' : 'neutral'} size="sm" dot={false} />
                <div style={{ flex: 1, minWidth: 0, fontSize: '0.85rem' }}>
                  <b>Item {a.numeroItem}</b> ({CLASSIFICACAO[a.classificacao]})
                  {resumoDaAlteracao(a) && <div style={fraco}>{resumoDaAlteracao(a)}</div>}
                </div>
                <span style={fraco}>carga de {dataHoraBR(a.cargaEm)} · PCA {a.anoPca}</span>
              </div>
            ))}
          </div>
        )}
      </Instrument360TabPanel>
      {despachando && <DespachoPcaModal uasg={uasg} numeroDfd={numeroDfd} abertos={d.abertos} podeRegistrar={podeGerir} onClose={() => setDespachando(false)} />}
      {resolverAviso.dialog}
    </Instrument360Page>
  );
};
