import React, { useState } from 'react';
import { UsersRound } from 'lucide-react';
import { ActionButton, AppButton, DataTable, HeaderRefreshAction, NoticeBar, PageContainer, PageHeader, StatusBadge, useToast, type Column } from '../../design-system';
import { ConfirmDialog } from '../../design-system/components/ConfirmDialog';
import { Modal } from '../../design-system/components/Modal';
import { NumeroSeiEtiqueta } from '../../design-system/components/NumeroSeiEtiqueta';
import { COR_DA_SITUACAO } from '../../design-system/coresDaSituacao';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { CarteiraFilterBar, carteiraCounter } from '../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { useEpcs, useExcluirEpc } from '../../hooks/useLicitacao';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { dataBR } from '../../utils/pcaDetector';
import { liderDaEpc, nomeDaEpc, nomeDoPapel, paraBusca, type Epc } from '../../utils/licitacao';
import { EpcFormModal } from './EpcFormModal';
import { fraco, mensagemDoErro, pagina, tituloDeGrupo } from './estilos';

type Segmento = 'COM_PORTARIA' | 'AGUARDANDO' | 'TODAS';

const EpcModal: React.FC<{ epc: Epc; onPortaria: () => void; onExcluir: () => void; onClose: () => void }> = ({ epc, onPortaria, onExcluir, onClose }) => (
  <Modal isOpen onClose={onClose} size="lg" testId="epc" title={nomeDaEpc(epc)} subtitle={epc.portaria ? `Portaria ${epc.portaria.numero}, de ${dataBR(epc.portaria.data)}` : 'Aguardando a portaria'}
    footer={<>
      <ActionButton action="excluir" size="sm" onClick={onExcluir} data-testid="epc-excluir" />
      <AppButton variant="outline" onClick={onPortaria} data-testid="epc-portaria">{epc.portaria ? 'Nova portaria' : 'Registrar a portaria'}</AppButton>
      <ActionButton action="fechar" onClick={onClose} />
    </>}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <DataTable testId="epc-membros" data={epc.membros} keyExtractor={(m) => m.userId} columns={[
        { key: 'papel', header: 'Papel', priority: 'primary', render: (m) => <b>{nomeDoPapel(m.papel)}</b> },
        { key: 'pessoa', header: 'Pessoa', render: (m) => m.nome }
      ]} />
      <div style={tituloDeGrupo}>Portarias</div>
      <div data-testid="epc-historico">
        {epc.historico.map((h) => (
          <div key={h.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.2rem 0.8rem', padding: '0.3rem 0', borderBottom: '1px dashed var(--border)', fontSize: '0.83rem' }}>
            <span>{h.texto}</span>
            <span style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}><span style={fraco}>{dataBR(h.data)}</span>{h.sei && <NumeroSeiEtiqueta numero={h.sei} />}</span>
          </div>
        ))}
      </div>
    </div>
  </Modal>
);

/** Licitação › EPCs (migration 360): Equipes de Planejamento da Contratação, cadastradas pela portaria. */
export const EpcsPage: React.FC = () => {
  const q = useEpcs();
  const toast = useToast();
  const excluir = useExcluirEpc();
  const [segmento, setSegmento] = useState<Segmento>('TODAS');
  const [busca, setBusca] = useState('');
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [form, setForm] = useState<Epc | 'NOVA' | null>(null);
  const [aExcluir, setAExcluir] = useState<Epc | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const epcs = q.data ?? [];
  const achadas = epcs.filter((e) => paraBusca(`${nomeDaEpc(e)} ${e.portaria?.numero ?? ''} ${e.membros.map((m) => m.nome).join(' ')}`).includes(paraBusca(busca)));
  const de = (s: Segmento) => achadas.filter((e) => s === 'TODAS' || Boolean(e.portaria) === (s === 'COM_PORTARIA'));
  const lista = de(segmento);
  const aberta = epcs.find((e) => e.id === abertaId) ?? null;

  const confirmarExclusao = async () => {
    if (!aExcluir) return;
    setErro(null);
    try {
      await excluir.mutateAsync(aExcluir.id);
      toast.success(`${nomeDaEpc(aExcluir)} excluída.`);
      setAbertaId(null);
      setAExcluir(null);
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível excluir a EPC. Tente de novo.'));
    }
  };

  const colunas: Column<Epc>[] = [
    { key: 'numero', header: 'EPC', priority: 'primary', nowrap: true, sortValue: (e) => e.ano * 100000 + e.numero, render: (e) => <b>{nomeDaEpc(e)}</b> },
    { key: 'lider', header: 'Agente de contratação', sortValue: (e) => liderDaEpc(e)?.nome ?? '', render: (e) => liderDaEpc(e)?.nome ?? '—' },
    { key: 'membros', header: 'Demais membros', minWidth: '200px', render: (e) => e.membros.filter((m) => m.papel !== 'LIDER').map((m) => m.nome).join(', ') || '—' },
    { key: 'portaria', header: 'Portaria', nowrap: true, sortValue: (e) => e.portaria?.data ?? '9999', render: (e) => (e.portaria
      ? <>{e.portaria.numero}<div style={fraco}>{dataBR(e.portaria.data)}</div></>
      : <StatusBadge size="sm" label="Aguardando portaria" variant={COR_DA_SITUACAO.ATENCAO} />) }
  ];

  return (
    <PageContainer style={pagina}>
      <PageHeader title="EPCs" subtitle="Equipes de Planejamento da Contratação, cadastradas pela portaria." icon={<UsersRound size={26} color="var(--primary)" aria-hidden="true" />}
        hint="Cada processo de licitação será vinculado a uma EPC. A mesma EPC pode cuidar de vários processos, e a mesma pessoa pode estar em mais de uma."
        actions={<>
          <HeaderRefreshAction onRefresh={() => q.refetch()} isRefreshing={q.isFetching} lastUpdated={q.dataUpdatedAt || null} dataTestId="epcs-atualizar" tooltipTitle="Recarregar as EPCs" />
          <AppButton size="sm" variant="primary" onClick={() => setForm('NOVA')} data-testid="epcs-nova">Nova EPC</AppButton>
        </>} />
      <CarteiraSegmentTabs<Segmento> testIdPrefix="epcs" ariaLabel="Situação das EPCs" active={segmento} onSelect={setSegmento} segments={[
        { id: 'COM_PORTARIA', label: 'Com portaria', count: de('COM_PORTARIA').length, dot: 'var(--color-success-solid)' },
        { id: 'AGUARDANDO', label: 'Aguardando portaria', count: de('AGUARDANDO').length, dot: 'var(--color-warning-solid)' },
        { id: 'TODAS', label: 'Todas', count: achadas.length }
      ]} />
      <CarteiraFilterBar busca={busca} searchPlaceholder="Buscar por EPC, portaria ou pessoa..." onChangeBusca={setBusca} hasActiveFilters={Boolean(busca)} onResetFilters={() => setBusca('')}
        counter={carteiraCounter(lista.length, epcs.length, Boolean(busca) || segmento !== 'TODAS', 'EPC', 'EPCs')} testIdPrefix="epcs" />
      <AdminListShell testId="epcs-lista" isLoading={q.isLoading} isError={q.isError} errorTitle="Não foi possível carregar as EPCs" errorMessage={mensagemDaLeitura(q.error)} onRetry={() => void q.refetch()}
        isEmpty={!q.isLoading && lista.length === 0} emptyTitle={epcs.length ? 'Nenhuma EPC aqui.' : 'Nenhuma EPC cadastrada.'}
        emptyDescription={epcs.length ? 'Mude a situação ou a busca para ver as demais.' : 'Cadastre a primeira em "Nova EPC". A portaria pode vir depois.'}>
        <DataTable<Epc> testId="epcs-tabela" className="data-table-container--flush" data={lista} keyExtractor={(e) => e.id} columns={colunas} rowOpen={(e) => () => setAbertaId(e.id)} />
      </AdminListShell>
      {aberta && !form && !aExcluir && <EpcModal epc={aberta} onPortaria={() => setForm(aberta)} onExcluir={() => { setErro(null); setAExcluir(aberta); }} onClose={() => setAbertaId(null)} />}
      {form && <EpcFormModal epc={form === 'NOVA' ? undefined : form} onClose={() => setForm(null)} />}
      <ConfirmDialog isOpen={Boolean(aExcluir)} tone="danger" title={aExcluir ? `Excluir a ${nomeDaEpc(aExcluir)}?` : ''} confirmLabel="Excluir" isLoading={excluir.isPending}
        message={<>Use só para cadastro feito por engano. A equipe e o histórico das portarias desta EPC são apagados.{erro && <div style={{ marginTop: '0.75rem' }}><NoticeBar tone="danger">{erro}</NoticeBar></div>}</>}
        onConfirm={() => void confirmarExclusao()} onCancel={() => setAExcluir(null)} />
    </PageContainer>
  );
};
