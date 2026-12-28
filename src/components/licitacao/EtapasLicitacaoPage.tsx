import React, { useState } from 'react';
import { ListTodo } from 'lucide-react';
import { AppButton, AppInput, AppSelect, DataTable, HeaderRefreshAction, NoticeBar, PageContainer, PageHeader, useToast } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { useCronogramaDeReferencia, useRetirarEtapa, useSalvarEtapa } from '../../hooks/useLicitacao';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import type { CronogramaDeReferencia } from '../../services/licitacaoService';
import { NOME_DA_FASE, NOME_DO_USO, PAPEIS, atividadesLivres, diasValidos, etapasEmOrdem, type EtapaLicitacao, type PapelNaEpc, type UsoDaAtividade } from '../../utils/licitacao';
import { JanelaDeFormulario } from './JanelaDeFormulario';
import { fraco, grade, mensagemDoErro, pagina } from './estilos';

const NOVA = '__nova';

const EtapaModal: React.FC<{ dados: CronogramaDeReferencia; etapa?: EtapaLicitacao; onClose: () => void }> = ({ dados, etapa, onClose }) => {
  const { atividades, etapas, modelos } = dados;
  const toast = useToast();
  const salvarEtapa = useSalvarEtapa();
  const retirar = useRetirarEtapa();
  const final = Boolean(etapa && atividades.find((a) => a.id === etapa.atividadeId)?.final);
  const [nome, setNome] = useState(etapa?.nome ?? '');
  const [atividadeId, setAtividadeId] = useState(etapa?.atividadeId ?? '');
  const [nova, setNova] = useState({ nome: '', depoisDe: '', papel: 'ADMIN' as PapelNaEpc, dias: '5', uso: 'PREGAO' as UsoDaAtividade, opcional: false });
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const cria = atividadeId === NOVA;
  const gravando = salvarEtapa.isPending || retirar.isPending;

  const gravar = async (acao: () => Promise<unknown>, ok: string) => {
    setErro(null);
    try {
      await acao();
      toast.success(ok);
      onClose();
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível gravar. Tente de novo.'));
    }
  };
  const salvar = () => {
    setTentou(true);
    if (!nome.trim() || !atividadeId || (cria && (!nova.nome.trim() || !nova.depoisDe || !diasValidos(nova.dias)))) return;
    void gravar(
      () => salvarEtapa.mutateAsync({ id: etapa?.id ?? null, nome: nome.trim(), atividadeId: cria ? null : atividadeId, nova: cria ? { ...nova, nome: nova.nome.trim(), dias: Number(nova.dias) } : null }),
      'Etapa salva. Vale para os próximos processos.'
    );
  };

  return (
    <JanelaDeFormulario testId="etapa-licitacao" titulo={etapa ? 'Etapa de acompanhamento' : 'Nova etapa de acompanhamento'} sub="A etapa conclui quando a atividade obrigatória dela é registrada."
      rotulo="Salvar" gravando={gravando} erro={erro} onSalvar={salvar} onClose={onClose}
      extra={etapa && !final ? <AppButton type="button" variant="outline" disabled={gravando} data-testid="etapa-licitacao-retirar"
        onClick={() => void gravar(() => retirar.mutateAsync(etapa.id), 'Etapa retirada. A atividade continua nos modelos, agora livre.')}>Retirar etapa</AppButton> : undefined}>
      <AppInput label="Nome da etapa" maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} error={tentou && !nome.trim() ? 'Informe o nome.' : undefined} data-testid="etapa-licitacao-nome" />
      <AppSelect label="Atividade obrigatória do cronograma" value={atividadeId} disabled={final} onChange={(e) => setAtividadeId(e.target.value)} error={tentou && !atividadeId ? 'Escolha a atividade.' : undefined}
        hint={final ? 'É a que encerra a licitação, por isso não muda.' : 'Aparecem as que ainda não estão ligadas a outra etapa.'} data-testid="etapa-licitacao-atividade">
        <option value="">Escolher…</option>
        {atividadesLivres(etapas, atividades, modelos, etapa?.atividadeId).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        <option value={NOVA}>+ Criar uma atividade nova</option>
      </AppSelect>
      {cria && <>
        <div style={grade}>
          <AppInput label="Nome da atividade" maxLength={120} value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} error={tentou && !nova.nome.trim() ? 'Informe o nome.' : undefined} data-testid="etapa-licitacao-nova-nome" />
          <AppSelect label="Depois de" value={nova.depoisDe} onChange={(e) => setNova({ ...nova, depoisDe: e.target.value })} error={tentou && !nova.depoisDe ? 'Escolha a atividade anterior.' : undefined} data-testid="etapa-licitacao-nova-depois">
            <option value="">Escolher…</option>
            {atividades.filter((a) => !a.final).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </AppSelect>
          <AppSelect label="Responsável sugerido" value={nova.papel} onChange={(e) => setNova({ ...nova, papel: e.target.value as PapelNaEpc })}>
            {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </AppSelect>
          <AppInput label="Dias úteis" inputMode="numeric" value={nova.dias} onChange={(e) => setNova({ ...nova, dias: e.target.value })} error={diasValidos(nova.dias) ? undefined : '1 a 999'} />
          <AppSelect label="Vale para" value={nova.uso} onChange={(e) => setNova({ ...nova, uso: e.target.value as UsoDaAtividade })}>
            {(Object.keys(NOME_DO_USO) as UsoDaAtividade[]).map((u) => <option key={u} value={u}>{NOME_DO_USO[u]}</option>)}
          </AppSelect>
        </div>
        <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.88rem' }}>
          <input type="checkbox" checked={nova.opcional} onChange={(e) => setNova({ ...nova, opcional: e.target.checked })} /> Pode ser marcada como "não se aplica", com motivo
        </label>
      </>}
      <NoticeBar tone="info">A equipe não consegue retirar a atividade obrigatória do cronograma. Os processos que já começaram ficam com as etapas que receberam.</NoticeBar>
    </JanelaDeFormulario>
  );
};

/** Ajustes › Licitação › Etapas da licitação (migration 360): o que se acompanha e a atividade que prova que terminou. */
export const EtapasLicitacaoPage: React.FC = () => {
  const q = useCronogramaDeReferencia();
  const [aberta, setAberta] = useState<EtapaLicitacao | 'NOVA' | null>(null);
  const linhas = q.data ? etapasEmOrdem(q.data.etapas, q.data.atividades, q.data.modelos) : [];
  return (
    <PageContainer style={pagina}>
      <PageHeader title="Etapas da licitação" subtitle="O que o coordenador acompanha, e a atividade obrigatória que conclui cada etapa." icon={<ListTodo size={26} color="var(--primary)" aria-hidden="true" />}
        hint="A atividade obrigatória é o marco da etapa. A EPC pode incluir outras atividades antes dela, mas não pode retirá-la do cronograma."
        actions={<>
          <HeaderRefreshAction onRefresh={() => q.refetch()} isRefreshing={q.isFetching} lastUpdated={q.dataUpdatedAt || null} dataTestId="etapas-licitacao-atualizar" tooltipTitle="Recarregar as etapas" />
          <AppButton size="sm" variant="primary" disabled={!q.data} onClick={() => setAberta('NOVA')} data-testid="etapas-licitacao-nova">Nova etapa</AppButton>
        </>} />
      <AdminListShell testId="etapas-licitacao-lista" isLoading={q.isLoading} isError={q.isError} errorTitle="Não foi possível carregar as etapas" errorMessage={mensagemDaLeitura(q.error)} onRetry={() => void q.refetch()}
        isEmpty={!q.isLoading && linhas.length === 0} emptyTitle="Nenhuma etapa cadastrada.">
        <DataTable testId="etapas-licitacao-tabela" className="data-table-container--flush" data={linhas.map((l, i) => ({ ...l, i }))} keyExtractor={(l) => l.etapa.id} rowOpen={(l) => () => setAberta(l.etapa)} columns={[
          { key: 'etapa', header: 'Etapa', priority: 'primary', minWidth: '230px', render: (l) => <b>{l.i + 1}. {l.etapa.nome}</b> },
          { key: 'atividade', header: 'Atividade obrigatória', minWidth: '190px', render: (l) => <>
            <span style={{ color: 'var(--primary)' }}>◆ {l.atividade.nome}</span>
            {l.atividade.opcional && <div style={fraco}>pode ser "não se aplica", com motivo</div>}
            {l.atividade.automatica && <div style={fraco}>conclui sozinha na 1ª pactuação</div>}
          </> },
          { key: 'fase', header: 'Fase', render: (l) => NOME_DA_FASE[l.atividade.fase] },
          { key: 'vale', header: 'Vale para', render: (l) => l.vale }
        ]} />
      </AdminListShell>
      {aberta && q.data && <EtapaModal dados={q.data} etapa={aberta === 'NOVA' ? undefined : aberta} onClose={() => setAberta(null)} />}
    </PageContainer>
  );
};
