import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, SummaryBar, useConfirmDialog, useToast, type Column } from '../../../design-system';
import { copiar } from '../../../utils/copiarQuadro';
import { formatCurrency } from '../../../utils/format';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { plural } from '../pcaTriagem';
import { colunasDoItem } from './colunasDoItem';
import { ESTRUTURA_SENASP } from './estruturaSenasp';
import {
  aceitarDemanda, acharItem, alterarDfd, ANO_DO_PCA, criarDfd, desfazerDfd, devolverDemanda, impedimentoDaReabertura, incluirNoDfd, itensSemDfd, justificativaPadrao, mesBR, numeroCompleto, pacoteDoDfd,
  reabrirDfd, registrarDfd, semAcento, siglaDaUnidade, situacaoDaDemanda, situacaoDoDfd, type Demanda, type Dfd, type ItemComOrigem, type LinhaDoPacote
} from './demandasEstado';
import { linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe, Historico, SituacaoBadge, type VisaoProps } from './demandasUi';

type Etapa = 'recebidas' | 'montar' | 'dfds' | 'conferencia';
const nomeDoDfd = (d: Dfd) => (d.numero ? `DFD ${d.numero}` : 'DFD em montagem');
const lista = (nomes: string[]) => [...new Set(nomes)].join(', ');

/** Tela do ponto focal: receber, montar os DFDs, registrar o lançamento no PGC e conferir com a carga. */
export const DemandasDaDiretoria: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const comPontoFocal = ESTRUTURA_SENASP.filter((u) => estado.pontosFocais[u.sigla]);
  const [escolhida, setDir] = useState('DFNSP');
  const dir = estado.pontosFocais[escolhida] ? escolhida : comPontoFocal[0]?.sigla ?? '';
  const [etapa, setEtapa] = useState<Etapa>('recebidas');
  const [coord, setCoord] = useState('');
  const [situacao, setSituacao] = useState('');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [dfdAberto, setDfdAberto] = useState<string | null>(null);

  if (!dir) return <NoticeBar tone="info">Nenhuma Diretoria tem ponto focal. A CGLIC vincula um na aba Pontos focais.</NoticeBar>;

  const unidade = ESTRUTURA_SENASP.find((u) => u.sigla === dir);
  const recebidas = estado.demandas.filter((d) => d.dir === dir && d.situacao !== 'Rascunho');
  const { prontos, semCodigo } = itensSemDfd(estado, dir);
  const dfds = estado.dfds.filter((d) => d.dir === dir).reverse();
  const semEnvio = (unidade?.coordenacoes ?? []).filter((c) => !recebidas.some((d) => d.coord === c.nome));
  const q = semAcento(busca);
  const demandas = recebidas.filter((d) => (!coord || d.coord === coord) && (!situacao || situacaoDaDemanda(estado, d) === situacao) && (!q || semAcento(`${numeroCompleto(d.num)} ${d.coord} ${d.itens.map((i) => i.pdm).join(' ')}`).includes(q)));
  const dfdsFiltrados = dfds.filter((d) => (!situacao || situacaoDoDfd(estado, d) === situacao) && (!q || semAcento(`${d.numero} ${d.itens.map((i) => { const a = acharItem(estado, i); return `${a?.item.pdm} ${a?.demanda.num}`; }).join(' ')}`).includes(q)));
  const demanda = recebidas.find((d) => d.num === aberta);
  const dfd = dfds.find((d) => d.id === dfdAberto);
  const temFiltro = Boolean(busca || coord || situacao);
  const limpar = () => { setBusca(''); setCoord(''); setSituacao(''); };
  const ir = (e: Etapa) => { setEtapa(e); limpar(); };

  const colunas: Column<Demanda>[] = [
    { key: 'num', header: 'Nº da demanda', priority: 'primary', nowrap: true, sortValue: (d) => d.num, render: (d) => <strong>{numeroCompleto(d.num)}</strong> },
    { key: 'coord', header: 'Coordenação', sortValue: (d) => d.coord, render: (d) => d.coord },
    { key: 'itens', header: 'Itens', sortValue: (d) => d.itens.length, render: (d) => <>{d.itens.length}<Detalhe>{lista(d.itens.map((i) => i.pdm))}</Detalhe></> },
    { key: 'avisos', header: 'Avisos', render: (d) => lista(d.itens.flatMap((i) => (i.aviso ? [`${i.codigo}: ${i.aviso}`] : []))) || '—' },
    { key: 'sit', header: 'Situação', sortValue: (d) => situacaoDaDemanda(estado, d), render: (d) => <SituacaoBadge situacao={situacaoDaDemanda(estado, d)} /> }
  ];
  const colunasDfd: Column<Dfd>[] = [
    { key: 'num', header: 'Nº no PGC', priority: 'primary', nowrap: true, sortValue: (d) => d.numero, render: (d) => <strong>{d.numero || 'Em montagem'}</strong> },
    { key: 'itens', header: 'Conteúdo', render: (d) => <>{lista(d.itens.map((i) => acharItem(estado, i)?.item.pdm ?? ''))}<Detalhe>{plural(pacoteDoDfd(estado, d).length, 'item', 'itens')}</Detalhe></> },
    { key: 'valor', header: 'Valor', align: 'right', nowrap: true, sortValue: (d) => pacoteDoDfd(estado, d).reduce((t, l) => t + l.total, 0), render: (d) => formatCurrency(pacoteDoDfd(estado, d).reduce((t, l) => t + l.total, 0)) },
    { key: 'origens', header: 'Demandas', render: (d) => lista(d.itens.map((i) => acharItem(estado, i)?.demanda.num ?? '')) },
    { key: 'sit', header: 'Situação', sortValue: (d) => situacaoDoDfd(estado, d), render: (d) => <SituacaoBadge situacao={situacaoDoDfd(estado, d)} /> }
  ];

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
        <AppSelect label="Ver como o ponto focal da" value={dir} onChange={(e) => { setDir(e.target.value); limpar(); setMarcados([]); }} data-testid="demandas-diretoria">
          {comPontoFocal.map((u) => <option key={u.sigla} value={u.sigla}>{siglaDaUnidade(u.sigla)} · {u.nome}</option>)}
        </AppSelect>
      </div>
      <SummaryBar testId="demandas-diretoria-resumo" items={[
        { label: 'Para analisar', value: String(recebidas.filter((d) => d.situacao === 'Enviada').length), unit: '' },
        { label: 'Itens aceitos sem DFD', value: String(prontos.length + semCodigo.length), unit: '' },
        { label: 'DFDs a lançar no PGC', value: String(dfds.filter((d) => !d.registrado).length), unit: '' },
        { label: 'Coordenações sem envio', value: String(semEnvio.length), unit: '' }
      ]} />
      <CarteiraSegmentTabs<Etapa> testIdPrefix="demandas-etapa" ariaLabel="Etapas do ponto focal" active={etapa} onSelect={ir} segments={[
        { id: 'recebidas', label: 'Recebidas', count: recebidas.length }, { id: 'montar', label: 'Montar DFDs', count: prontos.length }, { id: 'dfds', label: 'DFDs', count: dfds.length }, { id: 'conferencia', label: 'Conferência com o PGC' }
      ]} />

      {(etapa === 'recebidas' || etapa === 'dfds') && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            {etapa === 'recebidas' && (
              <AppSelect label="Coordenação" value={coord} onChange={(e) => setCoord(e.target.value)}>
                <option value="">Todas</option>
                {unidade?.coordenacoes.map((c) => <option key={c.nome} value={c.nome}>{c.nome}</option>)}
              </AppSelect>
            )}
            <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              {(etapa === 'recebidas' ? ['Com o ponto focal', 'Devolvida para ajuste', 'Aceita', 'Lançada no DFD', 'Em contratação'] : ['A lançar', 'Reaberto', 'Lançado no PGC', 'Confirmado pela carga', 'Diferente na carga']).map((o) => <option key={o} value={o}>{o}</option>)}
            </AppSelect>
          </div>
          <CarteiraFilterBar key={etapa} busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={limpar} testIdPrefix="demandas-pf" searchPlaceholder="Buscar por nº, item ou demanda..."
            counter={etapa === 'recebidas' ? carteiraCounter(demandas.length, recebidas.length, temFiltro, 'demanda', 'demandas') : carteiraCounter(dfdsFiltrados.length, dfds.length, temFiltro, 'DFD', 'DFDs')} />
        </>
      )}
      {etapa === 'recebidas' && (
        <AdminListShell isEmpty={!demandas.length} emptyTitle={recebidas.length ? 'Nenhuma demanda com esses filtros.' : 'Nenhuma demanda recebida.'}>
          <DataTable<Demanda> className="data-table-container--flush" testId="demandas-recebidas" data={demandas} keyExtractor={(d) => d.num} columns={colunas} rowOpen={(d) => () => setAberta(d.num)}
            rowActions={(d) => <ActionButton action={d.situacao === 'Enviada' ? 'conferir' : 'verDetalhes'} size="sm" aria-label={`Abrir a demanda ${d.num}`} onClick={() => setAberta(d.num)} />} />
        </AdminListShell>
      )}
      {etapa === 'montar' && (
        <MontarDfds prontos={prontos} semCodigo={semCodigo} marcados={marcados} setMarcados={setMarcados} abertos={dfds.filter((d) => !d.registrado)}
          onCriar={(ids) => { const r = criarDfd(estado, dir, ids); mudar(r.estado); setMarcados([]); ir('dfds'); setDfdAberto(r.id); }}
          onIncluir={(id, ids) => { mudar(incluirNoDfd(estado, id, ids)); setMarcados([]); ir('dfds'); setDfdAberto(id); }} />
      )}
      {etapa === 'dfds' && (
        <AdminListShell isEmpty={!dfdsFiltrados.length} emptyTitle={dfds.length ? 'Nenhum DFD com esses filtros.' : 'Nenhum DFD montado.'}>
          <DataTable<Dfd> className="data-table-container--flush" testId="demandas-dfds" data={dfdsFiltrados} keyExtractor={(d) => d.id} columns={colunasDfd} rowOpen={(d) => () => setDfdAberto(d.id)}
            rowActions={(d) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver o ${nomeDoDfd(d)}`} onClick={() => setDfdAberto(d.id)} />} />
        </AdminListShell>
      )}
      {etapa === 'conferencia' && <Conferencia estado={estado} mudar={mudar} dfds={dfds.filter((d) => d.registrado)} />}

      {demanda && <DemandaRecebidaModal estado={estado} mudar={mudar} demanda={demanda} onClose={() => setAberta(null)} />}
      {dfd && <DfdModal estado={estado} mudar={mudar} dfd={dfd} onClose={() => setDfdAberto(null)} />}
    </>
  );
};

/** O ponto focal aceita ou devolve com o motivo; quem ajusta o pedido é a Coordenação (decisão 16). */
const DemandaRecebidaModal: React.FC<VisaoProps & { demanda: Demanda; onClose: () => void }> = ({ estado, mudar, demanda: d, onClose }) => {
  const [motivo, setMotivo] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const devolver = () => {
    if (!motivo?.trim()) { setErro('Escreva o que a Coordenação precisa ajustar.'); return; }
    mudar(devolverDemanda(estado, d.num, motivo));
    onClose();
  };
  return (
    <Modal isOpen onClose={onClose} size="xl" title={`Demanda ${numeroCompleto(d.num)}`} subtitle={d.coord} testId="demandas-recebida-janela"
      footer={d.situacao !== 'Enviada' ? <ActionButton action="fechar" onClick={onClose} /> : motivo === null
        ? <><AppButton variant="outline" onClick={() => setMotivo('')} data-testid="demandas-devolver">Devolver à Coordenação</AppButton><AppButton onClick={() => { mudar(aceitarDemanda(estado, d.num)); onClose(); }} data-testid="demandas-aceitar">Aceitar a demanda</AppButton></>
        : <><ActionButton action="cancelar" onClick={() => { setMotivo(null); setErro(''); }} /><AppButton onClick={devolver}>Confirmar devolução</AppButton></>}>
      <div style={pilha}>
        <div><SituacaoBadge situacao={situacaoDaDemanda(estado, d)} /></div>
        <Dados pares={[['Cadastro', d.porta === 'politica' ? `Por política: ${d.politica.nome}` : 'Por item'], ['Justificativa', d.justificativa], ...(d.ajuste ? [['Ajuste pedido', d.ajuste] as [string, string]] : [])]} />
        <DataTable testId="demandas-recebida-itens" data={d.itens} keyExtractor={(i) => i.id} columns={colunasDoItem()} />
        <Historico eventos={d.historico} />
        {motivo !== null && <AppTextarea label="O que a Coordenação precisa ajustar?" rows={3} value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(''); }} error={erro} data-testid="demandas-motivo" />}
      </div>
    </Modal>
  );
};

interface MontarProps {
  prontos: ItemComOrigem[]; semCodigo: ItemComOrigem[]; marcados: string[]; setMarcados: (ids: string[]) => void; abertos: Dfd[];
  onCriar: (ids: string[]) => void; onIncluir: (dfd: string, ids: string[]) => void;
}

/** O agrupamento é livre; o sistema só sugere juntar o mesmo item com a mesma finalidade. */
const MontarDfds: React.FC<MontarProps> = ({ prontos, semCodigo, marcados, setMarcados, abertos, onCriar, onIncluir }) => {
  const [destino, setDestino] = useState('');
  const grupos = new Map<string, ItemComOrigem[]>();
  for (const x of prontos) {
    const chave = `${x.item.pdm} · ${x.item.finalidade}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), x]);
  }
  const validos = marcados.filter((id) => prontos.some((x) => x.item.id === id));
  const marcar = (ids: string[], sim: boolean) => setMarcados(sim ? [...new Set([...validos, ...ids])] : validos.filter((id) => !ids.includes(id)));
  return (
    <>
      <p style={texto}>Marque os itens aceitos e crie o DFD. O agrupamento é livre; o sistema sugere juntar o mesmo item com a mesma finalidade.</p>
      {semCodigo.length > 0 && <NoticeBar tone="warning">{plural(semCodigo.length, 'item aceito espera', 'itens aceitos esperam')} o código do catálogo e só entra em DFD depois da resposta da CGLIC: {lista(semCodigo.map((x) => x.item.pdm))}.</NoticeBar>}
      {!prontos.length && <NoticeBar tone="success">Todos os itens aceitos com código já estão em algum DFD.</NoticeBar>}
      {[...grupos].map(([titulo, itens]) => {
        const ids = itens.map((x) => x.item.id);
        const todos = ids.every((id) => validos.includes(id));
        const coords = new Set(itens.map((x) => x.demanda.coord)).size;
        return (
          <Bloco key={titulo} titulo={titulo} subtitulo={`${plural(itens.length, 'item', 'itens')} de ${plural(coords, 'Coordenação', 'Coordenações')}${coords > 1 ? ' · sugestão: mesmo DFD' : ''}`}
            acoes={<AppButton size="sm" variant="outline" onClick={() => marcar(ids, !todos)}>{todos ? 'Desmarcar o grupo' : 'Marcar o grupo'}</AppButton>}>
            {itens.map(({ item, demanda }) => (
              <label key={item.id} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={validos.includes(item.id)} onChange={(e) => marcar([item.id], e.target.checked)} style={{ marginTop: '0.2rem' }} />
                <span><strong>{item.codigo}</strong> · {item.descricao} · <strong>{item.quantidade} UN</strong><Detalhe>{demanda.coord} · {numeroCompleto(demanda.num)}</Detalhe></span>
              </label>
            ))}
          </Bloco>
        );
      })}
      {prontos.length > 0 && (
        <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
          <AppButton disabled={!validos.length} onClick={() => onCriar(validos)} data-testid="demandas-criar-dfd">{validos.length ? `Criar DFD com ${plural(validos.length, 'item', 'itens')}` : 'Criar DFD'}</AppButton>
          {abertos.length > 0 && validos.length > 0 && (
            <>
              <AppSelect label="Ou incluir em um DFD não lançado" value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Escolha o DFD</option>
                {abertos.map((d, i) => <option key={d.id} value={d.id}>{d.numero ? nomeDoDfd(d) : `DFD em montagem ${i + 1} (${plural(d.itens.length, 'item', 'itens')})`}</option>)}
              </AppSelect>
              <ActionButton action="adicionar" label="Incluir" disabled={!destino} onClick={() => onIncluir(destino, validos)} />
            </>
          )}
        </div>
      )}
    </>
  );
};

const DfdModal: React.FC<VisaoProps & { dfd: Dfd; onClose: () => void }> = ({ estado, mudar, dfd: d, onClose }) => {
  const confirm = useConfirmDialog();
  const toast = useToast();
  const [erro, setErro] = useState('');
  const pacote = pacoteDoDfd(estado, d);
  const total = pacote.reduce((t, l) => t + l.total, 0);
  const itens = d.itens.flatMap((id) => acharItem(estado, id) ?? []);
  const justificativa = d.justificativa ?? justificativaPadrao(estado, d);
  const trava = d.registrado ? impedimentoDaReabertura(estado, d) : '';
  const divisao = (l: LinhaDoPacote) => (l.porFinalidade.length > 1 ? `${l.quantidade} UN: ${l.porFinalidade.map(([f, n]) => `${n} para ${f}`).join(', ')}` : '');
  const copiarPacote = async () => {
    const linhas = pacote.map((l) => `${l.tipo} ${l.numero} | ${l.codigo} | ${l.descricao}${divisao(l) ? ` (${divisao(l)})` : ''} | ${l.quantidade} UN | ${formatCurrency(l.media)} | ${formatCurrency(l.total)}`);
    try {
      await copiar(null, [...linhas, `Valor estimado: ${formatCurrency(total)}`, '', 'Justificativa:', justificativa].join('\n'));
      toast.success('Pacote copiado.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível copiar.');
    }
  };
  const colunas: Column<LinhaDoPacote>[] = [
    { key: 'num', header: 'Nº do item', render: (l) => d.registrado ? l.numero : (
      <AppInput aria-label={`Número do item ${l.codigo} no DFD`} value={l.numero} style={{ width: '4rem' }} onChange={(e) => mudar(alterarDfd(estado, d.id, { numeros: { ...d.numeros, [`${l.tipo}|${l.codigo}`]: e.target.value } }))} />
    ) },
    { key: 'codigo', header: 'Código', priority: 'primary', render: (l) => <strong>{l.codigo}</strong> },
    { key: 'desc', header: 'Descrição', render: (l) => {
      const dif = l.menor ? Math.round(((l.maior - l.menor) / l.menor) * 100) : 0;
      return <>{l.descricao}{divisao(l) && <Detalhe>{divisao(l)}</Detalhe>}{l.maior > l.menor && <Detalhe>Estimativas de {formatCurrency(l.menor)} a {formatCurrency(l.maior)}{dif ? ` (${dif}% de diferença)` : ''}</Detalhe>}</>;
    } },
    { key: 'qtd', header: 'Qtd', align: 'right', render: (l) => l.quantidade },
    { key: 'media', header: 'Valor unit. (média)', align: 'right', nowrap: true, render: (l) => formatCurrency(l.media) },
    { key: 'total', header: 'Valor total', align: 'right', nowrap: true, render: (l) => formatCurrency(l.total) },
    { key: 'origens', header: 'Demandas', render: (l) => l.origens.join(', ') }
  ];
  const ordem = { Baixa: 1, Média: 2, Alta: 3 };
  return (
    <Modal isOpen onClose={onClose} size="xl" title={nomeDoDfd(d)} subtitle={`Pacote para o PGC · ${siglaDaUnidade(d.dir)}`} testId="demandas-dfd-janela"
      footer={<>
        <ActionButton action="copiar" label="Copiar pacote" onClick={() => void copiarPacote()} />
        {d.registrado
          ? <AppButton variant="outline" disabled={Boolean(trava)} onClick={() => mudar(reabrirDfd(estado, d.id))}>Reabrir DFD</AppButton>
          : <>
            <ActionButton action="descartar" label="Desfazer DFD" onClick={async () => {
              if (!(await confirm({ title: 'Desfazer este DFD?', message: 'Os itens voltam para Montar DFDs.', confirmLabel: 'Desfazer', tone: 'danger' }))) return;
              mudar(desfazerDfd(estado, d.id));
              onClose();
            }} />
            <AppButton onClick={() => { const r = registrarDfd(estado, d.id); setErro(r.erro ?? ''); mudar(r.estado); }} data-testid="demandas-registrar-dfd">Registrar lançamento</AppButton>
          </>}
      </>}>
      <div style={pilha}>
        <div><SituacaoBadge situacao={situacaoDoDfd(estado, d)} /></div>
        <Dados pares={[
          ['Conclusão desejada (a mais cedo)', mesBR(itens.map((x) => x.item.mes).sort()[0] ?? '')],
          ['Prioridade (a maior)', itens.map((x) => x.item.prioridade).sort((a, b) => ordem[b] - ordem[a])[0] ?? '—'],
          ['Valor estimado', formatCurrency(total)]
        ]} />
        {(['Material', 'Serviço'] as const).filter((t) => pacote.some((l) => l.tipo === t)).map((t) => (
          <div key={t}>
            <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.9rem' }}>{t === 'Material' ? 'Materiais (CATMAT)' : 'Serviços (CATSER)'} · numeração própria</h3>
            <DataTable<LinhaDoPacote> testId={`demandas-pacote-${t}`} data={pacote.filter((l) => l.tipo === t)} keyExtractor={(l) => l.codigo} columns={colunas} />
          </div>
        ))}
        <AppTextarea label="Justificativa para o DFD" hint="Começa com as justificativas das demandas; resuma antes de copiar para o PGC." rows={4} value={justificativa} readOnly={d.registrado} onChange={(e) => mudar(alterarDfd(estado, d.id, { justificativa: e.target.value }))} />
        <AppInput label="Nº do DFD no PGC" placeholder="Ex.: 147/2027" value={d.numero} readOnly={d.registrado} error={erro} onChange={(e) => { setErro(''); mudar(alterarDfd(estado, d.id, { numero: e.target.value })); }} data-testid="demandas-numero-dfd" />
        {d.registrado && <p style={texto}>{trava || 'Pode ser reaberto até a publicação do PCA.'}</p>}
      </div>
    </Modal>
  );
};

/** O que foi registrado aqui contra o que a carga do CSV do PGC trouxe. */
const Conferencia: React.FC<VisaoProps & { dfds: Dfd[] }> = ({ estado, mudar, dfds }) => {
  const aguardando = dfds.filter((d) => !d.carga);
  return (
    <>
      <NoticeBar tone={estado.pcaPublicado ? 'success' : 'info'} action={<AppButton size="sm" variant="outline" onClick={() => mudar({ ...estado, pcaPublicado: !estado.pcaPublicado })}>{estado.pcaPublicado ? 'Voltar à elaboração' : 'Simular a publicação'}</AppButton>}>
        {estado.pcaPublicado ? `PCA ${ANO_DO_PCA} publicado (simulação): os DFDs não podem mais ser reabertos.` : `PCA ${ANO_DO_PCA} em elaboração: os DFDs lançados podem ser reabertos.`}
      </NoticeBar>
      {!dfds.length && <p style={texto}>Nenhum DFD registrado.</p>}
      {dfds.filter((d) => d.carga).map((d) => (
        <Bloco key={d.id} titulo={nomeDoDfd(d)} subtitulo="Conferido na última carga do CSV">
          <DataTable<LinhaDoPacote> testId={`demandas-conferencia-${d.id}`} data={pacoteDoDfd(estado, d)} keyExtractor={(l) => l.tipo + l.codigo} columns={[
            { key: 'codigo', header: 'Código', priority: 'primary', render: (l) => <><strong>{l.codigo}</strong><Detalhe>{l.descricao}</Detalhe></> },
            { key: 'aqui', header: 'Registrado aqui', align: 'right', render: (l) => l.quantidade },
            { key: 'pgc', header: 'No PGC', align: 'right', render: (l) => d.carga?.[l.codigo] ?? '—' },
            { key: 'res', header: 'Resultado', render: (l) => (d.carga?.[l.codigo] === l.quantidade ? 'Confere' : d.carga?.[l.codigo] === undefined ? 'Não encontrado no PGC' : 'Quantidade diferente: corrija no PGC ou aqui') }
          ]} />
        </Bloco>
      ))}
      {aguardando.length > 0 && <Bloco titulo="Aguardando a próxima carga"><p style={texto}>{aguardando.map(nomeDoDfd).join(', ')}</p></Bloco>}
    </>
  );
};
