import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, DataTable, NoticeBar, StatusBadge, SummaryBar, type Column } from '../../../design-system';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { plural } from '../pcaTriagem';
import { EM_AVALIACAO, erroDoNomeDoGrupo, levarItens, mudarGrupo, mudarItemDoGrupo, semAcento } from './demandasEstado';
import { ITENS_DA_TABELA, type GrupoDeFinalidade, type Instituicao, type ItemNaFinalidade, type PapelDoItem } from './finalidadesIniciais';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { Bloco, Detalhe, SituacaoBadge, type VisaoProps } from './demandasUi';

type Parte = 'agrupar' | 'instituicoes' | 'previa';
const PAPEIS: PapelDoItem[] = ['Indicado', 'Alternativa', 'Atenção', EM_AVALIACAO];
const chave = (g: string, i: string) => `${g}|${i}`;

/** Tabela que orienta a Coordenação: para que serve cada item e quais instituições podem pedi-lo (decisões 32 e 33). */
export const FinalidadesInstituicoes: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [parte, setParte] = useState<Parte>('agrupar');
  const grupos = estado.grupos;
  const todos = grupos.flatMap((g) => g.itens);
  const distintos = (l: ItemNaFinalidade[]) => String(new Set(l.map((i) => i.id)).size);
  return (
    <>
      <SummaryBar testId="demandas-finalidades-resumo" items={[
        { label: 'Itens na tabela', value: distintos(todos), unit: '' },
        { label: 'Finalidades confirmadas', value: `${grupos.filter((g) => g.ok).length} de ${grupos.length}`, unit: '' },
        { label: 'Itens sem instituição', value: distintos(todos.filter((i) => !i.inst.length)), unit: '' },
        { label: 'Itens com código em avaliação', value: distintos(todos.filter((i) => i.papel === EM_AVALIACAO)), unit: '' }
      ]} />
      <CarteiraSegmentTabs<Parte> testIdPrefix="demandas-finalidades" ariaLabel="Partes da tabela" active={parte} onSelect={setParte} segments={[
        { id: 'agrupar', label: 'Agrupar itens', count: grupos.length }, { id: 'instituicoes', label: 'Instituições', count: estado.instituicoes.length }, { id: 'previa', label: 'Como a Coordenação vê' }
      ]} />
      {parte === 'agrupar' && <Agrupar estado={estado} mudar={mudar} />}
      {parte === 'instituicoes' && <Instituicoes estado={estado} mudar={mudar} />}
      {parte === 'previa' && <Previa estado={estado} />}
    </>
  );
};

const Agrupar: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [aberto, setAberto] = useState<string | null>(null);
  const [nova, setNova] = useState('');
  const [erroNova, setErroNova] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [destino, setDestino] = useState('');
  const levar = (mover: boolean) => { mudar(levarItens(estado, marcados, destino, mover)); setAberto(destino); setMarcados([]); setDestino(''); };
  return (
    <>
      <p style={texto}>Abra uma finalidade, marque as instituições de cada item e confirme. Para mudar itens de lugar, marque-os e escolha o destino. Um mesmo código pode servir a mais de uma finalidade.</p>
      <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
        <AppInput label="Nova finalidade" value={nova} error={erroNova} placeholder="Ex.: Policiamento ambiental" onChange={(e) => { setNova(e.target.value); setErroNova(''); }} data-testid="demandas-nova-finalidade" />
        <ActionButton action="adicionar" label="Criar finalidade" onClick={() => {
          const erro = erroDoNomeDoGrupo(estado, nova);
          if (erro) { setErroNova(erro); return; }
          const id = `g${estado.seq}`;
          mudar({ ...estado, seq: estado.seq + 1, grupos: [{ id, nome: nova.trim(), uso: '', ok: false, itens: [] }, ...estado.grupos] });
          setNova(''); setAberto(id);
        }} />
      </div>
      {marcados.length > 0 && (
        <div style={{ ...linhaDeBotoes, alignItems: 'end' }} data-testid="demandas-marcados">
          <AppSelect label={`${plural(marcados.length, 'item marcado', 'itens marcados')}: levar para`} value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Escolha a finalidade</option>
            {estado.grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </AppSelect>
          <AppButton disabled={!destino} onClick={() => levar(true)}>Mover</AppButton>
          <AppButton variant="outline" disabled={!destino} onClick={() => levar(false)}>Incluir também</AppButton>
          <ActionButton action="limpar" label="Desmarcar" onClick={() => setMarcados([])} />
        </div>
      )}
      {estado.grupos.map((g) => (
        <Finalidade key={g.id} estado={estado} mudar={mudar} grupo={g} aberto={aberto === g.id} onAbrir={() => setAberto(aberto === g.id ? null : g.id)} marcados={marcados} setMarcados={setMarcados} />
      ))}
    </>
  );
};

const Finalidade: React.FC<VisaoProps & { grupo: GrupoDeFinalidade; aberto: boolean; onAbrir: () => void; marcados: string[]; setMarcados: (m: string[]) => void }> = ({ estado, mudar, grupo: g, aberto, onAbrir, marcados, setMarcados }) => {
  const erro = erroDoNomeDoGrupo(estado, g.nome, g.id);
  const emAvaliacao = g.itens.filter((i) => i.papel === EM_AVALIACAO).length;
  const semInst = g.itens.filter((i) => !i.inst.length).length;
  const renomear = (dados: Partial<GrupoDeFinalidade>) => mudar({ ...estado, grupos: estado.grupos.map((x) => (x.id === g.id ? { ...x, ...dados } : x)) });
  const doGrupo = g.itens.map((i) => chave(g.id, i.id));
  const tudo = doGrupo.length > 0 && doGrupo.every((c) => marcados.includes(c));
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  const colunas: Column<ItemNaFinalidade>[] = [
    { key: 'sel', header: 'Marcar', width: '64px', render: (i) => <input type="checkbox" aria-label={`Marcar ${ITENS_DA_TABELA[i.id].pdm} ${ITENS_DA_TABELA[i.id].codigo}`} checked={marcados.includes(chave(g.id, i.id))} onChange={() => setMarcados(alternar(marcados, chave(g.id, i.id)))} /> },
    { key: 'item', header: 'Item do catálogo', priority: 'primary', render: (i) => <><strong>{ITENS_DA_TABELA[i.id].pdm}</strong> · {ITENS_DA_TABELA[i.id].codigo || 'sem código'}<Detalhe>{ITENS_DA_TABELA[i.id].descricao}</Detalhe></> },
    ...estado.instituicoes.map((x): Column<ItemNaFinalidade> => ({
      key: x.id, header: x.sigla, align: 'center', width: '56px',
      render: (i) => <input type="checkbox" title={x.nome} aria-label={`${ITENS_DA_TABELA[i.id].pdm} ${ITENS_DA_TABELA[i.id].codigo}: ${x.nome}`} checked={i.inst.includes(x.id)} onChange={() => mudar(mudarItemDoGrupo(estado, g.id, i.id, (y) => ({ inst: alternar(y.inst, x.id) })))} />
    })),
    { key: 'papel', header: 'Sugestão', width: '190px', render: (i) => (
      <AppSelect aria-label={`Sugestão para ${ITENS_DA_TABELA[i.id].pdm} ${ITENS_DA_TABELA[i.id].codigo}`} value={i.papel} onChange={(e) => mudar(mudarItemDoGrupo(estado, g.id, i.id, () => ({ papel: e.target.value as PapelDoItem })))}>
        {PAPEIS.filter((p) => ITENS_DA_TABELA[i.id].codigo || p === EM_AVALIACAO).map((p) => <option key={p} value={p}>{p}</option>)}
      </AppSelect>
    ) }
  ];
  return (
    <Bloco testId={`demandas-grupo-${g.id}`} titulo={g.nome || 'Sem nome'} subtitulo={[g.uso, plural(g.itens.length, 'item', 'itens'), emAvaliacao ? `${emAvaliacao} com código em avaliação` : '', semInst ? `${semInst} sem instituição` : ''].filter(Boolean).join(' · ')}
      acoes={<div style={linhaDeBotoes}><StatusBadge size="sm" label={g.ok ? 'Confirmada' : 'A revisar'} variant={g.ok ? 'success' : 'warning'} /><AppButton size="sm" variant="outline" aria-expanded={aberto} aria-label={`${aberto ? 'Recolher' : 'Abrir'} ${g.nome}`} onClick={onAbrir}>{aberto ? 'Recolher itens' : 'Ver itens'}</AppButton></div>}>
      {aberto && (
        <>
          <div style={gradeDeCampos}>
            <AppInput label="Nome da finalidade" value={g.nome} error={erro} onChange={(e) => renomear({ nome: e.target.value })} />
            <AppInput label="Para que serve" value={g.uso} onChange={(e) => renomear({ uso: e.target.value })} />
          </div>
          {g.itens.length ? (
            <>
              <div style={linhaDeBotoes}>
                <AppButton size="sm" variant="outline" onClick={() => setMarcados(tudo ? marcados.filter((c) => !doGrupo.includes(c)) : [...new Set([...marcados, ...doGrupo])])}>{tudo ? 'Desmarcar todos' : 'Marcar todos'}</AppButton>
                {estado.instituicoes.map((x) => {
                  const on = g.itens.every((i) => i.inst.includes(x.id));
                  return <AppButton key={x.id} size="sm" variant="outline" aria-pressed={on} title={`${x.nome} em todos os itens`} onClick={() => mudar(mudarGrupo(estado, g.id, (y) => ({ itens: y.itens.map((i) => ({ ...i, inst: on ? i.inst.filter((z) => z !== x.id) : [...new Set([...i.inst, x.id])] })) })))}>{x.sigla} {on ? 'em nenhum' : 'em todos'}</AppButton>;
                })}
              </div>
              <DataTable<ItemNaFinalidade> testId={`demandas-itens-${g.id}`} data={g.itens} keyExtractor={(i) => i.id} columns={colunas} />
              <div style={linhaDeBotoes}>
                <AppButton variant={g.ok ? 'outline' : 'primary'} disabled={Boolean(erro)} onClick={() => renomear({ ok: !g.ok })} data-testid={`demandas-confirmar-${g.id}`}>{g.ok ? 'Reabrir para ajustes' : 'Confirmar finalidade'}</AppButton>
                <span style={texto}>{emAvaliacao || semInst ? 'Itens com código em avaliação ou sem instituição não aparecem para a Coordenação.' : ''}</span>
              </div>
            </>
          ) : (
            <div style={linhaDeBotoes}>
              <span style={texto}>Nenhum item aqui. Marque itens de outra finalidade e leve para esta, ou exclua-a.</span>
              <ActionButton action="excluir" size="sm" label="Excluir finalidade" onClick={() => mudar({ ...estado, grupos: estado.grupos.filter((x) => x.id !== g.id) })} />
            </div>
          )}
        </>
      )}
    </Bloco>
  );
};

const Instituicoes: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [erro, setErro] = useState('');
  const usos = (id: string) => new Set(estado.grupos.flatMap((g) => g.itens.filter((i) => i.inst.includes(id)).map((i) => i.id))).size;
  const acrescentar = () => {
    if (!nome.trim() || !sigla.trim()) { setErro('Escreva o nome e a sigla.'); return; }
    if (estado.instituicoes.some((x) => semAcento(x.nome) === semAcento(nome) || semAcento(x.sigla) === semAcento(sigla))) { setErro('Já existe uma instituição com esse nome ou sigla.'); return; }
    mudar({ ...estado, seq: estado.seq + 1, instituicoes: [...estado.instituicoes, { id: `i${estado.seq}`, nome: nome.trim(), sigla: sigla.trim().toUpperCase() }] });
    setNome(''); setSigla('');
  };
  return (
    <>
      <p style={texto}>Cada instituição vira uma coluna nas finalidades e uma opção de área para a Coordenação. Diretorias, como a DFNSP, ficam no organograma, não aqui.</p>
      <div style={{ ...linhaDeBotoes, alignItems: 'end' }}>
        <AppInput label="Nova instituição" value={nome} error={erro} placeholder="Ex.: Guardas Municipais" onChange={(e) => { setNome(e.target.value); setErro(''); }} data-testid="demandas-inst-nome" />
        <AppInput label="Sigla" value={sigla} maxLength={6} placeholder="Ex.: GM" onChange={(e) => { setSigla(e.target.value); setErro(''); }} data-testid="demandas-inst-sigla" />
        <ActionButton action="adicionar" label="Acrescentar" onClick={acrescentar} />
      </div>
      <AdminListShell>
        <DataTable<Instituicao> className="data-table-container--flush" testId="demandas-instituicoes" data={estado.instituicoes} keyExtractor={(x) => x.id} columns={[
          { key: 'nome', header: 'Instituição', priority: 'primary', render: (x) => <strong>{x.nome}</strong> },
          { key: 'sigla', header: 'Sigla', render: (x) => x.sigla },
          { key: 'itens', header: 'Itens sugeridos', align: 'right', render: (x) => usos(x.id) }
        ]} rowActions={(x) => (usos(x.id) ? <span style={texto}>Em uso</span> : <ActionButton action="excluir" size="sm" aria-label={`Excluir ${x.nome}`} onClick={() => mudar({ ...estado, instituicoes: estado.instituicoes.filter((y) => y.id !== x.id) })} />)} />
      </AdminListShell>
    </>
  );
};

const Previa: React.FC<Pick<VisaoProps, 'estado'>> = ({ estado }) => {
  const [inst, setInst] = useState('pm');
  const [soConfirmadas, setSoConfirmadas] = useState(false);
  const atual = estado.instituicoes.some((x) => x.id === inst) ? inst : estado.instituicoes[0]?.id;
  const grupos = estado.grupos.filter((g) => !soConfirmadas || g.ok)
    .map((g) => ({ g, itens: g.itens.filter((i) => i.papel !== EM_AVALIACAO && i.inst.includes(atual)) })).filter((x) => x.itens.length);
  return (
    <>
      <div style={{ ...linhaDeBotoes, alignItems: 'end', gap: '0.75rem' }}>
        <AppSelect label="Instituição" value={atual} onChange={(e) => setInst(e.target.value)} data-testid="demandas-previa-inst">
          {estado.instituicoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </AppSelect>
        <label style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', minHeight: '2.4rem' }}>
          <input type="checkbox" checked={soConfirmadas} onChange={(e) => setSoConfirmadas(e.target.checked)} /> Só o que a CGLIC já confirmou
        </label>
      </div>
      {!grupos.length && <NoticeBar tone="info">{soConfirmadas ? 'Nenhuma finalidade confirmada com itens desta instituição.' : 'Nenhum item sugerido para esta instituição.'}</NoticeBar>}
      {grupos.map(({ g, itens }) => (
        <Bloco key={g.id} titulo={g.nome} subtitulo={`${plural(itens.length, 'item', 'itens')}${g.ok ? '' : ' · ainda não confirmada'}`}>
          <DataTable<ItemNaFinalidade> testId={`demandas-previa-${g.id}`} data={itens} keyExtractor={(i) => i.id} columns={[
            { key: 'item', header: 'Item do catálogo', priority: 'primary', render: (i) => <><strong>{ITENS_DA_TABELA[i.id].pdm}</strong><Detalhe>{ITENS_DA_TABELA[i.id].descricao}</Detalhe></> },
            { key: 'codigo', header: 'Código', render: (i) => ITENS_DA_TABELA[i.id].codigo },
            { key: 'papel', header: 'Sugestão', render: (i) => <SituacaoBadge situacao={i.papel} /> }
          ]} />
        </Bloco>
      ))}
    </>
  );
};
