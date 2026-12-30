import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, NoticeBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { useFinalidades } from '../../../hooks/useFinalidades';
import { aprovarComAjuste, decidirPedido, type Coleta, type PedidoDaColeta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { finalidadeEscrita, pdmDoPedido, pedeCodigo, quemPediu, semAcento, valorDoItem, type ItemDemanda, type TipoPedido } from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { EscolherNoCatalogo, type ItemDoCatalogo } from './EscolherNoCatalogo';
import { valorOuVazio } from './colunasDoItem';
import { erroDoNome } from './finalidades';
import { Bloco, Dados, Detalhe, PedidoModal, SituacaoBadge } from './demandasUi';

const NOVA = 'nova';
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
  /** Vazia: como a unidade escreveu; NOVA; ou o id de uma da tabela. */
  const [escolha, setEscolha] = useState('');
  const [nome, setNome] = useState(() => finalidadeEscrita(item?.finalidade ?? '').slice(0, 200));
  const [uso, setUso] = useState('');
  // Nulo: vale o padrão da finalidade escolhida.
  const [incluir, setIncluir] = useState<boolean | null>(null);
  const [confirmar, setConfirmar] = useState<boolean | null>(null);
  if (p.situacao !== 'Pendente') return <PedidoModal pedido={p} onClose={onClose} />;
  const ocupado = gravar.isPending || ajustar.isPending;
  const fim = (feito: string) => ({ onSuccess: () => { toast.success(`Pedido ${p.num} ${feito}.`); onClose(); }, onError: (e: Error) => setErro(e.message) });
  const recusar = () => { setErro(''); gravar.mutate({ id: p.id, aprovar: false, resposta, codigo: '' }, fim('recusado')); };
  const finalidades = tabela.data?.finalidades ?? [];
  const nova = escolha === NOVA;
  const daTabela = nova ? undefined : finalidades.find((f) => (escolha ? f.id === escolha : f.nome === item?.finalidade));
  const naTabela = nova || (Boolean(daTabela) && (incluir ?? Boolean(escolha)));
  const valeJa = confirmar ?? (nova || Boolean(daTabela?.ok));
  const comAjuste = Boolean(certo || escolha || naTabela);
  const aprovar = () => {
    setErro('');
    if (ajustando && !certo) { setErro('Escolha o item certo no catálogo ou cancele o ajuste.'); return; }
    if (!item || !comAjuste) { gravar.mutate({ id: p.id, aprovar: true, resposta, codigo }, fim('aprovado')); return; }
    const falha = nova ? erroDoNome(finalidades, nome) : '';
    if (falha) { setErro(falha); return; }
    if (!certo && !item.codigo && (naTabela || !/^\d{3,6}$/.test(codigo.trim()))) { setErro(naTabela ? 'Para incluir na tabela, escolha o código no catálogo, em Ajustar o item.' : 'Informe o código do catálogo (só números) para aprovar.'); return; }
    const novo = certo ?? { tipo: item.tipo, pdm: item.pdm, codigo: item.codigo || codigo.trim(), descricao: item.descricao, codigoPdm: pdmDoPedido(p.catalogo) };
    ajustar.mutate({ id: p.id, resposta, item: { ...novo, finalidade: nova ? nome.trim() : daTabela?.nome ?? item.finalidade }, tabela: naTabela ? { nova, uso, confirmar: valeJa } : undefined }, {
      ...fim('aprovado com o ajuste'), onSettled: () => void tabela.refetch()
    });
  };
  const largar = () => { setAjustando(false); setCerto(null); setErro(''); };
  const ordenadas = [...finalidades].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <PedidoModal pedido={p} onClose={onClose} finalidade={item && finalidadeEscrita(item.finalidade)} rodape={<><AppButton variant="outline" disabled={ocupado} onClick={recusar} data-testid="demandas-recusar">Recusar</AppButton><AppButton disabled={ocupado} onClick={aprovar} data-testid="demandas-aprovar">{comAjuste || ajustando ? 'Aprovar com o ajuste' : 'Aprovar'}</AppButton></>}>
      {item && <Dados pares={[['Descrição do item', item.descricao], ['Valor', valorOuVazio(valorDoItem(item))]]} />}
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
        </Bloco>
      )}
      {item && (
        <Bloco titulo="Finalidade" testId="demandas-ajuste-da-finalidade">
          {tabela.isError && <NoticeBar tone="danger">Não foi possível carregar as finalidades: {tabela.error.message} <AppButton variant="link" size="sm" onClick={() => void tabela.refetch()}>Tentar de novo</AppButton></NoticeBar>}
          <AppSelect label="Finalidade do item" value={escolha} disabled={!tabela.data} onChange={(e) => { setEscolha(e.target.value); setIncluir(null); setConfirmar(null); setErro(''); }} data-testid="demandas-ajuste-finalidade">
            <option value="">Manter: {finalidadeEscrita(item.finalidade)}</option>
            <option value={NOVA}>Cadastrar finalidade nova</option>
            {ordenadas.filter((f) => f.nome !== item.finalidade).map((f) => <option key={f.id} value={f.id}>{f.nome}{f.ok ? '' : ' (a revisar)'}</option>)}
          </AppSelect>
          {nova && (
            <div style={gradeDeCampos}>
              <AppInput label="Nome da finalidade" maxLength={200} value={nome} onChange={(e) => { setNome(e.target.value); setErro(''); }} data-testid="demandas-finalidade-nome" />
              <AppInput label="Para que serve (opcional)" maxLength={300} value={uso} onChange={(e) => setUso(e.target.value)} hint="Ajuda o Demandante a escolher." />
            </div>
          )}
          {daTabela && <Caixa marcada={naTabela} onMudar={setIncluir} testId="demandas-finalidade-incluir">Incluir este item na finalidade {daTabela.nome}, para a área {item.area}</Caixa>}
          {naTabela && (
            <>
              {nova && <p style={texto}>O item entra na tabela como indicado, para a área {item.area}.</p>}
              <Caixa marcada={valeJa} onMudar={setConfirmar} testId="demandas-finalidade-confirmar">Já vale para todas as unidades</Caixa>
              {!valeJa && <p style={texto}>{daTabela?.ok ? 'Atenção: a finalidade inteira fica a revisar e sai da tela das unidades até ser confirmada na aba Finalidades.' : 'Fica a revisar: as unidades só veem depois da confirmação na aba Finalidades.'}</p>}
              {valeJa && daTabela && !daTabela.ok && daTabela.itens.length > 0 && <NoticeBar tone="warning">Esta finalidade ainda está a revisar. Confirmar aqui libera também os outros itens dela ({daTabela.itens.length}).</NoticeBar>}
            </>
          )}
        </Bloco>
      )}
      {!ajustando && pedeCodigo(p.tipo) && <AppInput label="Código do catálogo (para aprovar)" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => { setCodigo(e.target.value); setErro(''); }} hint="Só o código passa para o item. Para trazer também a descrição do catálogo, use Ajustar o item." data-testid="demandas-codigo" />}
      {['Área', 'Finalidade', 'Item na tabela'].includes(p.tipo) && !naTabela && (
        <NoticeBar tone="info">{p.tipo === 'Área' || !item ? 'Aprovar responde à unidade, mas não muda a tabela. Depois de aprovar, faça a inclusão na aba Finalidades.'
          : 'Assim, aprovar só responde à unidade, e o próximo pedido deste item chega igual. Para orientar o item, escolha ou cadastre a finalidade acima.'}</NoticeBar>
      )}
      <AppTextarea label="Resposta à unidade (obrigatória para recusar)" hint={comAjuste ? 'O sistema já informa à unidade o que mudou. Se quiser, explique o motivo.' : p.demanda ? 'Se recusar, a demanda volta à unidade, para trocar ou retirar o item.' : undefined} rows={3} maxLength={2000} value={resposta} onChange={(e) => { setResposta(e.target.value); setErro(''); }} data-testid="demandas-resposta" />
      {erro && <NoticeBar tone="danger" testId="demandas-pedido-erro">{erro}</NoticeBar>}
    </PedidoModal>
  );
};

const Caixa: React.FC<{ marcada: boolean; onMudar: (sim: boolean) => void; testId: string; children: React.ReactNode }> = ({ marcada, onMudar, testId, children }) => (
  <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.85rem' }}>
    <input type="checkbox" checked={marcada} onChange={(e) => onMudar(e.target.checked)} style={{ marginTop: '0.2rem' }} data-testid={testId} />
    <span>{children}</span>
  </label>
);
