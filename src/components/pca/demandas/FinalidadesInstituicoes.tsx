import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, DataTable, NoticeBar, StatusBadge, SummaryBar, useConfirmDialog, useToast, type Column } from '../../../design-system';
import { useAcaoDaTabela, useFinalidades, useMudarItens } from '../../../hooks/useFinalidades';
import { confirmarFinalidade, excluirFinalidade, excluirInstituicao, incluirInstituicao, levarItens, retirarItem, salvarFinalidade } from '../../../services/finalidadesService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { plural } from '../pcaTriagem';
import { DetalharItemModal, IncluirNaFinalidadeModal } from './FinalidadesModais';
import { semAcento } from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { Bloco, Detalhe, SituacaoBadge } from './demandasUi';
import { EM_AVALIACAO, erroDoNome, type Finalidade, type Instituicao, type ItemDaTabela, type ItemNaFinalidade, type PapelDoItem, type TabelaDeFinalidades } from './finalidades';

type Parte = 'agrupar' | 'instituicoes' | 'previa';
const PAPEIS: PapelDoItem[] = ['Indicado', 'Alternativa', 'Atenção', EM_AVALIACAO];
const chave = (f: string, i: string) => `${f}|${i}`;
interface Linha extends ItemNaFinalidade { item: ItemDaTabela }
const linhasDe = (t: TabelaDeFinalidades, f: Finalidade): Linha[] => {
  const itens = new Map(t.itens.map((i) => [i.id, i]));
  return f.itens.flatMap((i) => { const item = itens.get(i.id); return item ? [{ ...i, item }] : []; });
};
const nomeCurto = (i: ItemDaTabela) => `${i.pdm} ${i.codigo}`.trim();

/** Tabela que orienta a Coordenação: para que serve cada item e quais instituições podem pedi-lo (decisões 32 a 34 e 43). */
export const FinalidadesInstituicoes: React.FC = () => {
  const consulta = useFinalidades();
  const [parte, setParte] = useState<Parte>('agrupar');
  const t = consulta.data;
  if (!t) return <AdminListShell isLoading={consulta.isLoading} isError={consulta.isError} errorTitle="Não foi possível carregar as finalidades" errorMessage={consulta.error?.message} onRetry={() => void consulta.refetch()}>{null}</AdminListShell>;
  const todos = t.finalidades.flatMap((f) => f.itens);
  const distintos = (l: ItemNaFinalidade[]) => String(new Set(l.map((i) => i.id)).size);
  const confirmadas = t.finalidades.filter((f) => f.ok).length;
  return (
    <>
      <SummaryBar testId="demandas-finalidades-resumo" items={[
        { label: 'Itens na tabela', value: distintos(todos), unit: '' },
        { label: 'Finalidades confirmadas', value: `${confirmadas} de ${t.finalidades.length}`, unit: '' },
        { label: 'Itens sem instituição', value: distintos(todos.filter((i) => !i.inst.length)), unit: '' },
        { label: 'Itens com código em avaliação', value: distintos(todos.filter((i) => i.papel === EM_AVALIACAO)), unit: '' }
      ]} />
      {confirmadas < t.finalidades.length && (
        <NoticeBar tone={confirmadas ? 'info' : 'warning'} testId="demandas-finalidades-aviso">
          A Coordenação só vê as finalidades confirmadas. {confirmadas ? `Faltam ${t.finalidades.length - confirmadas}.` : 'Nenhuma foi confirmada ainda: confirme as que valem antes de abrir a coleta.'}
        </NoticeBar>
      )}
      <CarteiraSegmentTabs<Parte> testIdPrefix="demandas-finalidades" ariaLabel="Partes da tabela" active={parte} onSelect={setParte} segments={[
        { id: 'agrupar', label: 'Agrupar itens', count: t.finalidades.length }, { id: 'instituicoes', label: 'Instituições', count: t.instituicoes.length }, { id: 'previa', label: 'Como a Coordenação vê' }
      ]} />
      {parte === 'agrupar' && <Agrupar tabela={t} />}
      {parte === 'instituicoes' && <Instituicoes tabela={t} />}
      {parte === 'previa' && <Previa tabela={t} />}
    </>
  );
};

const Agrupar: React.FC<{ tabela: TabelaDeFinalidades }> = ({ tabela: t }) => {
  const toast = useToast();
  const criar = useAcaoDaTabela(salvarFinalidade);
  const levar = useAcaoDaTabela(levarItens);
  const [aberto, setAberto] = useState<string | null>(null);
  const [nova, setNova] = useState('');
  const [erroNova, setErroNova] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [destino, setDestino] = useState('');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const q = semAcento(busca);
  const lista = t.finalidades.filter((f) => (!situacao || (situacao === 'ok') === f.ok)
    && (!q || semAcento(`${f.nome} ${f.uso} ${linhasDe(t, f).map((l) => `${nomeCurto(l.item)} ${l.item.palavras}`).join(' ')}`).includes(q)));
  const temFiltro = Boolean(q || situacao);

  const criarFinalidade = () => {
    const erro = erroDoNome(t.finalidades, nova);
    if (erro) { setErroNova(erro); return; }
    criar.mutate({ id: null, nome: nova.trim(), uso: '' }, { onSuccess: (id) => { setNova(''); setBusca(''); setSituacao(''); setAberto(id); }, onError: (e) => setErroNova(e.message) });
  };
  const mandar = (mover: boolean) => levar.mutate(
    { itens: marcados.map((m) => { const [finalidade, item] = m.split('|'); return { finalidade, item }; }), destino, mover },
    { onSuccess: () => { toast.success(mover ? 'Itens movidos.' : 'Itens incluídos também na outra finalidade.'); setBusca(''); setSituacao(''); setAberto(destino); setMarcados([]); setDestino(''); }, onError: (e) => toast.error(e.message) }
  );
  return (
    <>
      <p style={texto}>Abra uma finalidade, marque as instituições de cada item e confirme. Mudar os itens de uma finalidade confirmada a tira da vista da Coordenação até você confirmar de novo.</p>
      <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
        <AppInput label="Nova finalidade" value={nova} error={erroNova} maxLength={200} placeholder="Ex.: Policiamento de fronteira" onChange={(e) => { setNova(e.target.value); setErroNova(''); }} data-testid="demandas-nova-finalidade" />
        <ActionButton action="adicionar" label="Criar finalidade" disabled={criar.isPending} onClick={criarFinalidade} data-testid="demandas-criar-finalidade" />
        <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="">Todas</option><option value="ok">Confirmadas</option><option value="revisar">A revisar</option></AppSelect>
      </div>
      <CarteiraFilterBar busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={() => { setBusca(''); setSituacao(''); }} testIdPrefix="demandas-fin" searchPlaceholder="Buscar por finalidade, item ou código..."
        counter={carteiraCounter(lista.length, t.finalidades.length, temFiltro, 'finalidade', 'finalidades')} />
      {marcados.length > 0 && (
        <div style={{ ...linhaDeBotoes, alignItems: 'end' }} data-testid="demandas-marcados">
          <AppSelect label={`${plural(marcados.length, 'item marcado', 'itens marcados')}: levar para`} value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Escolha a finalidade</option>
            {t.finalidades.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </AppSelect>
          <AppButton disabled={!destino || levar.isPending} onClick={() => mandar(true)}>Mover</AppButton>
          <AppButton variant="outline" disabled={!destino || levar.isPending} onClick={() => mandar(false)}>Incluir também</AppButton>
          <ActionButton action="limpar" label="Desmarcar" onClick={() => setMarcados([])} />
        </div>
      )}
      {!lista.length && <AdminListShell isEmpty emptyTitle="Nenhuma finalidade com esses filtros.">{null}</AdminListShell>}
      {lista.map((f) => (
        <BlocoDaFinalidade key={f.id} tabela={t} finalidade={f} aberto={aberto === f.id} onAbrir={() => setAberto(aberto === f.id ? null : f.id)} marcados={marcados} setMarcados={setMarcados} />
      ))}
    </>
  );
};

interface BlocoProps { tabela: TabelaDeFinalidades; finalidade: Finalidade; aberto: boolean; onAbrir: () => void; marcados: string[]; setMarcados: (m: string[]) => void }

const BlocoDaFinalidade: React.FC<BlocoProps> = ({ tabela: t, finalidade: f, aberto, onAbrir, marcados, setMarcados }) => {
  const emAvaliacao = f.itens.filter((i) => i.papel === EM_AVALIACAO).length;
  const semInst = f.itens.filter((i) => !i.inst.length).length;
  return (
    <Bloco testId={`demandas-grupo-${f.id}`} titulo={f.nome} subtitulo={[f.uso, plural(f.itens.length, 'item', 'itens'), emAvaliacao ? `${emAvaliacao} com código em avaliação` : '', semInst ? `${semInst} sem instituição` : ''].filter(Boolean).join(' · ')}
      acoes={<div style={linhaDeBotoes}><StatusBadge size="sm" label={f.ok ? 'Confirmada' : 'A revisar'} variant={f.ok ? 'success' : 'warning'} /><AppButton size="sm" variant="outline" aria-expanded={aberto} aria-label={`${aberto ? 'Recolher' : 'Abrir'} ${f.nome}`} onClick={onAbrir}>{aberto ? 'Recolher itens' : 'Ver itens'}</AppButton></div>}>
      {aberto && <ItensDaFinalidade tabela={t} finalidade={f} marcados={marcados} setMarcados={setMarcados} semOrientar={Boolean(emAvaliacao || semInst)} />}
    </Bloco>
  );
};

const ItensDaFinalidade: React.FC<Pick<BlocoProps, 'tabela' | 'finalidade' | 'marcados' | 'setMarcados'> & { semOrientar: boolean }> = ({ tabela: t, finalidade: f, marcados, setMarcados, semOrientar }) => {
  const toast = useToast();
  const confirm = useConfirmDialog();
  const falhou = (e: Error) => toast.error(e.message);
  const mudar = useMudarItens(falhou);
  const salvar = useAcaoDaTabela(salvarFinalidade);
  const confirmar = useAcaoDaTabela(confirmarFinalidade);
  const excluir = useAcaoDaTabela(excluirFinalidade);
  const retirar = useAcaoDaTabela(retirarItem);
  const [nome, setNome] = useState(f.nome);
  const [uso, setUso] = useState(f.uso);
  const [incluindo, setIncluindo] = useState(false);
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const linhas = linhasDe(t, f);
  const mudouTexto = nome.trim() !== f.nome || uso.trim() !== f.uso;
  const erro = erroDoNome(t.finalidades, nome, f.id);
  const daqui = f.itens.map((i) => chave(f.id, i.id));
  const tudo = daqui.length > 0 && daqui.every((c) => marcados.includes(c));
  const alternar = (c: string) => setMarcados(marcados.includes(c) ? marcados.filter((x) => x !== c) : [...marcados, c]);
  const naDetalhe = linhas.find((l) => l.id === detalhe);

  const pedirRetirada = async (l: Linha) => {
    if (!(await confirm({ title: 'Retirar o item?', message: `${nomeCurto(l.item)} sai da finalidade ${f.nome}. As demandas que já o usam não mudam.`, confirmLabel: 'Retirar' }))) return;
    retirar.mutate({ finalidade: f.id, item: l.id }, { onSuccess: () => setMarcados(marcados.filter((c) => c !== chave(f.id, l.id))), onError: falhou });
  };
  const colunas: Column<Linha>[] = [
    { key: 'sel', header: 'Marcar', width: '64px', render: (l) => <input type="checkbox" aria-label={`Marcar ${nomeCurto(l.item)}`} checked={marcados.includes(chave(f.id, l.id))} onChange={() => alternar(chave(f.id, l.id))} /> },
    { key: 'item', header: 'Item do catálogo', priority: 'primary', render: (l) => <><strong>{l.item.pdm}</strong> · {l.item.codigo || 'sem código'}<Detalhe>{l.item.descricao}</Detalhe>{l.item.observacao && <Detalhe>Observação: {l.item.observacao}</Detalhe>}</> },
    ...t.instituicoes.map((x): Column<Linha> => ({
      key: x.id, header: x.sigla, align: 'center', width: '56px',
      render: (l) => <input type="checkbox" title={x.nome} aria-label={`${nomeCurto(l.item)}: ${x.nome}`} checked={l.inst.includes(x.id)} onChange={(e) => mudar.mutate({ finalidade: f.id, itens: [l.id], instituicao: x.id, marcar: e.target.checked })} />
    })),
    { key: 'papel', header: 'Sugestão', width: '190px', render: (l) => (
      <AppSelect aria-label={`Sugestão para ${nomeCurto(l.item)}`} value={l.papel} onChange={(e) => mudar.mutate({ finalidade: f.id, itens: [l.id], papel: e.target.value as PapelDoItem })}>
        {PAPEIS.filter((p) => l.item.codigo || p === EM_AVALIACAO).map((p) => <option key={p} value={p}>{p}</option>)}
      </AppSelect>
    ) }
  ];
  return (
    <>
      <div style={gradeDeCampos}>
        <AppInput label="Nome da finalidade" value={nome} maxLength={200} error={erro} onChange={(e) => setNome(e.target.value)} />
        <AppInput label="Para que serve" value={uso} maxLength={300} onChange={(e) => setUso(e.target.value)} />
      </div>
      {mudouTexto && <div style={linhaDeBotoes}><ActionButton action="salvar" size="sm" label="Salvar o texto" disabled={Boolean(erro) || salvar.isPending} onClick={() => salvar.mutate({ id: f.id, nome: nome.trim(), uso: uso.trim() }, { onSuccess: () => toast.success('Finalidade salva.'), onError: falhou })} /></div>}
      <div style={linhaDeBotoes}>
        <ActionButton action="adicionar" size="sm" label="Incluir item do catálogo" onClick={() => setIncluindo(true)} data-testid="demandas-incluir-na-finalidade" />
        {linhas.length > 0 && <AppButton size="sm" variant="outline" onClick={() => setMarcados(tudo ? marcados.filter((c) => !daqui.includes(c)) : [...new Set([...marcados, ...daqui])])}>{tudo ? 'Desmarcar todos' : 'Marcar todos'}</AppButton>}
        {linhas.length > 0 && t.instituicoes.map((x) => {
          const on = f.itens.every((i) => i.inst.includes(x.id));
          return <AppButton key={x.id} size="sm" variant="outline" aria-pressed={on} title={`${x.nome} em todos os itens`} onClick={() => mudar.mutate({ finalidade: f.id, itens: f.itens.map((i) => i.id), instituicao: x.id, marcar: !on })}>{x.sigla} {on ? 'em nenhum' : 'em todos'}</AppButton>;
        })}
      </div>
      {linhas.length > 0 ? (
        <>
          <DataTable<Linha> testId={`demandas-itens-${f.id}`} data={linhas} keyExtractor={(l) => l.id} columns={colunas} rowActions={(l) => (
            <div style={linhaDeBotoes}>
              <ActionButton action="editar" size="sm" aria-label={`Editar a observação de ${nomeCurto(l.item)}`} onClick={() => setDetalhe(l.id)} />
              <ActionButton action="remover" size="sm" aria-label={`Retirar ${nomeCurto(l.item)}`} disabled={retirar.isPending} onClick={() => void pedirRetirada(l)} />
            </div>
          )} />
          <div style={linhaDeBotoes}>
            <AppButton variant={f.ok ? 'outline' : 'primary'} disabled={confirmar.isPending || mudar.isPending} data-testid={`demandas-confirmar-${f.id}`}
              onClick={() => confirmar.mutate({ id: f.id, confirmada: !f.ok }, { onSuccess: () => toast.success(f.ok ? 'Finalidade reaberta.' : 'Finalidade confirmada: a Coordenação já pode usar.'), onError: falhou })}>{f.ok ? 'Reabrir para ajustes' : 'Confirmar finalidade'}</AppButton>
            <span style={texto}>{semOrientar ? 'Itens com código em avaliação ou sem instituição não aparecem para a Coordenação.' : ''}</span>
          </div>
        </>
      ) : (
        <div style={linhaDeBotoes}>
          <span style={texto}>Nenhum item aqui. Inclua do catálogo, traga de outra finalidade ou exclua esta.</span>
          <ActionButton action="excluir" size="sm" label="Excluir finalidade" disabled={excluir.isPending} onClick={() => excluir.mutate(f.id, { onError: falhou })} />
        </div>
      )}
      {incluindo && <IncluirNaFinalidadeModal finalidade={f} itens={t.itens} onClose={() => setIncluindo(false)} />}
      {naDetalhe && <DetalharItemModal finalidade={f} item={naDetalhe.item} adaptacoes={naDetalhe.adaptacoes} onClose={() => setDetalhe(null)} />}
    </>
  );
};

const Instituicoes: React.FC<{ tabela: TabelaDeFinalidades }> = ({ tabela: t }) => {
  const toast = useToast();
  const incluir = useAcaoDaTabela(incluirInstituicao);
  const excluir = useAcaoDaTabela(excluirInstituicao);
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [erro, setErro] = useState('');
  const usos = (id: string) => new Set(t.finalidades.flatMap((f) => f.itens.filter((i) => i.inst.includes(id)).map((i) => i.id))).size;
  const acrescentar = () => {
    if (!nome.trim() || !sigla.trim()) { setErro('Escreva o nome e a sigla.'); return; }
    if (t.instituicoes.some((x) => semAcento(x.nome) === semAcento(nome) || semAcento(x.sigla) === semAcento(sigla))) { setErro('Já existe uma instituição com esse nome ou sigla.'); return; }
    incluir.mutate({ nome, sigla }, { onSuccess: () => { setNome(''); setSigla(''); }, onError: (e) => setErro(e.message) });
  };
  return (
    <>
      <p style={texto}>Cada instituição vira uma coluna nas finalidades e uma opção de área para a Coordenação. Diretorias, como a DFNSP, ficam no organograma, não aqui.</p>
      <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
        <AppInput label="Nova instituição" value={nome} error={erro} maxLength={200} placeholder="Ex.: Guardas Municipais" onChange={(e) => { setNome(e.target.value); setErro(''); }} data-testid="demandas-inst-nome" />
        <AppInput label="Sigla" value={sigla} maxLength={6} placeholder="Ex.: GM" onChange={(e) => { setSigla(e.target.value); setErro(''); }} data-testid="demandas-inst-sigla" />
        <ActionButton action="adicionar" label="Acrescentar" disabled={incluir.isPending} onClick={acrescentar} />
      </div>
      <AdminListShell>
        <DataTable<Instituicao> className="data-table-container--flush" testId="demandas-instituicoes" data={t.instituicoes} keyExtractor={(x) => x.id} columns={[
          { key: 'nome', header: 'Instituição', priority: 'primary', render: (x) => <strong>{x.nome}</strong> },
          { key: 'sigla', header: 'Sigla', render: (x) => x.sigla },
          { key: 'itens', header: 'Itens sugeridos', align: 'right', render: (x) => usos(x.id) }
        ]} rowActions={(x) => (usos(x.id) ? <span style={texto}>Em uso</span> : <ActionButton action="excluir" size="sm" aria-label={`Excluir ${x.nome}`} disabled={excluir.isPending} onClick={() => excluir.mutate(x.id, { onError: (e) => toast.error(e.message) })} />)} />
      </AdminListShell>
    </>
  );
};

const Previa: React.FC<{ tabela: TabelaDeFinalidades }> = ({ tabela: t }) => {
  const [inst, setInst] = useState('');
  const [soConfirmadas, setSoConfirmadas] = useState(true);
  const atual = t.instituicoes.find((x) => x.id === inst) ?? t.instituicoes[0];
  const grupos = t.finalidades.filter((f) => !soConfirmadas || f.ok)
    .map((f) => ({ f, linhas: linhasDe(t, f).filter((l) => l.item.codigo && l.papel !== EM_AVALIACAO && l.inst.includes(atual?.id)) })).filter((x) => x.linhas.length);
  return (
    <>
      <div style={{ ...linhaDeBotoes, alignItems: 'end', gap: '0.75rem' }}>
        <AppSelect label="Instituição" value={atual?.id} onChange={(e) => setInst(e.target.value)} data-testid="demandas-previa-inst">
          {t.instituicoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </AppSelect>
        <label style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', minHeight: '2.4rem' }}>
          <input type="checkbox" checked={soConfirmadas} onChange={(e) => setSoConfirmadas(e.target.checked)} /> Só o que a CGLIC já confirmou
        </label>
      </div>
      {!grupos.length && <NoticeBar tone="info">{soConfirmadas ? 'Nenhuma finalidade confirmada com itens desta instituição.' : 'Nenhum item sugerido para esta instituição.'}</NoticeBar>}
      {grupos.map(({ f, linhas }) => (
        <Bloco key={f.id} titulo={f.nome} subtitulo={`${plural(linhas.length, 'item', 'itens')}${f.ok ? '' : ' · ainda não confirmada'}`}>
          <DataTable<Linha> testId={`demandas-previa-${f.id}`} data={linhas} keyExtractor={(l) => l.id} columns={[
            { key: 'item', header: 'Item do catálogo', priority: 'primary', render: (l) => <><strong>{l.item.pdm}</strong><Detalhe>{l.item.descricao}</Detalhe></> },
            { key: 'codigo', header: 'Código', render: (l) => l.item.codigo },
            { key: 'papel', header: 'Sugestão', render: (l) => <SituacaoBadge situacao={l.papel} /> }
          ]} />
        </Bloco>
      ))}
    </>
  );
};
