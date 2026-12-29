import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck } from 'lucide-react';
import { ActionButton, AppSelect, CampoComPesquisa, DataTable, Modal, NoticeBar, PageContainer, PageHeader, StatusBadge, SummaryBar, useConfirmDialog, useToast, type Column } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useDefinirUnidadeNaColeta, useVinculosDemandas } from '../../hooks/useDemandasVinculos';
import { useDepartments } from '../../hooks/useDepartments';
import { useUsers } from '../../hooks/useUsers';
import type { VinculoDaColeta } from '../../services/demandasVinculosService';
import type { InternalDepartment } from '../../services/unitService';
import { UNASSIGNED_ROLE_ID } from '../../types/user';
import { unidadesAbaixo } from '../../utils/unidadesInternas';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { semAcento } from './demandas/demandasEstado';
import { pilha, texto } from './demandas/demandasEstilos';
import { Detalhe } from './demandas/demandasUi';

interface UnidadeComPessoas { unidade: InternalDepartment; pessoas: VinculoDaColeta[] }
interface Linha extends UnidadeComPessoas { abaixo: UnidadeComPessoas[] }

const nomes = (ps: VinculoDaColeta[]) => ps.map((p) => (p.ativo ? p.nome : `${p.nome} (acesso desativado)`)).join(', ');

function situacao(l: Linha): { label: string; variant: 'danger' | 'success' } {
  if (l.pessoas.some((p) => p.ativo)) return { label: 'Com Requisitante', variant: 'success' };
  return { label: l.pessoas.length ? 'Acesso desativado' : 'Sem Requisitante', variant: 'danger' };
}

/**
 * Ajustes › Pontos focais: as pessoas de cada unidade na coleta de demandas (migration 366). Cada pessoa é ligada a uma unidade, com
 * qualquer perfil: em todas ela é Demandante; na unidade requisitante (marcada em Unidades Internas), também é Requisitante. Só o
 * administrador liga; o gestor de PCA consulta.
 */
export const PontosFocaisPage: React.FC = () => {
  const navigate = useNavigate();
  const { role } = useAuth();
  const podeLigar = role === 'admin';
  const unidades = useDepartments();
  const vinculos = useVinculosDemandas();
  const [aberta, setAberta] = useState<string | null>(null);

  const comPessoas = (u: InternalDepartment): UnidadeComPessoas => ({ unidade: u, pessoas: (vinculos.data ?? []).filter((v) => v.unidadeId === u.id) });
  const vale = (l: UnidadeComPessoas) => l.unidade.ativo || l.pessoas.length > 0;
  const linhas: Linha[] = (unidades.data ?? [])
    .filter((u) => u.requisitante)
    .map((u) => ({ ...comPessoas(u), abaixo: unidadesAbaixo(unidades.data ?? [], u.id).map(comPessoas).filter(vale) }))
    .filter(vale);
  const abaixo = linhas.flatMap((l) => l.abaixo);
  const linhaAberta = linhas.find((l) => l.unidade.id === aberta);

  const colunas: Column<Linha>[] = [
    { key: 'unidade', header: 'Unidade requisitante', priority: 'primary', sortValue: (l) => l.unidade.sigla, render: (l) => <><strong>{l.unidade.sigla}</strong><Detalhe>{l.unidade.nomeCompleto}</Detalhe></> },
    { key: 'requisitantes', header: 'Requisitantes', render: (l) => nomes(l.pessoas) || '—' },
    { key: 'demandantes', header: 'Demandantes das unidades abaixo', render: (l) => (
      <>{nomes(l.abaixo.flatMap((c) => c.pessoas)) || '—'}
        <Detalhe>{l.abaixo.length ? `${l.abaixo.filter((c) => c.pessoas.length > 0).length} de ${l.abaixo.length} ${l.abaixo.length === 1 ? 'unidade' : 'unidades'} com Demandante` : 'Nenhuma unidade abaixo'}</Detalhe></>
    ) },
    { key: 'sit', header: 'Situação', sortValue: (l) => situacao(l).label, render: (l) => <StatusBadge size="sm" {...situacao(l)} /> }
  ];
  const erro = unidades.error ?? vinculos.error;
  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Pontos focais"
        subtitle="Quem coloca as demandas e quem forma os DFDs em cada unidade interna."
        hint="Demandante: coloca as demandas da unidade a que é ligado. Requisitante: é ligado a uma unidade requisitante; além de colocar demandas, recebe as das unidades abaixo e forma os DFDs."
        icon={<UserCheck size={26} color="var(--primary)" aria-hidden="true" />}
        actions={podeLigar && <ActionButton action="abrir" label="Unidades Internas" onClick={() => navigate('/admin/departamentos')} />}
      />
      <SummaryBar testId="demandas-pf-resumo" items={[
        { label: 'Unidades com Requisitante', value: `${linhas.filter((l) => l.pessoas.some((p) => p.ativo)).length} de ${linhas.length}`, unit: '' },
        { label: 'Unidades abaixo com Demandante', value: `${abaixo.filter((c) => c.pessoas.length > 0).length} de ${abaixo.length}`, unit: '' }
      ]} />
      <p style={texto}>
        {podeLigar
          ? 'A unidade define o papel: quem é ligado à unidade requisitante é Demandante e Requisitante; quem é ligado a uma unidade abaixo dela é Demandante. Ligar a pessoa não muda o acesso dela ao resto do sistema.'
          : 'Só o coordenador da CGLIC liga as pessoas às unidades. Abra a linha para ver quem é de cada unidade.'}
      </p>
      <AdminListShell isLoading={unidades.isLoading || vinculos.isLoading} isError={Boolean(erro)} errorTitle="Não foi possível carregar os pontos focais" errorMessage={erro?.message}
        onRetry={() => { void unidades.refetch(); void vinculos.refetch(); }} isEmpty={linhas.length === 0} emptyTitle="Nenhuma unidade requisitante"
        emptyDescription="Em Ajustes › Unidades Internas, marque quais unidades formam o DFD. Elas aparecem aqui.">
        <DataTable<Linha> className="data-table-container--flush" testId="demandas-pontos-focais" data={linhas} keyExtractor={(l) => l.unidade.id} columns={colunas} expandLabel={(l) => `Unidades abaixo de ${l.unidade.nomeCompleto}`}
          renderExpanded={(l) => l.abaixo.length === 0 ? <p style={texto}>Nenhuma unidade envia demandas para esta. Em Unidades Internas, a coluna Ligada a define quem fica abaixo.</p> : (
            <ul style={{ ...texto, paddingLeft: '1.2rem' }}>
              {l.abaixo.map((c) => <li key={c.unidade.id}>{c.unidade.sigla} · {c.unidade.nomeCompleto}: {nomes(c.pessoas) || 'sem Demandante'}</li>)}
            </ul>
          )}
          rowActions={podeLigar ? (l) => <ActionButton action="atribuir" size="sm" label="Pessoas" aria-label={`Pessoas de ${l.unidade.sigla}`} onClick={() => setAberta(l.unidade.id)} /> : undefined} />
      </AdminListShell>
      {linhaAberta && <PessoasModal linha={linhaAberta} vinculos={vinculos.data ?? []} unidades={unidades.data ?? []} onClose={() => setAberta(null)} />}
    </PageContainer>
  );
};

/** Liga e desliga as pessoas da unidade requisitante e das unidades abaixo dela. Cada ação grava na hora. */
const PessoasModal: React.FC<{ linha: Linha; vinculos: VinculoDaColeta[]; unidades: InternalDepartment[]; onClose: () => void }> = ({ linha, vinculos, unidades, onClose }) => {
  const usuarios = useUsers();
  const gravar = useDefinirUnidadeNaColeta();
  const toast = useToast();
  const confirm = useConfirmDialog();
  const [pessoa, setPessoa] = useState('');
  const [unidadeId, setUnidadeId] = useState(linha.unidade.ativo ? linha.unidade.id : '');
  const [erro, setErro] = useState('');

  const grupo: UnidadeComPessoas[] = [linha, ...linha.abaixo];
  const ligadas = grupo.flatMap((g) => g.pessoas.map((p) => ({ ...p, unidade: g.unidade })));
  const siglaDe = (id?: string) => unidades.find((u) => u.id === id)?.sigla;
  const unidadeAtual = (userId: string) => siglaDe(vinculos.find((v) => v.userId === userId)?.unidadeId);
  const opcoes = (usuarios.data ?? [])
    .filter((u) => u.ativo && u.perfil !== UNASSIGNED_ROLE_ID)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((u) => ({ id: u.id, titulo: u.nome, detalhe: `${u.email}${unidadeAtual(u.id) ? ` · hoje em ${unidadeAtual(u.id)}` : ''}` }));
  const escolhida = opcoes.find((o) => o.id === pessoa) ?? null;

  const enviar = (userId: string, destino: string | null, aviso: string) => {
    setErro('');
    gravar.mutate({ userId, unidadeId: destino }, {
      onSuccess: () => { toast.success(aviso); setPessoa(''); },
      onError: (e: Error) => setErro(e.message)
    });
  };
  const ligar = async () => {
    if (!escolhida || !unidadeId) { setErro('Escolha a pessoa e a unidade.'); return; }
    const [de, para] = [unidadeAtual(escolhida.id), siglaDe(unidadeId)];
    if (de === para) { setErro(`${escolhida.titulo} já é de ${para}.`); return; }
    if (de && !(await confirm({ title: 'Mudar a pessoa de unidade?', message: `${escolhida.titulo} sai de ${de} e passa para ${para}. Cada pessoa fica em uma unidade só.`, confirmLabel: 'Mudar' }))) return;
    enviar(escolhida.id, unidadeId, `${escolhida.titulo} ligada a ${para}.`);
  };
  const desligar = async (p: (typeof ligadas)[number]) => {
    if (!(await confirm({ title: 'Desligar a pessoa?', message: `${p.nome} deixa de colocar e de receber demandas por ${p.unidade.sigla}. O perfil dela no sistema não muda, e as demandas ficam.`, confirmLabel: 'Desligar' }))) return;
    enviar(p.userId, null, `${p.nome} desligada de ${p.unidade.sigla}.`);
  };
  return (
    <Modal isOpen onClose={onClose} size="lg" title={`Pessoas · ${linha.unidade.sigla}`} subtitle={linha.unidade.nomeCompleto} testId="demandas-pf-janela" footer={<ActionButton action="fechar" onClick={onClose} />}>
      <div style={pilha}>
        <DataTable testId="demandas-pf-pessoas" data={ligadas} keyExtractor={(p) => p.userId} emptyMessage="Ninguém ligado ainda."
          columns={[
            { key: 'nome', header: 'Pessoa', priority: 'primary', render: (p) => <><strong>{p.nome}</strong><Detalhe>{p.email}{!p.ativo && ' · acesso desativado'}</Detalhe></> },
            { key: 'unidade', header: 'Unidade', render: (p) => p.unidade.sigla },
            { key: 'papel', header: 'Papel', render: (p) => (p.unidade.requisitante ? 'Demandante e Requisitante' : 'Demandante') }
          ]}
          rowActions={(p) => <ActionButton action="desvincular" size="sm" label="Desligar" aria-label={`Desligar ${p.nome}`} disabled={gravar.isPending} onClick={() => void desligar(p)} />} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', alignItems: 'end' }}>
          <CampoComPesquisa label="Pessoa" escolhida={escolhida} onEscolher={(id) => { setPessoa(id); setErro(''); }} placeholderDaPesquisa="Buscar por nome ou e-mail..." testId="demandas-pf-pessoa" disabled={usuarios.isLoading}
            pesquisar={(t) => opcoes.filter((o) => semAcento(`${o.titulo} ${o.detalhe}`).includes(semAcento(t)))} />
          <AppSelect label="Unidade" value={unidadeId} onChange={(e) => { setUnidadeId(e.target.value); setErro(''); }} data-testid="demandas-pf-unidade">
            {!linha.unidade.ativo && <option value="">Escolha a unidade</option>}
            {grupo.filter((g) => g.unidade.ativo).map((g) => <option key={g.unidade.id} value={g.unidade.id}>{g.unidade.sigla}{g.unidade.requisitante ? ' (requisitante)' : ''}</option>)}
          </AppSelect>
          <div><ActionButton action="vincular" label="Ligar à unidade" disabled={gravar.isPending || !pessoa} onClick={() => void ligar()} data-testid="demandas-pf-ligar" /></div>
        </div>
        <p style={texto}>A pessoa não está na lista? Cadastre em Ajustes › Usuários. Quem só vai usar a coleta entra com o perfil Demandante.</p>
        {usuarios.isError && <NoticeBar tone="danger">Não foi possível carregar as pessoas: {usuarios.error.message}</NoticeBar>}
        {erro && <NoticeBar tone="danger" testId="demandas-pf-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
