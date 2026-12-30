import React, { useState } from 'react';
import { ActionButton, AppButton, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, SummaryBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { analisarDemanda, type Coleta, type DemandaDaColeta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { BeneficiariosDaDemanda } from './BeneficiariosDaDemanda';
import { colunasDoItem } from './colunasDoItem';
import { numeroCompleto, semAcento, siglaDaUnidade, somaDosItens, SITUACOES_DA_DEMANDA, situacaoDaDemanda, type SituacaoBase } from './demandasEstado';
import { ValorNaLista, TotalDaDemanda } from './TotalDaDemanda';
import { pilha, texto } from './demandasEstilos';
import { Dados, Detalhe, HistoricoDaDemanda, SituacaoBadge } from './demandasUi';

const lista = (nomes: string[]) => [...new Set(nomes)].join(', ');

/** Tela do Requisitante: as demandas enviadas para a unidade requisitante dele, para aceitar ou devolver. */
export const DemandasRecebidas: React.FC<{ coleta: Coleta }> = ({ coleta }) => {
  const diretoria = coleta.diretorias.find((d) => d.id === coleta.pontoFocalDe);
  const recebidas = coleta.demandas.filter((d) => d.dirId === coleta.pontoFocalDe && d.situacao !== 'Rascunho');
  const n = (s: SituacaoBase) => String(recebidas.filter((d) => d.situacao === s).length);
  const semEnvio = (diretoria?.coordenacoes ?? []).filter((c) => !recebidas.some((d) => d.coordId === c.id));
  return (
    <>
      <p style={texto}>Você é Requisitante de <strong>{diretoria && `${siglaDaUnidade(diretoria.sigla)} · ${diretoria.nome}`}</strong>. As demandas aparecem aqui depois que a unidade envia.</p>
      <SummaryBar testId="demandas-diretoria-resumo" items={[
        { label: 'Para analisar', value: n('Enviada'), unit: '' },
        { label: 'Devolvidas', value: n('Devolvida'), unit: '' },
        { label: 'Aceitas', value: n('Aceita'), unit: '' },
        { label: 'Unidades sem envio', value: String(semEnvio.length), unit: '' }
      ]} />
      {semEnvio.length > 0 && <p style={texto}>Ainda não enviaram: {semEnvio.map((c) => c.nome).join(', ')}.</p>}
      <ListaDeDemandas demandas={recebidas} testId="demandas-recebidas" vazio="Nenhuma demanda recebida." analisa />
    </>
  );
};

/** Lista com filtros e a demanda em janela, para o Requisitante (analisa) e para a CGLIC (consulta, com a unidade requisitante). */
export const ListaDeDemandas: React.FC<{ demandas: DemandaDaColeta[]; testId: string; vazio: string; analisa?: boolean; comDiretoria?: boolean }> = ({ demandas, testId, vazio, analisa = false, comDiretoria = false }) => {
  const [unidade, setUnidade] = useState('');
  const [situacao, setSituacao] = useState('');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const grupo = (d: DemandaDaColeta) => (comDiretoria ? siglaDaUnidade(d.dir) : d.coord);
  const q = semAcento(busca);
  const filtradas = demandas.filter((d) => (!unidade || grupo(d) === unidade) && (!situacao || situacaoDaDemanda(d) === situacao)
    && (!q || semAcento(`${numeroCompleto(d.num)} ${d.coord} ${d.itens.map((i) => i.pdm).join(' ')}`).includes(q)));
  const temFiltro = Boolean(unidade || situacao || busca);
  const demanda = demandas.find((d) => d.id === aberta);
  const limpar = () => { setUnidade(''); setSituacao(''); setBusca(''); };
  const colunas: Column<DemandaDaColeta>[] = [
    { key: 'num', header: 'Nº da demanda', priority: 'primary', nowrap: true, sortValue: (d) => d.num, render: (d) => <strong>{numeroCompleto(d.num)}</strong> },
    { key: 'coord', header: 'Unidade', sortValue: (d) => `${comDiretoria ? d.dir : ''}${d.coord}`, render: (d) => <>{comDiretoria && `${siglaDaUnidade(d.dir)} · `}{d.coord}</> },
    { key: 'itens', header: 'Itens', sortValue: (d) => d.itens.length, render: (d) => <>{d.itens.length || '—'}<Detalhe>{lista(d.itens.map((i) => i.pdm))}</Detalhe></> },
    { key: 'valor', header: 'Valor total', align: 'right', sortValue: (d) => somaDosItens(d.itens).total, render: (d) => <ValorNaLista itens={d.itens} /> },
    { key: 'avisos', header: 'Avisos', render: (d) => lista(d.itens.flatMap((i) => [...(i.aviso ? [`${i.codigo || i.pdm}: ${i.aviso}`] : []), ...(i.pedidoSituacao === 'Pendente' ? [`${i.pdm}: aguarda a CGLIC`] : [])])) || '—' },
    { key: 'sit', header: 'Situação', sortValue: (d) => situacaoDaDemanda(d), render: (d) => <SituacaoBadge situacao={situacaoDaDemanda(d)} /> }
  ];
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
        <AppSelect label={comDiretoria ? 'Unidade requisitante' : 'Unidade'} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
          <option value="">Todas</option>
          {[...new Set(demandas.map(grupo))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((o) => <option key={o} value={o}>{o}</option>)}
        </AppSelect>
        <AppSelect label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          <option value="">Todas</option>
          {SITUACOES_DA_DEMANDA.filter((o) => comDiretoria || o !== 'Rascunho').map((o) => <option key={o} value={o}>{o}</option>)}
        </AppSelect>
      </div>
      <CarteiraFilterBar busca={busca} onChangeBusca={setBusca} hasActiveFilters={temFiltro} onResetFilters={limpar} testIdPrefix={testId} searchPlaceholder="Buscar por nº, unidade ou item..."
        counter={carteiraCounter(filtradas.length, demandas.length, temFiltro, 'demanda', 'demandas')} />
      <AdminListShell isEmpty={!filtradas.length} emptyTitle={demandas.length ? 'Nenhuma demanda com esses filtros.' : vazio}>
        <DataTable<DemandaDaColeta> className="data-table-container--flush" testId={testId} data={filtradas} keyExtractor={(d) => d.id} columns={colunas} rowOpen={(d) => () => setAberta(d.id)}
          rowActions={(d) => <ActionButton action={analisa && d.situacao === 'Enviada' ? 'conferir' : 'verDetalhes'} size="sm" aria-label={`Abrir a demanda ${d.num}`} onClick={() => setAberta(d.id)} />} />
      </AdminListShell>
      {demanda && <DemandaModal demanda={demanda} analisa={analisa} onClose={() => setAberta(null)} />}
    </>
  );
};

/** O Requisitante aceita ou devolve com o motivo; quem ajusta o pedido é a unidade que pediu (decisão 16). */
const DemandaModal: React.FC<{ demanda: DemandaDaColeta; analisa: boolean; onClose: () => void }> = ({ demanda: d, analisa, onClose }) => {
  const toast = useToast();
  const analisar = useAcaoDaColeta(analisarDemanda);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const gravar = (aceitar: boolean) => {
    if (!aceitar && !motivo?.trim()) { setErro('Escreva o que a unidade precisa ajustar.'); return; }
    setErro('');
    analisar.mutate({ id: d.id, aceitar, motivo: motivo ?? undefined }, {
      onSuccess: () => { toast.success(aceitar ? `Demanda ${d.num} aceita.` : `Demanda ${d.num} devolvida à unidade.`); onClose(); },
      onError: (e) => setErro(e.message)
    });
  };
  const p = d.politica;
  return (
    <Modal isOpen onClose={onClose} size="xl" title={`Demanda ${numeroCompleto(d.num)}`} subtitle={`${siglaDaUnidade(d.dir)} · ${d.coord}`} testId="demandas-recebida-janela"
      footer={!analisa || d.situacao !== 'Enviada' ? <ActionButton action="fechar" onClick={onClose} /> : motivo === null
        ? <><AppButton variant="outline" disabled={analisar.isPending} onClick={() => setMotivo('')} data-testid="demandas-devolver">Devolver à unidade</AppButton><AppButton disabled={analisar.isPending} onClick={() => gravar(true)} data-testid="demandas-aceitar">Aceitar a demanda</AppButton></>
        : <><ActionButton action="cancelar" onClick={() => { setMotivo(null); setErro(''); }} /><AppButton disabled={analisar.isPending} onClick={() => gravar(false)} data-testid="demandas-confirmar-devolucao">Confirmar devolução</AppButton></>}>
      <div style={pilha}>
        <div><SituacaoBadge situacao={situacaoDaDemanda(d)} /></div>
        <Dados pares={[
          ['Cadastro', d.porta === 'politica' ? `Por política: ${p.nome || 'a informar'}` : 'Por item'],
          ...(d.porta === 'politica' ? [['Público beneficiado', p.beneficiarios || 'A informar'], ['Objetivos', p.objetivos || 'A informar'], ['Resultados esperados', p.resultados || 'A informar']] as [string, string][] : []),
          ['Justificativa', d.justificativa || 'A informar'],
          ...(d.ajuste ? [['Ajuste pedido', d.ajuste] as [string, string]] : [])
        ]} />
        <DataTable testId="demandas-recebida-itens" data={d.itens} keyExtractor={(i) => i.id} columns={colunasDoItem()} emptyMessage="Nenhum item cadastrado." />
        <TotalDaDemanda itens={d.itens} />
        <BeneficiariosDaDemanda itens={d.itens} />
        <HistoricoDaDemanda id={d.id} />
        {motivo !== null && <AppTextarea label="O que a unidade precisa ajustar?" rows={3} maxLength={2000} value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(''); }} data-testid="demandas-motivo" />}
        {erro && <NoticeBar tone="danger" testId="demandas-analise-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
