import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, NoticeBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { useFinalidades } from '../../../hooks/useFinalidades';
import { aprovarComAjuste, decidirPedido, type Coleta, type PedidoDaColeta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { pedeCodigo, quemPediu, semAcento, valorDoItem, type ItemDemanda, type TipoPedido } from './demandasEstado';
import { linhaDeBotoes, texto } from './demandasEstilos';
import { EscolherNoCatalogo, type ItemDoCatalogo } from './EscolherNoCatalogo';
import { valorOuVazio } from './colunasDoItem';
import { Bloco, Dados, Detalhe, PedidoModal, SituacaoBadge } from './demandasUi';

const TIPOS: TipoPedido[] = ['Área', 'Finalidade', 'Item na tabela', 'Código no catálogo', 'Classificar item'];

/** Os pedidos das unidades, que a CGLIC responde. */
export const PedidosDaColeta: React.FC<{ coleta: Coleta }> = ({ coleta: { pedidos, demandas } }) => {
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
      <AdminListShell isEmpty={!lista.length} emptyTitle={pedidos.length ? 'Nenhum pedido com esses filtros.' : 'Nenhum pedido das unidades.'}>
        <DataTable<PedidoDaColeta> className="data-table-container--flush" testId="demandas-pedidos-cglic" data={lista} keyExtractor={(p) => p.id} columns={colunas} rowOpen={(p) => () => setAberto(p.id)}
          rowActions={(p) => <ActionButton action={p.situacao === 'Pendente' ? 'conferir' : 'verDetalhes'} size="sm" aria-label={`Abrir o pedido ${p.num}`} onClick={() => setAberto(p.id)} />} />
      </AdminListShell>
      {pedido && <DecidirPedido key={pedido.id} pedido={pedido} item={demandas.flatMap((d) => d.itens).find((i) => i.pedido === pedido.num)} onClose={() => setAberto(null)} />}
    </>
  );
};

/** A CGLIC aprova como foi pedido, aprova com o item certo no lugar ou recusa. */
const DecidirPedido: React.FC<{ pedido: PedidoDaColeta; item?: ItemDemanda; onClose: () => void }> = ({ pedido: p, item, onClose }) => {
  const toast = useToast();
  const gravar = useAcaoDaColeta(decidirPedido);
  const ajustar = useAcaoDaColeta(aprovarComAjuste);
  const tabela = useFinalidades();
  const [resposta, setResposta] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [ajustando, setAjustando] = useState(false);
  const [certo, setCerto] = useState<ItemDoCatalogo | null>(null);
  const [finalidade, setFinalidade] = useState('');
  if (p.situacao !== 'Pendente') return <PedidoModal pedido={p} onClose={onClose} />;
  const ocupado = gravar.isPending || ajustar.isPending;
  const fim = (feito: string) => ({ onSuccess: () => { toast.success(`Pedido ${p.num} ${feito}.`); onClose(); }, onError: (e: Error) => setErro(e.message) });
  const recusar = () => { setErro(''); gravar.mutate({ id: p.id, aprovar: false, resposta, codigo: '' }, fim('recusado')); };
  const aprovar = () => {
    setErro('');
    if (!ajustando || !item) { gravar.mutate({ id: p.id, aprovar: true, resposta, codigo }, fim('aprovado')); return; }
    const novo = certo ?? (item.codigo ? item : null);
    if (!novo || (!certo && !finalidade)) { setErro('Escolha o item certo no catálogo ou a finalidade certa.'); return; }
    ajustar.mutate({ id: p.id, resposta, item: { tipo: novo.tipo, pdm: novo.pdm, codigo: novo.codigo, descricao: novo.descricao, finalidade: finalidade || item.finalidade } }, fim('aprovado com o ajuste'));
  };
  const largar = () => { setAjustando(false); setCerto(null); setFinalidade(''); setErro(''); };
  const nomes = [...new Set((tabela.data?.finalidades ?? []).map((f) => f.nome))].filter((n) => n !== item?.finalidade).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return (
    <PedidoModal pedido={p} onClose={onClose} rodape={<><AppButton variant="outline" disabled={ocupado} onClick={recusar} data-testid="demandas-recusar">Recusar</AppButton><AppButton disabled={ocupado} onClick={aprovar} data-testid="demandas-aprovar">{ajustando ? 'Aprovar com o ajuste' : 'Aprovar'}</AppButton></>}>
      {item && <Dados pares={[['Descrição do item', item.descricao], ['Finalidade', item.finalidade], ['Valor', valorOuVazio(valorDoItem(item))]]} />}
      {item && !ajustando && (
        <div style={linhaDeBotoes}>
          <ActionButton action="editar" size="sm" label="Ajustar o item" onClick={() => { setAjustando(true); setErro(''); }} data-testid="demandas-ajustar-item" />
          <span style={texto}>O item não é o certo? Troque pelo correto e aprove.</span>
        </div>
      )}
      {item && ajustando && (
        <Bloco titulo="Item certo" subtitulo="Quantidade, valor, prazo e área continuam os da unidade." acoes={<ActionButton action="cancelar" size="sm" label="Cancelar o ajuste" onClick={largar} />} testId="demandas-ajuste-do-item">
          {certo ? (
            <>
              <Dados pares={[['Item', certo.pdm], [certo.tipo === 'Serviço' ? 'CATSER' : 'CATMAT', certo.codigo], ['Descrição', certo.descricao]]} />
              <div style={linhaDeBotoes}><AppButton size="sm" variant="outline" onClick={() => setCerto(null)}>Escolher outro</AppButton></div>
            </>
          ) : <EscolherNoCatalogo inicial={p.item} catalogo={p.catalogo} atual={item.codigo} onEscolher={(x) => { setCerto(x); setErro(''); }} />}
          <AppSelect label="Finalidade" value={finalidade} onChange={(e) => { setFinalidade(e.target.value); setErro(''); }} data-testid="demandas-ajuste-finalidade">
            <option value="">Manter: {item.finalidade}</option>
            {nomes.map((n) => <option key={n} value={n}>{n}</option>)}
          </AppSelect>
        </Bloco>
      )}
      {!ajustando && pedeCodigo(p.tipo) && <AppInput label="Código do catálogo (para aprovar)" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => { setCodigo(e.target.value); setErro(''); }} hint="Só o código passa para o item. Para trazer também a descrição do catálogo, use Ajustar o item." data-testid="demandas-codigo" />}
      {['Área', 'Finalidade', 'Item na tabela'].includes(p.tipo) && <NoticeBar tone="info">Aprovar responde à unidade, mas não muda a tabela. Depois de aprovar, faça a inclusão na aba Finalidades.</NoticeBar>}
      <AppTextarea label="Resposta à unidade (obrigatória para recusar)" hint={ajustando ? 'O sistema já informa à unidade o que mudou. Se quiser, explique o motivo.' : p.demanda ? 'Se recusar, a demanda volta à unidade, para trocar ou retirar o item.' : undefined} rows={3} maxLength={2000} value={resposta} onChange={(e) => { setResposta(e.target.value); setErro(''); }} data-testid="demandas-resposta" />
      {erro && <NoticeBar tone="danger" testId="demandas-pedido-erro">{erro}</NoticeBar>}
    </PedidoModal>
  );
};
