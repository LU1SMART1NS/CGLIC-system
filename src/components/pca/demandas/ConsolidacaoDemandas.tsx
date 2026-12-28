import React, { useState } from 'react';
import { ActionButton, AppButton, AppDateInput, AppInput, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, SummaryBar, useConfirmDialog, type Column } from '../../../design-system';
import { formatCurrency } from '../../../utils/format';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { dataBR } from '../../../utils/pcaDetector';
import { plural } from '../pcaTriagem';
import { ESTRUTURA_SENASP } from './estruturaSenasp';
import {
  alterarContratacao, criarContratacao, decidirPedido, desfazerContratacao, itensAConsolidar, itensLancados, pedeCodigo, quemPediu, registrarContratacao, semAcento, siglaDaUnidade, situacaoDaContratacao, situacaoDaDemanda,
  sugestoesDeContratacao, valorDoItem, type Contratacao, type ItemAConsolidar, type Pedido, type TipoPedido
} from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe, PedidoModal, SituacaoBadge, type VisaoProps } from './demandasUi';

type Etapa = 'acompanhamento' | 'consolidar' | 'contratacoes' | 'pedidos';
const TIPOS: TipoPedido[] = ['Área', 'Finalidade', 'Item na tabela', 'Código no catálogo', 'Classificar item'];
const soma = (itens: ItemAConsolidar[]) => itens.reduce((t, i) => t + valorDoItem(i.item), 0);

/** Tela da CGLIC: ver todas as etapas, formar as contratações e responder aos pedidos. */
export const ConsolidacaoDemandas: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [etapa, setEtapa] = useState<Etapa>('acompanhamento');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const [tipo, setTipo] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);

  const livres = itensAConsolidar(estado);
  const lancados = itensLancados(estado);
  const q = semAcento(busca);
  const contratacoes = [...estado.contratacoes].reverse();
  const listaCon = contratacoes.filter((c) => (!situacao || situacaoDaContratacao(c) === situacao) && (!q || semAcento(`${c.numero} ${c.titulo}`).includes(q)));
  const listaPed = estado.pedidos.filter((p) => (!tipo || p.tipo === tipo) && (!situacao || p.situacao === situacao) && (!q || semAcento(`${p.num} ${p.item} ${quemPediu(p)}`).includes(q)));
  const pendentes = estado.pedidos.filter((p) => p.situacao === 'Pendente').length;
  const contratacao = estado.contratacoes.find((c) => c.id === aberta);
  const pedido = estado.pedidos.find((p) => p.num === pedidoAberto);
  const doContrato = (c: Contratacao) => lancados.filter((i) => c.itens.includes(i.id));
  const temFiltro = Boolean(busca || situacao || tipo);
  const limpar = () => { setBusca(''); setSituacao(''); setTipo(''); };
  const ir = (e: Etapa) => { setEtapa(e); limpar(); };
  const criar = (ids: string[]) => { const r = criarContratacao(estado, ids); mudar(r.estado); ir('contratacoes'); setAberta(r.id); };

  const colunasCon: Column<Contratacao>[] = [
    { key: 'num', header: 'Nº no PGC', priority: 'primary', nowrap: true, sortValue: (c) => c.numero, render: (c) => <strong>{c.registrada ? c.numero : 'A registrar'}</strong> },
    { key: 'titulo', header: 'Título', sortValue: (c) => c.titulo, render: (c) => <>{c.titulo}<Detalhe>{plural(doContrato(c).length, 'item', 'itens')} · {[...new Set(doContrato(c).map((i) => siglaDaUnidade(i.dir)))].join(', ')}</Detalhe></> },
    { key: 'valor', header: 'Valor', align: 'right', nowrap: true, sortValue: (c) => soma(doContrato(c)), render: (c) => formatCurrency(soma(doContrato(c))) },
    { key: 'prazo', header: 'ETP e TR até', nowrap: true, sortValue: (c) => c.prazo, render: (c) => (c.prazo ? dataBR(c.prazo) : '—') },
    { key: 'sit', header: 'Situação', sortValue: situacaoDaContratacao, render: (c) => <SituacaoBadge situacao={situacaoDaContratacao(c)} /> }
  ];
  const colunasPed: Column<Pedido>[] = [
    { key: 'num', header: 'Nº do pedido', priority: 'primary', nowrap: true, sortValue: (p) => p.num, render: (p) => <strong>{p.num}</strong> },
    { key: 'tipo', header: 'Tipo', sortValue: (p) => p.tipo, render: (p) => p.tipo },
    { key: 'item', header: 'Item', sortValue: (p) => p.item, render: (p) => <>{p.item}<Detalhe>{p.pedido}</Detalhe></> },
    { key: 'quem', header: 'Quem pediu', sortValue: quemPediu, render: quemPediu },
    { key: 'sit', header: 'Situação', sortValue: (p) => p.situacao, render: (p) => <SituacaoBadge situacao={p.situacao} /> }
  ];

  return (
    <>
      <SummaryBar testId="demandas-consolidacao-resumo" items={[
        { label: 'Demandas no ciclo', value: String(estado.demandas.length), unit: '' },
        { label: 'Itens em DFD a consolidar', value: String(livres.length), unit: '' },
        { label: 'Contratações formadas', value: String(estado.contratacoes.length), unit: '' },
        { label: 'Pedidos à CGLIC pendentes', value: String(pendentes), unit: '' }
      ]} />
      <CarteiraSegmentTabs<Etapa> testIdPrefix="demandas-cglic" ariaLabel="Etapas da consolidação" active={etapa} onSelect={ir} segments={[
        { id: 'acompanhamento', label: 'Acompanhamento' }, { id: 'consolidar', label: 'Consolidar', count: livres.length }, { id: 'contratacoes', label: 'Contratações', count: estado.contratacoes.length },
        { id: 'pedidos', label: 'Pedidos à CGLIC', count: estado.pedidos.length, dot: pendentes ? 'var(--color-warning-solid)' : undefined }
      ]} />

      {etapa === 'acompanhamento' && <Acompanhamento estado={estado} />}
      {etapa === 'consolidar' && <Consolidar livres={livres} sugestoes={sugestoesDeContratacao(estado)} onCriar={criar} />}
      {(etapa === 'contratacoes' || etapa === 'pedidos') && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            {etapa === 'pedidos' && <AppSelect label="Tipo de pedido" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}</AppSelect>}
            <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              {(etapa === 'pedidos' ? ['Pendente', 'Aprovado', 'Recusado', 'Cancelado'] : ['A registrar', 'Registrada no PGC', 'Confirmada pela carga']).map((o) => <option key={o} value={o}>{o}</option>)}
            </AppSelect>
          </div>
          <CarteiraFilterBar key={etapa} busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={limpar} testIdPrefix="demandas-con" searchPlaceholder={etapa === 'pedidos' ? 'Buscar por pedido, item ou unidade...' : 'Buscar por nº ou título...'}
            counter={etapa === 'pedidos' ? carteiraCounter(listaPed.length, estado.pedidos.length, temFiltro, 'pedido', 'pedidos') : carteiraCounter(listaCon.length, estado.contratacoes.length, temFiltro, 'contratação', 'contratações')} />
        </>
      )}
      {etapa === 'contratacoes' && (
        <AdminListShell isEmpty={!listaCon.length} emptyTitle="Nenhuma contratação para mostrar.">
          <DataTable<Contratacao> className="data-table-container--flush" testId="demandas-contratacoes" data={listaCon} keyExtractor={(c) => c.id} columns={colunasCon} rowOpen={(c) => () => setAberta(c.id)}
            rowActions={(c) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver a contratação ${c.titulo}`} onClick={() => setAberta(c.id)} />} />
        </AdminListShell>
      )}
      {etapa === 'pedidos' && (
        <AdminListShell isEmpty={!listaPed.length} emptyTitle="Nenhum pedido com esses filtros.">
          <DataTable<Pedido> className="data-table-container--flush" testId="demandas-pedidos-cglic" data={listaPed} keyExtractor={(p) => p.num} columns={colunasPed} rowOpen={(p) => () => setPedidoAberto(p.num)}
            rowActions={(p) => <ActionButton action={p.situacao === 'Pendente' ? 'conferir' : 'verDetalhes'} size="sm" aria-label={`Abrir o pedido ${p.num}`} onClick={() => setPedidoAberto(p.num)} />} />
        </AdminListShell>
      )}
      {contratacao && <ContratacaoModal estado={estado} mudar={mudar} contratacao={contratacao} itens={doContrato(contratacao)} onClose={() => setAberta(null)} />}
      {pedido && <DecidirPedido key={pedido.num} estado={estado} mudar={mudar} pedido={pedido} onClose={() => setPedidoAberto(null)} />}
    </>
  );
};

const Acompanhamento: React.FC<Pick<VisaoProps, 'estado'>> = ({ estado }) => {
  const linhas = ESTRUTURA_SENASP.map((u) => {
    const ds = estado.demandas.filter((d) => d.dir === u.sigla);
    const n = (s: string) => ds.filter((d) => situacaoDaDemanda(estado, d) === s).length;
    return {
      sigla: u.sigla, pf: Boolean(estado.pontosFocais[u.sigla]), envio: `${new Set(ds.filter((d) => d.situacao !== 'Rascunho').map((d) => d.coord)).size} de ${u.coordenacoes.length}`,
      rascunho: n('Rascunho'), focal: n('Com o ponto focal'), devolvida: n('Devolvida para ajuste'), aceita: n('Aceita'), dfd: n('Lançada no DFD'), contratacao: n('Em contratação'),
      direto: new Set(estado.doPgc.filter((x) => x.dir === u.sigla).map((x) => x.dfd)).size
    };
  });
  const semPf = linhas.filter((l) => !l.pf);
  const numero = (key: 'rascunho' | 'focal' | 'devolvida' | 'aceita' | 'dfd' | 'contratacao', header: string): Column<(typeof linhas)[number]> => ({ key, header, align: 'right', sortValue: (l) => l[key], render: (l) => l[key] });
  return (
    <>
      <AdminListShell>
        <DataTable className="data-table-container--flush" testId="demandas-acompanhamento" data={linhas} keyExtractor={(l) => l.sigla} columns={[
          { key: 'dir', header: 'Diretoria', priority: 'primary', render: (l) => <><strong>{siglaDaUnidade(l.sigla)}</strong>{!l.pf && <Detalhe>Sem ponto focal</Detalhe>}</> },
          { key: 'envio', header: 'Coord. com envio', align: 'right', render: (l) => l.envio },
          numero('rascunho', 'Rascunho'), numero('focal', 'Com o ponto focal'), numero('devolvida', 'Devolvidas'), numero('aceita', 'Aceitas'), numero('dfd', 'Em DFD'), numero('contratacao', 'Em contratação')
        ]} />
      </AdminListShell>
      {semPf.length > 0 && <NoticeBar tone="warning">{plural(semPf.length, 'unidade sem', 'unidades sem')} ponto focal: as demandas delas ficam em rascunho ({semPf.map((l) => siglaDaUnidade(l.sigla)).join(', ')}).</NoticeBar>}
      {linhas.some((l) => l.direto) && <NoticeBar tone="info">DFDs lançados direto no PGC, sem demanda de origem: {linhas.filter((l) => l.direto).map((l) => siglaDaUnidade(l.sigla)).join(', ')}.</NoticeBar>}
    </>
  );
};

const Consolidar: React.FC<{ livres: ItemAConsolidar[]; sugestoes: ReturnType<typeof sugestoesDeContratacao>; onCriar: (ids: string[]) => void }> = ({ livres, sugestoes, onCriar }) => {
  const confirm = useConfirmDialog();
  const [por, setPor] = useState<'finalidade' | 'pdm'>('finalidade');
  const [marcados, setMarcados] = useState<string[]>([]);
  const validos = marcados.filter((id) => livres.some((i) => i.id === id));
  const grupos = new Map<string, ItemAConsolidar[]>();
  for (const i of livres) grupos.set(i.item[por], [...(grupos.get(i.item[por]) ?? []), i]);
  const criar = async () => {
    const pdms = [...new Set(livres.filter((i) => validos.includes(i.id)).map((i) => i.item.pdm))];
    if (pdms.length > 1 && !(await confirm({ title: 'Juntar itens diferentes?', message: `Os itens marcados são de ${pdms.length} itens diferentes do catálogo: ${pdms.join(', ')}. Juntar objetos diferentes numa contratação só costuma ser exceção, como um kit.`, confirmLabel: 'Criar uma contratação só' }))) return;
    onCriar(validos);
  };
  if (!livres.length) return <NoticeBar tone="success">Todos os itens lançados já estão em alguma contratação.</NoticeBar>;
  return (
    <>
      {sugestoes.length > 0 && (
        <Bloco titulo="Sugestões do sistema" subtitulo="Cada uma vira uma contratação separada. A divisão em lotes fica para o Termo de Referência.">
          {sugestoes.map((s) => (
            <div key={s.pdm} style={{ ...linhaDeBotoes, justifyContent: 'space-between' }}>
              <p style={{ ...texto, flex: '1 1 300px' }}><strong>{s.pdm}</strong> · {plural(s.itens.length, 'item', 'itens')} · {formatCurrency(s.total)}. {s.motivo[0].toUpperCase() + s.motivo.slice(1)}.</p>
              <AppButton size="sm" variant="outline" aria-label={`Criar contratação de ${s.pdm}`} onClick={() => onCriar(s.itens)}>Criar contratação</AppButton>
            </div>
          ))}
        </Bloco>
      )}
      <CarteiraSegmentTabs testIdPrefix="demandas-agrupar" ariaLabel="Agrupar por" active={por} onSelect={setPor} segments={[{ id: 'finalidade', label: 'Por finalidade' }, { id: 'pdm', label: 'Por item do catálogo' }]} />
      {[...grupos].map(([titulo, itens]) => (
        <Bloco key={titulo} titulo={titulo} subtitulo={`${itens.reduce((t, i) => t + i.item.quantidade, 0)} UN · ${formatCurrency(soma(itens))} · ${plural(new Set(itens.map((i) => i.dir)).size, 'Diretoria', 'Diretorias')}`}>
          <DataTable<ItemAConsolidar> testId="demandas-consolidar-itens" data={itens} keyExtractor={(i) => i.id} columns={[
            { key: 'marcar', header: 'Marcar', width: '70px', render: (i) => <input type="checkbox" aria-label={`Marcar ${i.item.codigo} da ${i.dir}, DFD ${i.dfd}`} checked={validos.includes(i.id)} onChange={(e) => setMarcados(e.target.checked ? [...validos, i.id] : validos.filter((x) => x !== i.id))} /> },
            { key: 'item', header: 'Item', priority: 'primary', render: (i) => <><strong>{i.item.codigo}</strong> · {i.item.descricao}{i.aviso && <Detalhe>{i.aviso}</Detalhe>}</> },
            { key: 'origem', header: 'Diretoria e DFD', nowrap: true, render: (i) => `${siglaDaUnidade(i.dir)} · ${i.dfd}` },
            { key: 'qtd', header: 'Qtd', align: 'right', render: (i) => i.item.quantidade },
            { key: 'valor', header: 'Valor total', align: 'right', nowrap: true, render: (i) => formatCurrency(valorDoItem(i.item)) }
          ]} />
        </Bloco>
      ))}
      <div><AppButton disabled={!validos.length} onClick={() => void criar()} data-testid="demandas-criar-contratacao">{validos.length ? `Criar contratação com ${plural(validos.length, 'item', 'itens')}` : 'Criar contratação'}</AppButton></div>
    </>
  );
};

const ContratacaoModal: React.FC<VisaoProps & { contratacao: Contratacao; itens: ItemAConsolidar[]; onClose: () => void }> = ({ estado, mudar, contratacao: c, itens, onClose }) => {
  const confirm = useConfirmDialog();
  const [erro, setErro] = useState('');
  const codigos = [...new Set(itens.map((i) => i.item.codigo))].map((codigo) => itens.filter((i) => i.item.codigo === codigo));
  return (
    <Modal isOpen onClose={onClose} size="xl" title={c.registrada ? `Contratação ${c.numero}` : 'Contratação em montagem'} subtitle={c.titulo} testId="demandas-contratacao-janela"
      footer={c.registrada ? <ActionButton action="fechar" onClick={onClose} /> : <>
        <ActionButton action="descartar" label="Desfazer contratação" onClick={async () => {
          if (!(await confirm({ title: 'Desfazer esta contratação?', message: 'Os itens voltam para Consolidar.', confirmLabel: 'Desfazer', tone: 'danger' }))) return;
          mudar(desfazerContratacao(estado, c.id));
          onClose();
        }} />
        <AppButton onClick={() => { const r = registrarContratacao(estado, c.id); setErro(r.erro ?? ''); mudar(r.estado); }} data-testid="demandas-registrar-contratacao">Registrar nº do PGC</AppButton>
      </>}>
      <div style={pilha}>
        <div><SituacaoBadge situacao={situacaoDaContratacao(c)} /></div>
        <div style={gradeDeCampos}>
          <AppInput label="Título da contratação" value={c.titulo} readOnly={c.registrada} onChange={(e) => mudar(alterarContratacao(estado, c.id, { titulo: e.target.value }))} />
          <AppDateInput label="Prazo para ETP e TR" value={c.prazo} readOnly={c.registrada} onValueChange={(prazo) => mudar(alterarContratacao(estado, c.id, { prazo }))} />
          <AppInput label="Nº da contratação no PGC" placeholder="Ex.: 23/2028" value={c.numero} readOnly={c.registrada} error={erro} onChange={(e) => { setErro(''); mudar(alterarContratacao(estado, c.id, { numero: e.target.value })); }} data-testid="demandas-numero-contratacao" />
        </div>
        <Dados pares={[['Valor estimado', formatCurrency(soma(itens))], ['Diretorias', [...new Set(itens.map((i) => siglaDaUnidade(i.dir)))].join(', ')]]} />
        <DataTable<ItemAConsolidar[]> testId="demandas-contratacao-itens" data={codigos} keyExtractor={(g) => g[0].item.codigo} columns={[
          { key: 'item', header: 'Item', priority: 'primary', render: (g) => <><strong>{g[0].item.codigo}</strong> · {g[0].item.descricao}</> },
          { key: 'qtd', header: 'Qtd', align: 'right', render: (g) => g.reduce((t, i) => t + i.item.quantidade, 0) },
          { key: 'valor', header: 'Valor total', align: 'right', nowrap: true, render: (g) => formatCurrency(soma(g)) },
          { key: 'origem', header: 'De onde vem', render: (g) => [...new Set(g.map((i) => `${siglaDaUnidade(i.dir)} · ${i.dfd}`))].join(', ') }
        ]} />
        {c.registrada && <p style={texto}>As demandas de origem aparecem como Em contratação para as Coordenações e os pontos focais.</p>}
      </div>
    </Modal>
  );
};

const DecidirPedido: React.FC<VisaoProps & { pedido: Pedido; onClose: () => void }> = ({ estado, mudar, pedido: p, onClose }) => {
  const [resposta, setResposta] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  if (p.situacao !== 'Pendente') return <PedidoModal pedido={p} onClose={onClose} />;
  const decidir = (aprovar: boolean) => {
    const r = decidirPedido(estado, p.num, aprovar, resposta, codigo);
    if (r.erro) { setErro(r.erro); return; }
    mudar(r.estado);
    onClose();
  };
  return (
    <PedidoModal pedido={p} onClose={onClose} rodape={<><AppButton variant="outline" onClick={() => decidir(false)} data-testid="demandas-recusar">Recusar</AppButton><AppButton onClick={() => decidir(true)} data-testid="demandas-aprovar">Aprovar</AppButton></>}>
      {pedeCodigo(p.tipo) && <AppInput label="Código do catálogo (para aprovar)" inputMode="numeric" value={codigo} onChange={(e) => { setCodigo(e.target.value); setErro(''); }} hint="O código passa para o item da demanda, que fica pronto para o DFD." data-testid="demandas-codigo" />}
      <AppTextarea label="Resposta à Coordenação (obrigatória para recusar)" hint={p.demanda ? "Se recusar, a demanda volta à Coordenação, para trocar ou retirar o item." : undefined} rows={3} value={resposta} onChange={(e) => { setResposta(e.target.value); setErro(''); }} data-testid="demandas-resposta" />
      {erro && <NoticeBar tone="danger" testId="demandas-pedido-erro">{erro}</NoticeBar>}
    </PedidoModal>
  );
};
