import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, NoticeBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { decidirPedido, type Coleta, type PedidoDaColeta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { pedeCodigo, quemPediu, semAcento, type TipoPedido } from './demandasEstado';
import { Detalhe, PedidoModal, SituacaoBadge } from './demandasUi';

const TIPOS: TipoPedido[] = ['Área', 'Finalidade', 'Item na tabela', 'Código no catálogo', 'Classificar item'];

/** Os pedidos das Coordenações, que a CGLIC responde. */
export const PedidosDaColeta: React.FC<{ coleta: Coleta }> = ({ coleta: { pedidos } }) => {
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [situacao, setSituacao] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const q = semAcento(busca);
  const lista = pedidos.filter((p) => (!tipo || p.tipo === tipo) && (!situacao || p.situacao === situacao) && (!q || semAcento(`${p.num} ${p.item} ${quemPediu(p)}`).includes(q)));
  const temFiltro = Boolean(busca || situacao || tipo);
  const pedido = pedidos.find((p) => p.id === aberto);
  const colunas: Column<PedidoDaColeta>[] = [
    { key: 'num', header: 'Nº do pedido', priority: 'primary', nowrap: true, sortValue: (p) => p.num, render: (p) => <strong>{p.num}</strong> },
    { key: 'tipo', header: 'Tipo', sortValue: (p) => p.tipo, render: (p) => p.tipo },
    { key: 'item', header: 'Item', sortValue: (p) => p.item, render: (p) => <>{p.item}<Detalhe>{p.pedido}</Detalhe></> },
    { key: 'quem', header: 'Quem pediu', sortValue: quemPediu, render: quemPediu },
    { key: 'sit', header: 'Situação', sortValue: (p) => p.situacao, render: (p) => <SituacaoBadge situacao={p.situacao} /> }
  ];
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
        <AppSelect label="Tipo de pedido" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}</AppSelect>
        <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          <option value="">Todas</option>
          {['Pendente', 'Aprovado', 'Recusado', 'Cancelado'].map((o) => <option key={o} value={o}>{o}</option>)}
        </AppSelect>
      </div>
      <CarteiraFilterBar busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={() => { setBusca(''); setSituacao(''); setTipo(''); }} testIdPrefix="demandas-ped" searchPlaceholder="Buscar por pedido, item ou unidade..."
        counter={carteiraCounter(lista.length, pedidos.length, temFiltro, 'pedido', 'pedidos')} />
      <AdminListShell isEmpty={!lista.length} emptyTitle={pedidos.length ? 'Nenhum pedido com esses filtros.' : 'Nenhum pedido das Coordenações.'}>
        <DataTable<PedidoDaColeta> className="data-table-container--flush" testId="demandas-pedidos-cglic" data={lista} keyExtractor={(p) => p.id} columns={colunas} rowOpen={(p) => () => setAberto(p.id)}
          rowActions={(p) => <ActionButton action={p.situacao === 'Pendente' ? 'conferir' : 'verDetalhes'} size="sm" aria-label={`Abrir o pedido ${p.num}`} onClick={() => setAberto(p.id)} />} />
      </AdminListShell>
      {pedido && <DecidirPedido key={pedido.id} pedido={pedido} onClose={() => setAberto(null)} />}
    </>
  );
};

const DecidirPedido: React.FC<{ pedido: PedidoDaColeta; onClose: () => void }> = ({ pedido: p, onClose }) => {
  const toast = useToast();
  const gravar = useAcaoDaColeta(decidirPedido);
  const [resposta, setResposta] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  if (p.situacao !== 'Pendente') return <PedidoModal pedido={p} onClose={onClose} />;
  const decidir = (aprovar: boolean) => {
    setErro('');
    gravar.mutate({ id: p.id, aprovar, resposta, codigo }, { onSuccess: () => { toast.success(`Pedido ${p.num} ${aprovar ? 'aprovado' : 'recusado'}.`); onClose(); }, onError: (e) => setErro(e.message) });
  };
  return (
    <PedidoModal pedido={p} onClose={onClose} rodape={<><AppButton variant="outline" disabled={gravar.isPending} onClick={() => decidir(false)} data-testid="demandas-recusar">Recusar</AppButton><AppButton disabled={gravar.isPending} onClick={() => decidir(true)} data-testid="demandas-aprovar">Aprovar</AppButton></>}>
      {pedeCodigo(p.tipo) && <AppInput label="Código do catálogo (para aprovar)" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => { setCodigo(e.target.value); setErro(''); }} hint="O código passa para o item da demanda, que fica pronto para o DFD." data-testid="demandas-codigo" />}
      {['Área', 'Finalidade', 'Item na tabela'].includes(p.tipo) && <NoticeBar tone="info">Aprovar responde à Coordenação, mas não muda a tabela. Depois de aprovar, faça a inclusão na aba Finalidades.</NoticeBar>}
      <AppTextarea label="Resposta à Coordenação (obrigatória para recusar)" hint={p.demanda ? 'Se recusar, a demanda volta à Coordenação, para trocar ou retirar o item.' : undefined} rows={3} maxLength={2000} value={resposta} onChange={(e) => { setResposta(e.target.value); setErro(''); }} data-testid="demandas-resposta" />
      {erro && <NoticeBar tone="danger" testId="demandas-pedido-erro">{erro}</NoticeBar>}
    </PedidoModal>
  );
};
