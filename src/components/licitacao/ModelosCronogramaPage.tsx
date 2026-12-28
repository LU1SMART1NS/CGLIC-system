import React, { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { ActionButton, AppInput, AppSelect, DataTable, HeaderRefreshAction, NoticeBar, PageContainer, PageHeader, Tabs, useToast, type Column } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { useCronogramaDeReferencia, useSalvarModelo } from '../../hooks/useLicitacao';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { formatDataHoraBR } from '../../utils/format';
import { atividadesQueCabem, diasValidos, linhasDoModelo, nomeDoPapel, type LinhaDoModelo } from '../../utils/licitacao';
import { fraco, mensagemDoErro, pagina } from './estilos';

/**
 * Ajustes › Licitação › Modelos de cronograma (migration 360): atividades e dias úteis que montam o cronograma de cada
 * processo. A atividade que conclui uma etapa (◆) não sai do modelo; as outras saem e voltam.
 */
export const ModelosCronogramaPage: React.FC = () => {
  const q = useCronogramaDeReferencia();
  const toast = useToast();
  const salvarModelo = useSalvarModelo();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<Record<string, string> | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const dados = q.data;
  const modelo = dados?.modelos.find((m) => m.id === escolhido) ?? dados?.modelos[0] ?? null;
  const dias = edicao ? Object.fromEntries(Object.entries(edicao).map(([k, v]) => [k, diasValidos(v) ? Number(v) : 0])) : modelo?.dias ?? {};
  const linhas = dados && modelo ? linhasDoModelo(dados.atividades, dados.etapas, modelo.direta, dias) : [];
  const fora = dados && modelo && edicao ? atividadesQueCabem(dados.atividades, modelo.direta).filter((a) => edicao[a.id] === undefined) : [];
  const invalido = Boolean(edicao && Object.values(edicao).some((v) => !diasValidos(v)));
  const total = linhas[linhas.length - 1]?.acumulado ?? 0;
  const parar = () => { setEdicao(null); setErro(null); };

  const salvar = async () => {
    if (!modelo || !edicao || invalido) return;
    setErro(null);
    try {
      await salvarModelo.mutateAsync({ modeloId: modelo.id, dias: Object.fromEntries(Object.entries(edicao).map(([k, v]) => [k, Number(v)])) });
      toast.success('Modelo salvo. Vale para os próximos processos.');
      parar();
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível gravar o modelo. Tente de novo.'));
    }
  };

  const colunas: Column<LinhaDoModelo & { i: number }>[] = [
    { key: 'atividade', header: 'Atividade', priority: 'primary', render: (l) => <><b>{l.i + 1}. {l.atividade.nome}</b>{l.atividade.opcional && <div style={fraco}>pode ser marcada como "não se aplica"</div>}</> },
    { key: 'etapa', header: 'Etapa que conclui', render: (l) => (l.etapa ? <span style={{ color: 'var(--primary)' }}>◆ {l.etapa.nome}</span> : <span style={fraco}>atividade livre</span>) },
    { key: 'papel', header: 'Responsável sugerido', render: (l) => <>{nomeDoPapel(l.atividade.papel)}{l.atividade.comQuem && <div style={fraco}>com {l.atividade.comQuem}</div>}</> },
    { key: 'documento', header: 'Documento no SEI', render: (l) => l.atividade.documento },
    { key: 'dias', header: 'Dias úteis', align: 'right', render: (l) => (edicao ? (
      <div style={{ width: 84, marginLeft: 'auto' }}>
        <AppInput aria-label={`Dias úteis de ${l.atividade.nome}`} inputMode="numeric" value={edicao[l.atividade.id]} disabled={salvarModelo.isPending}
          onChange={(e) => setEdicao({ ...edicao, [l.atividade.id]: e.target.value })} error={diasValidos(edicao[l.atividade.id]) ? undefined : '1 a 999'} data-testid={`modelo-dias-${l.atividade.id}`} />
      </div>
    ) : <b>{l.dias}</b>) },
    edicao
      ? { key: 'tirar', header: '', align: 'right', render: (l) => (l.etapa ? null : <ActionButton action="remover" iconOnly size="sm" label={`Retirar ${l.atividade.nome}`} disabled={salvarModelo.isPending}
          onClick={() => setEdicao(Object.fromEntries(Object.entries(edicao).filter(([k]) => k !== l.atividade.id)))} data-testid={`modelo-tirar-${l.atividade.id}`} />) }
      : { key: 'acumulado', header: 'Acumulado', align: 'right', render: (l) => l.acumulado }
  ];

  return (
    <PageContainer style={pagina}>
      <PageHeader title="Modelos de cronograma" subtitle="Atividades e dias úteis usados para montar o cronograma de cada processo." icon={<CalendarClock size={26} color="var(--primary)" aria-hidden="true" />}
        hint="A EPC ajusta o que veio do modelo antes da 1ª pactuação, mas não pode retirar as atividades obrigatórias (◆). Mudar o modelo vale só para os próximos processos."
        actions={edicao ? <>
          <ActionButton action="cancelar" size="sm" onClick={parar} disabled={salvarModelo.isPending} />
          <ActionButton action="salvar" size="sm" onClick={() => void salvar()} disabled={invalido || salvarModelo.isPending} data-testid="modelo-salvar">{salvarModelo.isPending ? 'Gravando...' : 'Salvar'}</ActionButton>
        </> : <>
          <HeaderRefreshAction onRefresh={() => q.refetch()} isRefreshing={q.isFetching} lastUpdated={q.dataUpdatedAt || null} dataTestId="modelos-atualizar" tooltipTitle="Recarregar os modelos" />
          {modelo && <ActionButton action="editar" size="sm" onClick={() => setEdicao(Object.fromEntries(Object.entries(modelo.dias).map(([k, v]) => [k, String(v)])))} data-testid="modelo-editar" />}
        </>} />
      {dados && modelo && <Tabs testId="modelos-tabs" ariaLabel="Modelo de cronograma" activeTabId={modelo.id} onTabChange={(id) => { if (salvarModelo.isPending) return; setEscolhido(id); parar(); }} tabs={dados.modelos.map((m) => ({ id: m.id, label: m.nome }))} />}
      {modelo && <div>
        <b style={{ fontSize: '1.3rem', color: 'var(--primary)' }} data-testid="modelo-total">{total} dias úteis</b>
        <div style={fraco}>{modelo.quando}.{modelo.atualizadoEm ? ` Alterado em ${formatDataHoraBR(modelo.atualizadoEm)}${modelo.atualizadoPorNome ? ` por ${modelo.atualizadoPorNome}` : ''}.` : ' Dias de exemplo: confira antes de distribuir o primeiro processo.'}</div>
      </div>}
      {erro && <NoticeBar tone="danger" testId="modelo-erro">{erro}</NoticeBar>}
      <AdminListShell testId="modelo-lista" isLoading={q.isLoading} isError={q.isError} errorTitle="Não foi possível carregar os modelos" errorMessage={mensagemDaLeitura(q.error)} onRetry={() => void q.refetch()}
        isEmpty={!q.isLoading && linhas.length === 0} emptyTitle="Nenhuma atividade neste modelo.">
        <DataTable testId="modelo-atividades" className="data-table-container--flush" data={linhas.map((l, i) => ({ ...l, i }))} keyExtractor={(l) => l.atividade.id} columns={colunas} />
      </AdminListShell>
      {edicao && fora.length > 0 && <div style={{ maxWidth: 420 }}>
        <AppSelect label="Incluir atividade" value="" disabled={salvarModelo.isPending} onChange={(e) => { if (e.target.value) setEdicao({ ...edicao, [e.target.value]: '5' }); }} data-testid="modelo-incluir">
          <option value="">Escolher…</option>
          {fora.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </AppSelect>
      </div>}
    </PageContainer>
  );
};
