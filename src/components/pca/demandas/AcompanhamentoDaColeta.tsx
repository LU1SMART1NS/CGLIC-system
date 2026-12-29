import React, { useState } from 'react';
import { ActionButton, AppDateInput, DataTable, Modal, NoticeBar, SummaryBar, useToast, type Column } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { definirPeriodo, type Coleta } from '../../../services/demandasColetaService';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { plural } from '../pcaTriagem';
import { textoDoPeriodo } from './coleta';
import { ANO_DO_PCA, siglaDaUnidade, type SituacaoBase } from './demandasEstado';
import { gradeDeCampos, pilha, texto } from './demandasEstilos';
import { ListaDeDemandas } from './DemandasRecebidas';
import { Bloco, Detalhe } from './demandasUi';

/** Tela da CGLIC: o período da coleta, como está cada unidade requisitante e todas as demandas, inclusive os rascunhos. */
export const AcompanhamentoDaColeta: React.FC<{ coleta: Coleta }> = ({ coleta }) => {
  const [visao, setVisao] = useState<'diretorias' | 'demandas'>('diretorias');
  const [mudando, setMudando] = useState(false);
  const linhas = coleta.diretorias.map((u) => {
    const ds = coleta.demandas.filter((d) => d.dirId === u.id);
    const n = (s: SituacaoBase) => ds.filter((d) => d.situacao === s).length;
    const enviaram = new Set(ds.filter((d) => d.situacao !== 'Rascunho').map((d) => d.coordId));
    return { ...u, envio: `${u.coordenacoes.filter((c) => enviaram.has(c.id)).length} de ${u.coordenacoes.length}`, rascunho: n('Rascunho'), focal: n('Enviada'), devolvida: n('Devolvida'), aceita: n('Aceita') };
  });
  type Linha = (typeof linhas)[number];
  const semPf = linhas.filter((l) => !l.pontoFocal);
  const numero = (key: 'rascunho' | 'focal' | 'devolvida' | 'aceita', header: string): Column<Linha> => ({ key, header, align: 'right', sortValue: (l) => l[key], render: (l) => l[key] });
  return (
    <>
      <Bloco titulo={`Período da coleta do PCA ${ANO_DO_PCA}`} testId="demandas-periodo" acoes={<ActionButton action="editar" size="sm" label={coleta.periodo?.abre ? 'Mudar o período' : 'Definir o período'} onClick={() => setMudando(true)} data-testid="demandas-mudar-periodo" />}>
        <p style={texto}><strong>{textoDoPeriodo(coleta)}</strong> Fora do período, a unidade só consulta. A demanda devolvida é a exceção: ela pode ser corrigida e reenviada.</p>
      </Bloco>
      <SummaryBar testId="demandas-acompanhamento-resumo" items={[
        { label: 'Demandas', value: String(coleta.demandas.length), unit: '' },
        { label: 'Com o Requisitante', value: String(linhas.reduce((t, l) => t + l.focal, 0)), unit: '' },
        { label: 'Aceitas', value: String(linhas.reduce((t, l) => t + l.aceita, 0)), unit: '' },
        { label: 'Pedidos à CGLIC pendentes', value: String(coleta.pedidos.filter((p) => p.situacao === 'Pendente').length), unit: '' }
      ]} />
      <CarteiraSegmentTabs testIdPrefix="demandas-acompanhar" ariaLabel="Acompanhar por" active={visao} onSelect={setVisao}
        segments={[{ id: 'diretorias', label: 'Por unidade requisitante', count: linhas.length }, { id: 'demandas', label: 'Todas as demandas', count: coleta.demandas.length }]} />
      {visao === 'demandas' ? <ListaDeDemandas demandas={coleta.demandas} testId="demandas-todas" vazio="Nenhuma demanda cadastrada." comDiretoria /> : (
        <>
          <AdminListShell isEmpty={!linhas.length} emptyTitle="Nenhuma unidade requisitante" emptyDescription="Em Ajustes › Unidades Internas, marque quais unidades formam o DFD.">
            <DataTable<Linha> className="data-table-container--flush" testId="demandas-acompanhamento" data={linhas} keyExtractor={(l) => l.id} columns={[
              { key: 'dir', header: 'Unidade requisitante', priority: 'primary', sortValue: (l) => l.sigla, render: (l) => <><strong>{siglaDaUnidade(l.sigla)}</strong><Detalhe>{l.pontoFocal ? `Com: ${l.pontoFocal}` : 'Sem Requisitante'}</Detalhe></> },
              { key: 'envio', header: 'Unidades com envio', align: 'right', render: (l) => l.envio },
              numero('rascunho', 'Rascunho'), numero('focal', 'Com o Requisitante'), numero('devolvida', 'Devolvidas'), numero('aceita', 'Aceitas')
            ]} />
          </AdminListShell>
          {semPf.length > 0 && <NoticeBar tone="warning">{plural(semPf.length, 'unidade sem', 'unidades sem')} Requisitante: as demandas delas ficam em rascunho ({semPf.map((l) => siglaDaUnidade(l.sigla)).join(', ')}).</NoticeBar>}
        </>
      )}
      {mudando && <PeriodoModal coleta={coleta} onClose={() => setMudando(false)} />}
    </>
  );
};

const PeriodoModal: React.FC<{ coleta: Coleta; onClose: () => void }> = ({ coleta, onClose }) => {
  const toast = useToast();
  const gravar = useAcaoDaColeta(definirPeriodo);
  const [abre, setAbre] = useState(coleta.periodo?.abre ?? '');
  const [fecha, setFecha] = useState(coleta.periodo?.fecha ?? '');
  const [erro, setErro] = useState('');
  const salvar = () => {
    const falha = Boolean(abre) !== Boolean(fecha) ? 'Informe o início e o fim da coleta, ou deixe os dois em branco para fechar.' : abre && fecha < abre ? 'O fim da coleta não pode ser antes do início.' : '';
    if (falha) { setErro(falha); return; }
    gravar.mutate({ ano: ANO_DO_PCA, abre: abre || null, fecha: fecha || null }, { onSuccess: () => { toast.success('Período da coleta gravado.'); onClose(); }, onError: (e) => setErro(e.message) });
  };
  return (
    <Modal isOpen onClose={onClose} size="md" title={`Período da coleta do PCA ${ANO_DO_PCA}`} testId="demandas-periodo-janela"
      footer={<><ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" disabled={gravar.isPending} onClick={salvar} data-testid="demandas-periodo-salvar" /></>}>
      <div style={pilha}>
        <div style={gradeDeCampos}>
          <AppDateInput label="Início" value={abre} onValueChange={(v) => { setAbre(v); setErro(''); }} data-testid="demandas-periodo-abre" />
          <AppDateInput label="Fim" value={fecha} onValueChange={(v) => { setFecha(v); setErro(''); }} data-testid="demandas-periodo-fecha" />
        </div>
        <p style={texto}>Os dois dias contam, no horário de Brasília. Sem datas, a coleta fica fechada. O período pode ser mudado a qualquer momento.</p>
        {erro && <NoticeBar tone="danger" testId="demandas-periodo-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
