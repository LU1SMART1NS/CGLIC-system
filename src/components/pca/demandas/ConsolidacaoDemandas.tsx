import React, { useState } from 'react';
import { ActionButton, AppButton, AppDateInput, AppInput, AppSelect, DataTable, Modal, NoticeBar, SummaryBar, useConfirmDialog, type Column } from '../../../design-system';
import { formatCurrency } from '../../../utils/format';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { dataBR } from '../../../utils/pcaDetector';
import { plural } from '../pcaTriagem';
import {
  alterarContratacao, criarContratacao, desfazerContratacao, itensAConsolidar, itensLancados, registrarContratacao, semAcento, siglaDaUnidade, situacaoDaContratacao,
  sugestoesDeContratacao, valorDoItem, type Contratacao, type ItemAConsolidar
} from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe, SituacaoBadge, type VisaoProps } from './demandasUi';

type Etapa = 'consolidar' | 'contratacoes';
const soma = (itens: ItemAConsolidar[]) => itens.reduce((t, i) => t + valorDoItem(i.item), 0);

/** Protótipo da consolidação na CGLIC: formar as contratações com os itens que estão em DFD. */
export const ConsolidacaoDemandas: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [etapa, setEtapa] = useState<Etapa>('consolidar');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  const livres = itensAConsolidar(estado);
  const lancados = itensLancados(estado);
  const q = semAcento(busca);
  const contratacoes = [...estado.contratacoes].reverse();
  const listaCon = contratacoes.filter((c) => (!situacao || situacaoDaContratacao(c) === situacao) && (!q || semAcento(`${c.numero} ${c.titulo}`).includes(q)));
  const contratacao = estado.contratacoes.find((c) => c.id === aberta);
  const doContrato = (c: Contratacao) => lancados.filter((i) => c.itens.includes(i.id));
  const temFiltro = Boolean(busca || situacao);
  const limpar = () => { setBusca(''); setSituacao(''); };
  const ir = (e: Etapa) => { setEtapa(e); limpar(); };
  const criar = (ids: string[]) => { const r = criarContratacao(estado, ids); mudar(r.estado); ir('contratacoes'); setAberta(r.id); };

  const colunasCon: Column<Contratacao>[] = [
    { key: 'num', header: 'Nº no PGC', priority: 'primary', nowrap: true, sortValue: (c) => c.numero, render: (c) => <strong>{c.registrada ? c.numero : 'A registrar'}</strong> },
    { key: 'titulo', header: 'Título', sortValue: (c) => c.titulo, render: (c) => <>{c.titulo}<Detalhe>{plural(doContrato(c).length, 'item', 'itens')} · {[...new Set(doContrato(c).map((i) => siglaDaUnidade(i.dir)))].join(', ')}</Detalhe></> },
    { key: 'valor', header: 'Valor', align: 'right', nowrap: true, sortValue: (c) => soma(doContrato(c)), render: (c) => formatCurrency(soma(doContrato(c))) },
    { key: 'prazo', header: 'ETP e TR até', nowrap: true, sortValue: (c) => c.prazo, render: (c) => (c.prazo ? dataBR(c.prazo) : '—') },
    { key: 'sit', header: 'Situação', sortValue: situacaoDaContratacao, render: (c) => <SituacaoBadge situacao={situacaoDaContratacao(c)} /> }
  ];
  return (
    <>
      <SummaryBar testId="demandas-consolidacao-resumo" items={[
        { label: 'Itens em DFD a consolidar', value: String(livres.length), unit: '' },
        { label: 'Contratações formadas', value: String(estado.contratacoes.length), unit: '' }
      ]} />
      <CarteiraSegmentTabs<Etapa> testIdPrefix="demandas-cglic" ariaLabel="Etapas da consolidação" active={etapa} onSelect={ir} segments={[
        { id: 'consolidar', label: 'Consolidar', count: livres.length }, { id: 'contratacoes', label: 'Contratações', count: estado.contratacoes.length }
      ]} />

      {etapa === 'consolidar' && <Consolidar livres={livres} sugestoes={sugestoesDeContratacao(estado)} onCriar={criar} />}
      {etapa === 'contratacoes' && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todas</option>
              {['A registrar', 'Registrada no PGC', 'Confirmada pela carga'].map((o) => <option key={o} value={o}>{o}</option>)}
            </AppSelect>
          </div>
          <CarteiraFilterBar key={etapa} busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={limpar} testIdPrefix="demandas-con" searchPlaceholder="Buscar por nº ou título..."
            counter={carteiraCounter(listaCon.length, estado.contratacoes.length, temFiltro, 'contratação', 'contratações')} />
        </>
      )}
      {etapa === 'contratacoes' && (
        <AdminListShell isEmpty={!listaCon.length} emptyTitle="Nenhuma contratação para mostrar.">
          <DataTable<Contratacao> className="data-table-container--flush" testId="demandas-contratacoes" data={listaCon} keyExtractor={(c) => c.id} columns={colunasCon} rowOpen={(c) => () => setAberta(c.id)}
            rowActions={(c) => <ActionButton action="verDetalhes" size="sm" aria-label={`Ver a contratação ${c.titulo}`} onClick={() => setAberta(c.id)} />} />
        </AdminListShell>
      )}
      {contratacao && <ContratacaoModal estado={estado} mudar={mudar} contratacao={contratacao} itens={doContrato(contratacao)} onClose={() => setAberta(null)} />}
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
        {c.registrada && <p style={texto}>As demandas de origem aparecem como Em contratação para as Coordenações e os Requisitantes.</p>}
      </div>
    </Modal>
  );
};
