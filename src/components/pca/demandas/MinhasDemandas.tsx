import React, { useState } from 'react';
import { ActionButton, AppSelect, DataTable, NoticeBar, type Column } from '../../../design-system';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { ESTRUTURA_SENASP } from './estruturaSenasp';
import { contratacaoDoItem, criarDemanda, dfdDoItem, numeroCompleto, podeEditar, semAcento, siglaDaUnidade, situacaoDaDemanda, type Demanda, type EstadoDemandas, type Pedido } from './demandasEstado';
import { DemandaDetalhe } from './DemandaDetalhe';
import { Detalhe, PedidoModal, SituacaoBadge, type VisaoProps } from './demandasUi';

function proximoPasso(e: EstadoDemandas, d: Demanda): string {
  switch (situacaoDaDemanda(e, d)) {
    case 'Rascunho': return 'Terminar e enviar';
    case 'Com o ponto focal': return 'Em análise no ponto focal da Diretoria';
    case 'Devolvida para ajuste': return 'Ajustar o que o ponto focal pediu';
    case 'Aceita': return 'Ponto focal vai lançar no DFD';
    case 'Lançada no DFD': return `No DFD ${d.itens.map((i) => dfdDoItem(e, i.id)).find((x) => x?.registrado)?.numero} · CGLIC avaliando`;
    default: return `Contratação ${d.itens.map((i) => contratacaoDoItem(e, i.id)).find((x) => x?.registrada)?.numero}`;
  }
}

/** Tela da Coordenação: as demandas dela e os pedidos que fez à CGLIC. */
export const MinhasDemandas: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [unidade, setUnidade] = useState('DFNSP|Coordenação de Logística');
  const [lista, setLista] = useState<'demandas' | 'pedidos'>('demandas');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const [aberta, setAberta] = useState<{ num: string; editando: boolean } | null>(null);
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);

  const [dir, coord] = unidade.split('|');
  const minhas = estado.demandas.filter((d) => d.dir === dir && d.coord === coord);
  const meus = estado.pedidos.filter((p) => p.dir === dir && p.coord === coord);
  const q = semAcento(busca);
  const demandas = minhas.filter((d) => (!situacao || situacaoDaDemanda(estado, d) === situacao) && (!q || semAcento(`${numeroCompleto(d.num)} ${d.itens.map((i) => i.pdm).join(' ')}`).includes(q)));
  const pedidos = meus.filter((p) => (!situacao || p.situacao === situacao) && (!q || semAcento(`${p.num} ${p.item}`).includes(q)));
  const demanda = aberta && estado.demandas.find((d) => d.num === aberta.num);
  const pedido = estado.pedidos.find((p) => p.num === pedidoAberto);

  const limpar = () => { setBusca(''); setSituacao(''); };
  const verPedidos = (num?: string) => { setAberta(null); limpar(); setLista('pedidos'); setPedidoAberto(num ?? null); };

  if (aberta && demanda) {
    return <DemandaDetalhe key={demanda.num} estado={estado} mudar={mudar} demanda={demanda} editando={aberta.editando && podeEditar(demanda)}
      onEditar={() => setAberta({ num: demanda.num, editando: true })} onVoltar={() => setAberta(null)} onVerPedido={verPedidos} />;
  }

  const colunasDemandas: Column<Demanda>[] = [
    { key: 'num', header: 'Nº da demanda', priority: 'primary', nowrap: true, sortValue: (d) => d.num, render: (d) => <strong>{numeroCompleto(d.num)}</strong> },
    { key: 'itens', header: 'Itens', sortValue: (d) => d.itens.length, render: (d) => <>{d.itens.length || '—'}<Detalhe>{[...new Set(d.itens.map((i) => i.pdm))].join(', ')}</Detalhe></> },
    { key: 'situacao', header: 'Situação', sortValue: (d) => situacaoDaDemanda(estado, d), render: (d) => <SituacaoBadge situacao={situacaoDaDemanda(estado, d)} /> },
    { key: 'passo', header: 'Próximo passo', render: (d) => proximoPasso(estado, d) }
  ];
  const colunasPedidos: Column<Pedido>[] = [
    { key: 'num', header: 'Nº do pedido', priority: 'primary', nowrap: true, sortValue: (p) => p.num, render: (p) => <strong>{p.num}</strong> },
    { key: 'tipo', header: 'Tipo', sortValue: (p) => p.tipo, render: (p) => p.tipo },
    { key: 'item', header: 'Item', sortValue: (p) => p.item, render: (p) => <>{p.item}<Detalhe>{p.pedido}</Detalhe></> },
    { key: 'demanda', header: 'Demanda de origem', render: (p) => (p.demanda ? numeroCompleto(p.demanda) : 'Sem demanda') },
    { key: 'situacao', header: 'Situação', sortValue: (p) => p.situacao, render: (p) => <SituacaoBadge situacao={p.situacao} /> }
  ];
  const ehDemandas = lista === 'demandas';
  const opcoes = ehDemandas ? ['Rascunho', 'Com o ponto focal', 'Devolvida para ajuste', 'Aceita', 'Lançada no DFD', 'Em contratação'] : ['Pendente', 'Aprovado', 'Recusado', 'Cancelado'];

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
        <AppSelect label="Ver como a Coordenação" value={unidade} onChange={(e) => { setUnidade(e.target.value); limpar(); }} containerClassName="demandas-unidade" data-testid="demandas-unidade">
          {ESTRUTURA_SENASP.map((u) => (
            <optgroup key={u.sigla} label={`${siglaDaUnidade(u.sigla)} · ${u.nome}`}>
              {u.coordenacoes.map((c) => <option key={c.nome} value={`${u.sigla}|${c.nome}`}>{siglaDaUnidade(u.sigla)} · {c.nome}</option>)}
            </optgroup>
          ))}
        </AppSelect>
        <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          <option value="">Todas</option>
          {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
        </AppSelect>
        <ActionButton action="novo" label="Nova demanda" data-testid="demandas-nova" onClick={() => {
          const r = criarDemanda(estado, dir, coord);
          mudar(r.estado);
          setAberta({ num: r.num, editando: true });
        }} />
      </div>
      {!estado.pontosFocais[dir] && (
        <NoticeBar tone="info" testId="demandas-sem-ponto-focal">
          {siglaDaUnidade(dir)} ainda não tem ponto focal. As demandas ficam em rascunho até a CGLIC vincular um, na aba Pontos focais.
        </NoticeBar>
      )}
      <CarteiraSegmentTabs testIdPrefix="demandas-lista" ariaLabel="Minhas demandas e pedidos" active={lista} onSelect={(id) => { setLista(id); limpar(); }}
        segments={[{ id: 'demandas', label: 'Minhas demandas', count: minhas.length }, { id: 'pedidos', label: 'Meus pedidos à CGLIC', count: meus.length }]} />
      <CarteiraFilterBar key={lista} busca={busca} onChangeBusca={setBusca} testIdPrefix="demandas" hasActiveFilters={Boolean(busca || situacao)} onResetFilters={limpar}
        searchPlaceholder={ehDemandas ? 'Buscar por nº ou item...' : 'Buscar por pedido ou item...'}
        counter={ehDemandas ? carteiraCounter(demandas.length, minhas.length, Boolean(busca || situacao), 'demanda', 'demandas') : carteiraCounter(pedidos.length, meus.length, Boolean(busca || situacao), 'pedido', 'pedidos')} />
      {ehDemandas ? (
        <AdminListShell isEmpty={!demandas.length} emptyTitle={minhas.length ? 'Nenhuma demanda com esses filtros.' : 'Esta Coordenação ainda não tem demandas.'} emptyDescription={minhas.length ? 'Ajuste os filtros.' : 'Use Nova demanda para começar.'}>
          <DataTable<Demanda> className="data-table-container--flush" testId="demandas-tabela" data={demandas} keyExtractor={(d) => d.num} columns={colunasDemandas}
            rowOpen={(d) => () => setAberta({ num: d.num, editando: false })}
            rowActions={(d) => podeEditar(d)
              ? <ActionButton action="editar" size="sm" label={d.situacao === 'Devolvida' ? 'Ajustar' : 'Editar'} aria-label={`Editar a demanda ${d.num}`} onClick={() => setAberta({ num: d.num, editando: true })} />
              : <ActionButton action="verDetalhes" size="sm" aria-label={`Ver a demanda ${d.num}`} onClick={() => setAberta({ num: d.num, editando: false })} />} />
        </AdminListShell>
      ) : (
        <AdminListShell isEmpty={!pedidos.length} emptyTitle={meus.length ? 'Nenhum pedido com esses filtros.' : 'Esta Coordenação ainda não fez pedidos.'} emptyDescription={meus.length ? 'Ajuste os filtros.' : 'Eles nascem no cadastro do item, quando falta área, finalidade, orientação ou código.'}>
          <DataTable<Pedido> className="data-table-container--flush" testId="demandas-pedidos-tabela" data={pedidos} keyExtractor={(p) => p.num} columns={colunasPedidos}
            rowOpen={(p) => () => setPedidoAberto(p.num)}
            rowActions={(p) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver o pedido ${p.num}`} onClick={() => setPedidoAberto(p.num)} />} />
        </AdminListShell>
      )}
      {pedido && <PedidoModal pedido={pedido} onClose={() => setPedidoAberto(null)} />}
    </>
  );
};
