import React, { useState } from 'react';
import { ActionButton, AppSelect, DataTable, NoticeBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { criarDemanda, type Coleta, type DemandaDaColeta, type PedidoDaColeta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { ANO_DO_PCA, numeroCompleto, semAcento, siglaDaUnidade, somaDosItens, SITUACOES_DA_DEMANDA, situacaoDaDemanda, type SituacaoDemanda } from './demandasEstado';
import { podeEditar } from './coleta';
import { DemandaDetalhe } from './DemandaDetalhe';
import { linhaDeBotoes, texto } from './demandasEstilos';
import { Detalhe, PedidoModal, SituacaoBadge } from './demandasUi';
import { ValorNaLista } from './TotalDaDemanda';

const PROXIMO_PASSO: Record<SituacaoDemanda, string> = {
  Rascunho: 'Terminar e enviar', 'Com o Requisitante': 'Em análise com o Requisitante', 'Devolvida para ajuste': 'Fazer o ajuste pedido', Aceita: 'O Requisitante vai lançar no DFD',
  'Lançada no DFD': 'A CGLIC vai formar as contratações'
};

/** As demandas da unidade da pessoa, que todas as pessoas dela veem e editam, e os pedidos feitos à CGLIC. */
export const MinhasDemandas: React.FC<{ coleta: Coleta }> = ({ coleta }) => {
  const toast = useToast();
  const criar = useAcaoDaColeta(criarDemanda);
  const [lista, setLista] = useState<'demandas' | 'pedidos'>('demandas');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const [aberta, setAberta] = useState<{ id: string; editando: boolean } | null>(null);
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);

  const unidade = coleta.coordenacao;
  const minhas = coleta.demandas.filter((d) => d.coordId === unidade?.id);
  const meus = coleta.pedidos.filter((p) => p.coordId === unidade?.id);
  const diretoria = coleta.diretorias.find((d) => d.id === unidade?.diretoriaId);
  const q = semAcento(busca);
  const demandas = minhas.filter((d) => (!situacao || situacaoDaDemanda(d) === situacao) && (!q || semAcento(`${numeroCompleto(d.num)} ${d.itens.map((i) => i.pdm).join(' ')}`).includes(q)));
  const pedidos = meus.filter((p) => (!situacao || p.situacao === situacao) && (!q || semAcento(`${p.num} ${p.item}`).includes(q)));
  const demanda = aberta && minhas.find((d) => d.id === aberta.id);
  const pedido = meus.find((p) => p.num === pedidoAberto);
  const temFiltro = Boolean(busca || situacao);

  const limpar = () => { setBusca(''); setSituacao(''); };
  const verPedidos = (num: string) => { setAberta(null); limpar(); setLista('pedidos'); setPedidoAberto(num); };
  const nova = () => criar.mutate(ANO_DO_PCA, { onSuccess: (id) => setAberta({ id, editando: true }), onError: (e) => toast.error(e.message) });

  if (aberta && demanda) {
    return <DemandaDetalhe key={demanda.id} demanda={demanda} coletaAberta={coleta.aberta} pontoFocal={diretoria?.pontoFocal ?? null} editando={aberta.editando && podeEditar(demanda, coleta.aberta)}
      onEditar={() => setAberta({ id: demanda.id, editando: true })} onVoltar={() => setAberta(null)} onVerPedido={verPedidos} />;
  }

  const colunasDemandas: Column<DemandaDaColeta>[] = [
    { key: 'num', header: 'Nº da demanda', priority: 'primary', nowrap: true, sortValue: (d) => d.num, render: (d) => <strong>{numeroCompleto(d.num)}</strong> },
    { key: 'itens', header: 'Itens', sortValue: (d) => d.itens.length, render: (d) => <>{d.itens.length || '—'}<Detalhe>{[...new Set(d.itens.map((i) => i.pdm))].join(', ')}</Detalhe></> },
    { key: 'valor', header: 'Valor total', align: 'right', sortValue: (d) => somaDosItens(d.itens).total, render: (d) => <ValorNaLista itens={d.itens} /> },
    { key: 'situacao', header: 'Situação', sortValue: (d) => situacaoDaDemanda(d), render: (d) => <SituacaoBadge situacao={situacaoDaDemanda(d)} /> },
    { key: 'passo', header: 'Próximo passo', render: (d) => (d.situacao === 'Rascunho' && !coleta.aberta ? 'Não enviada: a coleta está fechada' : PROXIMO_PASSO[situacaoDaDemanda(d)]) }
  ];
  const colunasPedidos: Column<PedidoDaColeta>[] = [
    { key: 'num', header: 'Nº do pedido', priority: 'primary', nowrap: true, sortValue: (p) => p.num, render: (p) => <strong>{p.num}</strong> },
    { key: 'tipo', header: 'Tipo', sortValue: (p) => p.tipo, render: (p) => p.tipo },
    { key: 'item', header: 'Item', sortValue: (p) => p.item, render: (p) => <>{p.item}<Detalhe>{p.pedido}</Detalhe></> },
    { key: 'demanda', header: 'Demanda de origem', render: (p) => (p.demanda ? numeroCompleto(p.demanda) : 'Sem demanda') },
    { key: 'situacao', header: 'Situação', sortValue: (p) => p.situacao, render: (p) => <SituacaoBadge situacao={p.situacao} /> }
  ];
  const ehDemandas = lista === 'demandas';
  const opcoes = ehDemandas ? SITUACOES_DA_DEMANDA : ['Pendente', 'Aprovado', 'Recusado', 'Cancelado'];

  return (
    <>
      <div style={{ ...linhaDeBotoes, justifyContent: 'space-between' }} data-testid="demandas-minha-coordenacao">
        <p style={texto}><strong>{unidade?.nome}</strong>{diretoria && diretoria.id !== unidade?.id && ` · envia para ${siglaDaUnidade(diretoria.sigla)}`}. Todas as pessoas da unidade veem e editam as mesmas demandas.</p>
        {coleta.aberta && <ActionButton action="novo" label="Nova demanda" data-testid="demandas-nova" disabled={criar.isPending} onClick={nova} />}
      </div>
      {diretoria && !diretoria.pontoFocal && (
        <NoticeBar tone="info" testId="demandas-sem-ponto-focal">
          {siglaDaUnidade(diretoria.sigla)} ainda não tem Requisitante com acesso ativo. As demandas ficam em rascunho até a CGLIC ligar alguém.
        </NoticeBar>
      )}
      <CarteiraSegmentTabs testIdPrefix="demandas-lista" ariaLabel="Demandas e pedidos da unidade" active={lista} onSelect={(id) => { setLista(id); limpar(); }}
        segments={[{ id: 'demandas', label: 'Demandas', count: minhas.length }, { id: 'pedidos', label: 'Meus pedidos à CGLIC', count: meus.length }]} />
      <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)} containerClassName="demandas-situacao">
        <option value="">Todas</option>
        {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
      </AppSelect>
      <CarteiraFilterBar key={lista} busca={busca} onChangeBusca={setBusca} testIdPrefix="demandas" hasActiveFilters={temFiltro} onResetFilters={limpar}
        searchPlaceholder={ehDemandas ? 'Buscar por nº ou item...' : 'Buscar por pedido ou item...'}
        counter={ehDemandas ? carteiraCounter(demandas.length, minhas.length, temFiltro, 'demanda', 'demandas') : carteiraCounter(pedidos.length, meus.length, temFiltro, 'pedido', 'pedidos')} />
      {ehDemandas ? (
        <AdminListShell isEmpty={!demandas.length} emptyTitle={minhas.length ? 'Nenhuma demanda com esses filtros.' : 'A sua unidade ainda não tem demandas.'} emptyDescription={minhas.length ? 'Ajuste os filtros.' : coleta.aberta ? 'Use Nova demanda para começar.' : 'O cadastro abre no período da coleta.'}>
          <DataTable<DemandaDaColeta> className="data-table-container--flush" testId="demandas-tabela" data={demandas} keyExtractor={(d) => d.id} columns={colunasDemandas}
            rowOpen={(d) => () => setAberta({ id: d.id, editando: false })}
            rowActions={(d) => podeEditar(d, coleta.aberta)
              ? <ActionButton action="editar" size="sm" label={d.situacao === 'Devolvida' ? 'Ajustar' : 'Editar'} aria-label={`Editar a demanda ${d.num}`} onClick={() => setAberta({ id: d.id, editando: true })} />
              : <ActionButton action="verDetalhes" size="sm" aria-label={`Ver a demanda ${d.num}`} onClick={() => setAberta({ id: d.id, editando: false })} />} />
        </AdminListShell>
      ) : (
        <AdminListShell isEmpty={!pedidos.length} emptyTitle={meus.length ? 'Nenhum pedido com esses filtros.' : 'A sua unidade ainda não fez pedidos.'} emptyDescription={meus.length ? 'Ajuste os filtros.' : 'Eles nascem no cadastro do item, quando falta área, finalidade, orientação ou código.'}>
          <DataTable<PedidoDaColeta> className="data-table-container--flush" testId="demandas-pedidos-tabela" data={pedidos} keyExtractor={(p) => p.id} columns={colunasPedidos}
            rowOpen={(p) => () => setPedidoAberto(p.num)}
            rowActions={(p) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver o pedido ${p.num}`} onClick={() => setPedidoAberto(p.num)} />} />
        </AdminListShell>
      )}
      {pedido && <PedidoModal pedido={pedido} onClose={() => setPedidoAberto(null)} />}
    </>
  );
};
