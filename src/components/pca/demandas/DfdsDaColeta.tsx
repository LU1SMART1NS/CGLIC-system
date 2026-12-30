import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, SummaryBar, useConfirmDialog, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { criarDfd, desfazerDfd, incluirNoDfd, lancarDfd, reabrirDfd, retirarDoDfd, salvarDfd, type Coleta, type DfdDaColeta, type TextoDoDfd } from '../../../services/demandasColetaService';
import { copiar } from '../../../utils/copiarQuadro';
import { formatCurrency } from '../../../utils/format';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { plural } from '../pcaTriagem';
import {
  ANO_DO_PCA, chaveDoNumero, itensSemDfd, justificativaPadrao, mesBR, numeroCompleto, pacoteDoDfd, semAcento, siglaDaUnidade, situacaoDoDfd, valorDoItem,
  type ItemComOrigem, type LinhaDoPacote
} from './demandasEstado';
import { linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe, SituacaoBadge } from './demandasUi';

type DfdComItens = DfdDaColeta & { itens: ItemComOrigem[]; valor: number };
const nomeDoDfd = (d: DfdDaColeta) => (d.numero ? `DFD ${d.numero}` : 'DFD em montagem');
const lista = (nomes: string[]) => [...new Set(nomes)].join(', ');

/**
 * Os DFDs da coleta (migration 367). O Requisitante monta com os itens aceitos, copia o pacote para o PGC e registra o nº; a
 * CGLIC consulta os de todas as unidades. O sistema não grava no PGC.
 */
export const DfdsDaColeta: React.FC<{ coleta: Coleta }> = ({ coleta }) => {
  const minha = coleta.pontoFocalDe;
  const [etapa, setEtapa] = useState<'montar' | 'dfds'>(minha ? 'montar' : 'dfds');
  const [unidade, setUnidade] = useState('');
  const [situacao, setSituacao] = useState('');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  const todos = coleta.demandas.flatMap((demanda) => demanda.itens.map((item) => ({ item, demanda })));
  const dfds: DfdComItens[] = coleta.dfds.map((d) => {
    const itens = todos.filter((x) => x.item.dfd === d.id);
    return { ...d, itens, valor: itens.reduce((t, x) => t + valorDoItem(x.item), 0) };
  });
  const { prontos, esperando } = itensSemDfd(coleta.demandas.filter((d) => !minha || d.dirId === minha));
  const q = semAcento(busca);
  const filtrados = dfds.filter((d) => (!unidade || d.dir === unidade) && (!situacao || situacaoDoDfd(d) === situacao)
    && (!q || semAcento(`${d.numero} ${d.itens.map((x) => `${x.item.pdm} ${x.item.codigo} ${x.demanda.num}`).join(' ')}`).includes(q)));
  const temFiltro = Boolean(unidade || situacao || busca);
  const limpar = () => { setUnidade(''); setSituacao(''); setBusca(''); };
  const dfd = dfds.find((d) => d.id === aberto);
  const unidades = [...new Set(dfds.map((d) => d.dir))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const colunas: Column<DfdComItens>[] = [
    { key: 'num', header: 'Nº no PGC', priority: 'primary', nowrap: true, sortValue: (d) => d.numero, render: (d) => <strong>{d.numero || 'Em montagem'}</strong> },
    ...(unidades.length > 1 ? [{ key: 'dir', header: 'Unidade requisitante', sortValue: (d: DfdComItens) => d.dir, render: (d: DfdComItens) => siglaDaUnidade(d.dir) }] : []),
    { key: 'itens', header: 'Conteúdo', render: (d) => <>{lista(d.itens.map((x) => x.item.pdm))}<Detalhe>{plural(new Set(d.itens.map((x) => chaveDoNumero(x.item))).size, 'código', 'códigos')}</Detalhe></> },
    { key: 'valor', header: 'Valor', align: 'right', nowrap: true, sortValue: (d) => d.valor, render: (d) => formatCurrency(d.valor) },
    { key: 'origens', header: 'Demandas', render: (d) => lista(d.itens.map((x) => x.demanda.num)) },
    { key: 'sit', header: 'Situação', sortValue: situacaoDoDfd, render: (d) => <SituacaoBadge situacao={situacaoDoDfd(d)} /> }
  ];

  return (
    <>
      <SummaryBar testId="demandas-dfds-resumo" items={[
        { label: 'Itens prontos para o DFD', value: String(prontos.length), unit: '' },
        { label: 'Itens que esperam a CGLIC', value: String(esperando.length), unit: '' },
        { label: 'DFDs a lançar no PGC', value: String(dfds.filter((d) => !d.registrado).length), unit: '' },
        { label: 'DFDs lançados', value: String(dfds.filter((d) => d.registrado).length), unit: '' }
      ]} />
      {minha && (
        <CarteiraSegmentTabs testIdPrefix="demandas-etapa" ariaLabel="Etapas do DFD" active={etapa} onSelect={(e) => { setEtapa(e); limpar(); }}
          segments={[{ id: 'montar', label: 'Montar DFDs', count: prontos.length }, { id: 'dfds', label: 'DFDs', count: dfds.length }]} />
      )}
      {minha && etapa === 'montar' ? (
        <MontarDfds prontos={prontos} esperando={esperando} abertos={dfds.filter((d) => !d.registrado && d.unidadeId === minha)} onPronto={(id) => { setEtapa('dfds'); setAberto(id); }} />
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            {unidades.length > 1 && (
              <AppSelect label="Unidade requisitante" value={unidade} onChange={(e) => setUnidade(e.target.value)}>
                <option value="">Todas</option>
                {unidades.map((u) => <option key={u} value={u}>{siglaDaUnidade(u)}</option>)}
              </AppSelect>
            )}
            <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              {['A lançar', 'Reaberto', 'Lançado no PGC'].map((o) => <option key={o} value={o}>{o}</option>)}
            </AppSelect>
          </div>
          <CarteiraFilterBar busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={limpar} testIdPrefix="demandas-dfd" searchPlaceholder="Buscar por nº, item, código ou demanda..."
            counter={carteiraCounter(filtrados.length, dfds.length, temFiltro, 'DFD', 'DFDs')} />
          <AdminListShell isEmpty={!filtrados.length} emptyTitle={dfds.length ? 'Nenhum DFD com esses filtros.' : 'Nenhum DFD montado.'}
            emptyDescription={dfds.length ? 'Ajuste os filtros.' : minha ? 'Use Montar DFDs para juntar os itens aceitos.' : 'Quem monta é o Requisitante, com os itens que ele aceitou.'}>
            <DataTable<DfdComItens> className="data-table-container--flush" testId="demandas-dfds" data={filtrados} keyExtractor={(d) => d.id} columns={colunas} rowOpen={(d) => () => setAberto(d.id)}
              rowActions={(d) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver o ${nomeDoDfd(d)}`} onClick={() => setAberto(d.id)} />} />
          </AdminListShell>
        </>
      )}
      {dfd && <DfdModal key={dfd.id} dfd={dfd} meu={dfd.unidadeId === minha} pcaPublicado={coleta.pcaPublicado} onClose={() => setAberto(null)} />}
    </>
  );
};

/** O agrupamento é livre; o sistema só sugere juntar o mesmo item com a mesma finalidade (decisão 18). */
const MontarDfds: React.FC<{ prontos: ItemComOrigem[]; esperando: ItemComOrigem[]; abertos: DfdComItens[]; onPronto: (dfd: string) => void }> = ({ prontos, esperando, abertos, onPronto }) => {
  const criar = useAcaoDaColeta(criarDfd);
  const incluir = useAcaoDaColeta(incluirNoDfd);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [destino, setDestino] = useState('');
  const [erro, setErro] = useState('');
  const grupos = new Map<string, ItemComOrigem[]>();
  for (const x of prontos) {
    const chave = `${x.item.pdm} · ${x.item.finalidade}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), x]);
  }
  const validos = marcados.filter((id) => prontos.some((x) => x.item.id === id));
  const ocupado = criar.isPending || incluir.isPending;
  const alvo = abertos.some((d) => d.id === destino) ? destino : '';
  const marcar = (ids: string[], sim: boolean) => { setErro(''); setMarcados(sim ? [...new Set([...validos, ...ids])] : validos.filter((id) => !ids.includes(id))); };
  const falhou = (e: Error) => setErro(e.message);
  return (
    <>
      <p style={texto}>Marque os itens aceitos e crie o DFD. O agrupamento é livre; o sistema sugere juntar o mesmo item com a mesma finalidade.</p>
      {esperando.length > 0 && <NoticeBar tone="warning" testId="demandas-dfd-esperando">{plural(esperando.length, 'item aceito espera', 'itens aceitos esperam')} a resposta da CGLIC antes de ir para o DFD: {lista(esperando.map((x) => x.item.pdm))}.</NoticeBar>}
      {!prontos.length && <AdminListShell isEmpty emptyTitle="Nenhum item para montar DFD" emptyDescription="Os itens aparecem aqui quando você aceita a demanda deles, em Demandas recebidas.">{null}</AdminListShell>}
      {[...grupos].map(([titulo, itens]) => {
        const ids = itens.map((x) => x.item.id);
        const todos = ids.every((id) => validos.includes(id));
        const unidades = new Set(itens.map((x) => x.demanda.coord)).size;
        return (
          <Bloco key={titulo} titulo={titulo} subtitulo={`${plural(itens.length, 'item', 'itens')} de ${plural(unidades, 'unidade', 'unidades')}${itens.length > 1 ? ' · sugestão: mesmo DFD' : ''}`}
            acoes={itens.length > 1 ? <AppButton size="sm" variant="outline" onClick={() => marcar(ids, !todos)}>{todos ? 'Desmarcar o grupo' : 'Marcar o grupo'}</AppButton> : undefined}>
            {itens.map(({ item, demanda }) => (
              <label key={item.id} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={validos.includes(item.id)} onChange={(e) => marcar([item.id], e.target.checked)} style={{ marginTop: '0.2rem' }} />
                <span><strong>{item.codigo}</strong> · {item.descricao} · <strong>quantidade {item.quantidade}</strong> · {formatCurrency(valorDoItem(item))}<Detalhe>{demanda.coord} · {numeroCompleto(demanda.num)}</Detalhe></span>
              </label>
            ))}
          </Bloco>
        );
      })}
      {erro && <NoticeBar tone="danger" testId="demandas-montar-erro">{erro}</NoticeBar>}
      {prontos.length > 0 && (
        <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
          <AppButton disabled={!validos.length || ocupado} onClick={() => criar.mutate({ ano: ANO_DO_PCA, itens: validos }, { onSuccess: onPronto, onError: falhou })} data-testid="demandas-criar-dfd">
            {validos.length ? `Criar DFD com ${plural(validos.length, 'item', 'itens')}` : 'Criar DFD'}
          </AppButton>
          {abertos.length > 0 && validos.length > 0 && (
            <>
              <AppSelect label="Ou incluir em um DFD não lançado" value={alvo} onChange={(e) => setDestino(e.target.value)} data-testid="demandas-dfd-destino">
                <option value="">Escolha o DFD</option>
                {abertos.map((d) => <option key={d.id} value={d.id}>{nomeDoDfd(d)}: {lista(d.itens.map((x) => x.item.pdm))}</option>)}
              </AppSelect>
              <ActionButton action="adicionar" label="Incluir" disabled={!alvo || ocupado} onClick={() => incluir.mutate({ dfd: alvo, itens: validos }, { onSuccess: () => onPronto(alvo), onError: falhou })} data-testid="demandas-dfd-incluir" />
            </>
          )}
        </div>
      )}
    </>
  );
};

const ORDEM = { Baixa: 1, Média: 2, Alta: 3 };
const divisao = (l: LinhaDoPacote) => (l.porFinalidade.length > 1 ? l.porFinalidade.map(([f, n]) => `${n} para ${f}`).join(', ') : '');
const mesmoTexto = (a: TextoDoDfd, b: TextoDoDfd) => a.justificativa === b.justificativa
  && [...new Set([...Object.keys(a.numeros), ...Object.keys(b.numeros)])].every((c) => a.numeros[c] === b.numeros[c]);
const textoDe = (d: DfdDaColeta): TextoDoDfd => ({ justificativa: d.justificativa, numeros: d.numeros });

const DfdModal: React.FC<{ dfd: DfdComItens; meu: boolean; pcaPublicado: boolean; onClose: () => void }> = ({ dfd: d, meu, pcaPublicado, onClose }) => {
  const confirm = useConfirmDialog();
  const toast = useToast();
  const salvar = useAcaoDaColeta(salvarDfd);
  const lancar = useAcaoDaColeta(lancarDfd);
  const retirar = useAcaoDaColeta(retirarDoDfd);
  const reabrir = useAcaoDaColeta(reabrirDfd);
  const desfazer = useAcaoDaColeta(desfazerDfd);
  const [form, setForm] = useState(() => textoDe(d));
  const [base, setBase] = useState(() => ({ versao: d.versao, texto: textoDe(d) }));
  const [numero, setNumero] = useState(d.numero);
  const [erro, setErro] = useState('');

  const mudou = !mesmoTexto(form, base.texto);
  // Uma colega gravou: sem nada escrito aqui, a janela passa a mostrar o texto novo; com algo escrito, o banco recusa e avisa.
  if (d.versao > base.versao && !mudou) {
    setBase({ versao: d.versao, texto: textoDe(d) });
    setForm(textoDe(d));
  }
  const edita = meu && !d.registrado;
  const ocupado = [salvar, lancar, retirar, reabrir, desfazer].some((a) => a.isPending);
  const pacote = pacoteDoDfd(d.itens, base.texto.numeros).map((l) => ({ ...l, numero: form.numeros[chaveDoNumero(l)] ?? l.numero }));
  const justificativa = form.justificativa ?? justificativaPadrao(d.itens);

  const tentar = async (acao: () => Promise<unknown>) => {
    setErro('');
    try { await acao(); } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gravar.'); }
  };
  const aoCopiar = async () => {
    const linhas = pacote.map((l) => `${l.tipo} ${l.numero} | ${l.codigo} | ${l.descricao}${divisao(l) ? ` (${divisao(l)})` : ''} | ${l.quantidade} | ${formatCurrency(l.media)} | ${formatCurrency(l.total)}`);
    try {
      await copiar(null, ['Item | Código | Descrição | Quantidade | Valor unitário | Valor total', ...linhas, `Valor estimado: ${formatCurrency(d.valor)}`, '', 'Justificativa:', justificativa].join('\n'));
      toast.success('Pacote copiado.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível copiar.');
    }
  };
  const aoSalvar = () => tentar(async () => {
    const versao = await salvar.mutateAsync({ id: d.id, versao: base.versao, texto: form });
    setBase({ versao, texto: form });
    toast.success('DFD salvo.');
  });
  const aoLancar = () => tentar(async () => {
    await lancar.mutateAsync({ id: d.id, numero, versao: base.versao, texto: { justificativa, numeros: Object.fromEntries(pacote.map((l) => [chaveDoNumero(l), l.numero.trim()])) } });
    toast.success('Lançamento registrado.');
    onClose();
  });
  const aoRetirar = async ({ item, demanda }: ItemComOrigem) => {
    if (!(await confirm({ title: 'Retirar o item do DFD?', message: `${item.pdm}, da demanda ${demanda.num}, volta para Montar DFDs.`, confirmLabel: 'Retirar' }))) return;
    // A própria retirada muda a versão: o que está escrito aqui continua podendo ser salvo.
    await tentar(async () => { await retirar.mutateAsync({ dfd: d.id, item: item.id }); setBase((b) => ({ ...b, versao: b.versao + 1 })); });
  };
  const aoReabrir = async () => {
    if (!(await confirm({ title: `Reabrir o DFD ${d.numero}?`, message: 'Ele volta a poder ser mudado aqui. Faça a mesma mudança no PGC e registre o lançamento de novo.', confirmLabel: 'Reabrir' }))) return;
    await tentar(() => reabrir.mutateAsync(d.id));
  };
  const aoDesfazer = async () => {
    if (!(await confirm({ title: 'Desfazer este DFD?', message: `Os itens voltam para Montar DFDs.${d.numero ? ` O DFD ${d.numero} continua no PGC: exclua-o lá também.` : ''}`, confirmLabel: 'Desfazer', tone: 'danger' }))) return;
    await tentar(async () => { await desfazer.mutateAsync(d.id); toast.success('DFD desfeito.'); onClose(); });
  };
  const fechar = async () => {
    if (edita && (mudou || numero !== d.numero) && !(await confirm({ title: 'Fechar sem salvar?', message: 'O que você escreveu neste DFD ainda não foi salvo.', confirmLabel: 'Fechar sem salvar' }))) return;
    onClose();
  };

  const colunas: Column<LinhaDoPacote>[] = [
    { key: 'num', header: 'Nº do item', render: (l) => (edita ? (
      <AppInput aria-label={`Número do item ${l.codigo} no DFD`} inputMode="numeric" maxLength={4} value={l.numero} style={{ width: '4rem' }} onChange={(e) => setForm({ ...form, numeros: { ...form.numeros, [chaveDoNumero(l)]: e.target.value } })} />
    ) : l.numero) },
    { key: 'codigo', header: 'Código', priority: 'primary', render: (l) => <strong>{l.codigo}</strong> },
    { key: 'desc', header: 'Descrição', render: (l) => {
      const dif = l.menor ? Math.round(((l.maior - l.menor) / l.menor) * 100) : 0;
      return <>{l.descricao}{divisao(l) && <Detalhe>{divisao(l)}</Detalhe>}{l.maior > l.menor && <Detalhe>Estimativas de {formatCurrency(l.menor)} a {formatCurrency(l.maior)}{dif ? ` (${dif}% de diferença)` : ''}</Detalhe>}</>;
    } },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (l) => l.quantidade },
    { key: 'media', header: 'Valor unit. (média)', align: 'right', nowrap: true, render: (l) => formatCurrency(l.media) },
    { key: 'total', header: 'Valor total', align: 'right', nowrap: true, render: (l) => formatCurrency(l.total) }
  ];
  const titulo = (t: string) => <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.9rem' }}>{t}</h3>;
  return (
    <Modal isOpen onClose={() => void fechar()} size="xl" title={nomeDoDfd(d)} subtitle={`Pacote para o PGC · ${siglaDaUnidade(d.dir)}`} testId="demandas-dfd-janela"
      footer={<>
        {edita && <ActionButton action="descartar" label="Desfazer DFD" disabled={ocupado} onClick={() => void aoDesfazer()} data-testid="demandas-desfazer-dfd" />}
        <ActionButton action="copiar" label="Copiar pacote" onClick={() => void aoCopiar()} data-testid="demandas-copiar-dfd" />
        {edita && <ActionButton action="salvar" disabled={ocupado || !mudou} onClick={() => void aoSalvar()} data-testid="demandas-salvar-dfd" />}
        {edita && <AppButton disabled={ocupado} onClick={() => void aoLancar()} data-testid="demandas-registrar-dfd">Registrar lançamento</AppButton>}
        {meu && d.registrado && !pcaPublicado && <AppButton variant="outline" disabled={ocupado} onClick={() => void aoReabrir()} data-testid="demandas-reabrir-dfd">Reabrir DFD</AppButton>}
      </>}>
      <div style={pilha}>
        <div><SituacaoBadge situacao={situacaoDoDfd(d)} /></div>
        {edita && d.reaberto && <NoticeBar tone="warning">Este DFD foi reaberto. Faça a mesma mudança no PGC e registre o lançamento de novo.</NoticeBar>}
        <Dados pares={[
          ['Conclusão desejada (a mais cedo)', mesBR(d.itens.map((x) => x.item.mes).sort()[0] ?? '')],
          ['Prioridade (a maior)', d.itens.map((x) => x.item.prioridade).sort((a, b) => ORDEM[b] - ORDEM[a])[0] ?? '—'],
          ['Valor estimado', formatCurrency(d.valor)]
        ]} />
        {(['Material', 'Serviço'] as const).filter((t) => pacote.some((l) => l.tipo === t)).map((t) => (
          <div key={t}>
            {titulo(`${t === 'Material' ? 'Materiais (CATMAT)' : 'Serviços (CATSER)'} · numeração própria`)}
            <DataTable<LinhaDoPacote> testId={`demandas-pacote-${t}`} data={pacote.filter((l) => l.tipo === t)} keyExtractor={(l) => l.codigo} columns={colunas} />
          </div>
        ))}
        <div>
          {titulo('Itens de origem')}
          <DataTable<ItemComOrigem> testId="demandas-dfd-itens" data={d.itens} keyExtractor={(x) => x.item.id} columns={[
            { key: 'item', header: 'Item', priority: 'primary', render: ({ item }) => <><strong>{item.pdm}</strong><Detalhe>{item.codigo} · {item.finalidade}</Detalhe>{item.adaptacoes.length > 0 && <Detalhe>Com: {item.adaptacoes.join(', ')}</Detalhe>}{item.aviso && <Detalhe>{item.aviso}</Detalhe>}</> },
            { key: 'demanda', header: 'Demanda', render: ({ demanda }) => <>{demanda.num}<Detalhe>{demanda.coord}</Detalhe></> },
            { key: 'qtd', header: 'Quantidade', align: 'right', render: ({ item }) => item.quantidade },
            { key: 'valor', header: 'Valor', align: 'right', nowrap: true, render: ({ item }) => formatCurrency(valorDoItem(item)) }
          ]} rowActions={edita && d.itens.length > 1 ? (x) => <ActionButton action="remover" size="sm" label="Retirar" aria-label={`Retirar ${x.item.pdm} da demanda ${x.demanda.num}`} disabled={ocupado} onClick={() => void aoRetirar(x)} /> : undefined} />
        </div>
        <AppTextarea label="Justificativa para o DFD" hint={edita ? 'Começa com as justificativas das demandas; resuma antes de copiar para o PGC.' : undefined} rows={5} maxLength={20000} value={justificativa} readOnly={!edita}
          onChange={(e) => setForm({ ...form, justificativa: e.target.value })} data-testid="demandas-dfd-justificativa" />
        {edita && <AppInput label="Nº do DFD no PGC" placeholder="Ex.: 147/2027" hint="Copie o pacote, crie o DFD no PGC e informe aqui o nº que ele recebeu." maxLength={12} value={numero} onChange={(e) => { setErro(''); setNumero(e.target.value); }} data-testid="demandas-numero-dfd" />}
        {erro && <NoticeBar tone="danger" testId="demandas-dfd-erro">{erro}</NoticeBar>}
        {meu && d.registrado && <p style={texto}>{pcaPublicado ? 'O PCA foi publicado: mudanças agora só como alteração do PCA.' : 'Pode ser reaberto até a publicação do PCA.'}</p>}
      </div>
    </Modal>
  );
};
