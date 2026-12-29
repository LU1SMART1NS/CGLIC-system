import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck } from 'lucide-react';
import { ActionButton, AppSelect, DataTable, Modal, NoticeBar, PageContainer, PageHeader, StatusBadge, SummaryBar, useConfirmDialog, useToast, type Column } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useDefinirPontoFocal, useVinculosDemandas } from '../../hooks/useDemandasVinculos';
import { useDepartments } from '../../hooks/useDepartments';
import { useUsers } from '../../hooks/useUsers';
import type { VinculoDaColeta } from '../../services/demandasVinculosService';
import type { InternalDepartment } from '../../services/unitService';
import { UNASSIGNED_ROLE_ID, type SystemUser } from '../../types/user';
import { coordenacoesDaDiretoria } from '../../utils/unidadesInternas';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { gradeDeCampos, pilha, texto } from './demandas/demandasEstilos';
import { Detalhe } from './demandas/demandasUi';

interface LinhaDiretoria {
  unidade: InternalDepartment;
  titular?: VinculoDaColeta;
  substituto?: VinculoDaColeta;
  coordenacoes: Array<{ unidade: InternalDepartment; pessoas: VinculoDaColeta[] }>;
}

const Pessoa: React.FC<{ v?: VinculoDaColeta }> = ({ v }) => v ? <>{v.nome}<Detalhe>{v.email}{!v.ativo && ' · acesso desativado'}</Detalhe></> : <>—</>;

function situacao(l: LinhaDiretoria): { label: string; variant: 'danger' | 'warning' | 'success' } {
  if (!l.titular) return { label: 'Sem Requisitante', variant: 'danger' };
  if (!l.titular.ativo || l.substituto?.ativo === false) return { label: 'Acesso desativado', variant: 'danger' };
  return l.substituto ? { label: 'Completo', variant: 'success' } : { label: 'Sem substituto', variant: 'warning' };
}

/**
 * Ajustes › Pontos focais: as pessoas de cada unidade interna na coleta de demandas (migration 362). O Demandante coloca as
 * demandas da Coordenação dele e é ligado em Usuários, com o perfil; o Requisitante (titular e substituto) junta as demandas da
 * Diretoria e forma os DFDs, e é escolhido aqui. Só o administrador escolhe; o gestor de PCA consulta.
 */
export const PontosFocaisPage: React.FC = () => {
  const navigate = useNavigate();
  const { role } = useAuth();
  const podeEscolher = role === 'admin';
  const unidades = useDepartments();
  const vinculos = useVinculosDemandas();
  const [aberta, setAberta] = useState<LinhaDiretoria | null>(null);

  const daUnidade = (id: string, papel: VinculoDaColeta['papel']) => (vinculos.data ?? []).filter((v) => v.unidadeId === id && v.papel === papel);
  const linhas: LinhaDiretoria[] = (unidades.data ?? [])
    .filter((u) => u.tipo === 'diretoria' && (u.ativo || daUnidade(u.id, 'TITULAR').length > 0))
    .map((u) => ({
      unidade: u,
      titular: daUnidade(u.id, 'TITULAR')[0],
      substituto: daUnidade(u.id, 'SUBSTITUTO')[0],
      coordenacoes: coordenacoesDaDiretoria(unidades.data ?? [], u.id).map((c) => ({ unidade: c, pessoas: daUnidade(c.id, 'COORDENACAO') }))
    }));
  const com = linhas.filter((l) => l.titular);
  const coordenacoes = linhas.flatMap((l) => l.coordenacoes);

  const colunas: Column<LinhaDiretoria>[] = [
    { key: 'unidade', header: 'Unidade', priority: 'primary', render: (l) => <><strong>{l.unidade.sigla}</strong><Detalhe>{l.unidade.nomeCompleto}</Detalhe></> },
    { key: 'demandantes', header: 'Demandantes', render: (l) => {
      const com = l.coordenacoes.filter((c) => c.pessoas.length > 0);
      return <>{com.flatMap((c) => c.pessoas.map((p) => p.nome)).join(', ') || '—'}
        <Detalhe>{l.coordenacoes.length ? `${com.length} de ${l.coordenacoes.length} ${l.coordenacoes.length === 1 ? 'Coordenação' : 'Coordenações'}` : 'Sem Coordenação cadastrada'}</Detalhe></>;
    } },
    { key: 'titular', header: 'Requisitante', render: (l) => <Pessoa v={l.titular} /> },
    { key: 'substituto', header: 'Substituto', render: (l) => <Pessoa v={l.substituto} /> },
    { key: 'sit', header: 'Situação', render: (l) => <StatusBadge size="sm" {...situacao(l)} /> }
  ];
  const erro = unidades.error ?? vinculos.error;
  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <PageHeader
        title="Pontos focais"
        subtitle="Quem coloca as demandas e quem forma os DFDs em cada unidade interna."
        hint="Demandante: cadastra as demandas da Coordenação dele. Requisitante: aceita as demandas da Diretoria e junta tudo para formar os DFDs."
        icon={<UserCheck size={26} color="var(--primary)" aria-hidden="true" />}
        actions={podeEscolher && <ActionButton action="abrir" label="Usuários" onClick={() => navigate('/admin/usuarios')} />}
      />
      <SummaryBar testId="demandas-pf-resumo" items={[
        { label: 'Unidades com Requisitante', value: `${com.length} de ${linhas.length}`, unit: '' },
        { label: 'Sem substituto', value: String(com.filter((l) => !l.substituto).length), unit: '' },
        { label: 'Coordenações com Demandante', value: `${coordenacoes.filter((c) => c.pessoas.length > 0).length} de ${coordenacoes.length}`, unit: '' }
      ]} />
      <p style={texto}>
        {podeEscolher
          ? 'O Requisitante é escolhido aqui, entre as pessoas cadastradas. O Demandante é ligado em Ajustes › Usuários: escolha o perfil Demandante e a Coordenação. Abra a linha para ver quem é de cada Coordenação.'
          : 'Só o coordenador da CGLIC escolhe o Requisitante e liga o Demandante à Coordenação. Abra a linha para ver quem é de cada Coordenação.'}
      </p>
      <AdminListShell isLoading={unidades.isLoading || vinculos.isLoading} isError={Boolean(erro)} errorTitle="Não foi possível carregar os pontos focais" errorMessage={erro?.message}
        onRetry={() => { void unidades.refetch(); void vinculos.refetch(); }} isEmpty={linhas.length === 0} emptyTitle="Nenhuma Diretoria cadastrada"
        emptyDescription="Em Ajustes › Unidades Internas, cadastre as Diretorias e o Gabinete com o tipo de cada um. Eles aparecem aqui.">
        <DataTable<LinhaDiretoria> className="data-table-container--flush" testId="demandas-pontos-focais" data={linhas} keyExtractor={(l) => l.unidade.id} columns={colunas} expandLabel={(l) => `Coordenações de ${l.unidade.nomeCompleto}`}
          renderExpanded={(l) => l.coordenacoes.length === 0 ? <p style={texto}>Nenhuma Coordenação ligada a esta unidade em Unidades Internas.</p> : (
            <ul style={{ ...texto, paddingLeft: '1.2rem' }}>
              {l.coordenacoes.map((c) => <li key={c.unidade.id}>{c.unidade.sigla} · {c.unidade.nomeCompleto}: {c.pessoas.map((p) => (p.ativo ? p.nome : `${p.nome} (acesso desativado)`)).join(', ') || 'sem Demandante'}</li>)}
            </ul>
          )}
          rowActions={podeEscolher ? (l) => l.titular
            ? <ActionButton action="editar" size="sm" aria-label={`Editar o Requisitante: ${l.unidade.sigla}`} onClick={() => setAberta(l)} />
            : <ActionButton action="atribuir" size="sm" label="Escolher Requisitante" aria-label={`Escolher Requisitante: ${l.unidade.sigla}`} onClick={() => setAberta(l)} /> : undefined} />
      </AdminListShell>
      {aberta && <PontoFocalModal linha={aberta} vinculos={vinculos.data ?? []} onClose={() => setAberta(null)} />}
    </PageContainer>
  );
};

/** Quem pode ser escolhido: com perfil, com acesso ativo e sem ser Requisitante de outra unidade; mais quem já está gravado nesta. */
function pessoasParaEscolher(usuarios: SystemUser[], vinculos: VinculoDaColeta[], unidadeId: string): SystemUser[] {
  const focais = new Map(vinculos.filter((v) => v.papel !== 'COORDENACAO').map((v) => [v.userId, v.unidadeId]));
  return usuarios
    .filter((u) => focais.get(u.id) === unidadeId || (u.ativo && u.perfil !== UNASSIGNED_ROLE_ID && !focais.has(u.id)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const PontoFocalModal: React.FC<{ linha: LinhaDiretoria; vinculos: VinculoDaColeta[]; onClose: () => void }> = ({ linha, vinculos, onClose }) => {
  const { unidade } = linha;
  const usuarios = useUsers();
  const gravar = useDefinirPontoFocal();
  const toast = useToast();
  const confirm = useConfirmDialog();
  const [titular, setTitular] = useState(linha.titular?.userId ?? '');
  const [substituto, setSubstituto] = useState(linha.substituto?.userId ?? '');
  const [erro, setErro] = useState('');
  const pessoas = pessoasParaEscolher(usuarios.data ?? [], vinculos, unidade.id);

  const enviar = (t: string | null, s: string | null, aviso: string) => {
    setErro('');
    gravar.mutate({ unidadeId: unidade.id, titular: t, substituto: s }, {
      onSuccess: () => { toast.success(aviso); onClose(); },
      onError: (e: Error) => setErro(e.message)
    });
  };
  const salvar = () => {
    if (!titular) { setErro('Escolha o titular.'); return; }
    if (titular === substituto) { setErro('O titular e o substituto precisam ser pessoas diferentes.'); return; }
    enviar(titular, substituto || null, `Requisitante de ${unidade.sigla} gravado.`);
  };
  const desvincular = async () => {
    if (!(await confirm({ title: 'Tirar o Requisitante?', message: `${unidade.sigla} fica sem titular e sem substituto. O acesso das pessoas ao sistema não muda.`, confirmLabel: 'Tirar' }))) return;
    enviar(null, null, `${unidade.sigla} ficou sem Requisitante.`);
  };
  const opcoes = (fora: string) => pessoas.filter((p) => p.id !== fora).map((p) => <option key={p.id} value={p.id}>{p.nome} · {p.email}</option>);
  return (
    <Modal isOpen onClose={onClose} size="lg" title={`Requisitante · ${unidade.sigla}`} subtitle={unidade.nomeCompleto} testId="demandas-pf-janela"
      footer={<>{linha.titular && <ActionButton action="desvincular" onClick={() => void desvincular()} disabled={gravar.isPending} />}<ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" onClick={salvar} disabled={gravar.isPending || usuarios.isLoading} data-testid="demandas-pf-salvar" /></>}>
      <div style={pilha}>
        <div style={gradeDeCampos}>
          <AppSelect label="Titular" value={titular} onChange={(e) => { setTitular(e.target.value); setErro(''); }} data-testid="demandas-pf-titular">
            <option value="">{usuarios.isLoading ? 'Carregando pessoas…' : 'Escolha uma pessoa'}</option>
            {opcoes(substituto)}
          </AppSelect>
          <AppSelect label="Substituto (opcional)" value={substituto} onChange={(e) => { setSubstituto(e.target.value); setErro(''); }} data-testid="demandas-pf-substituto">
            <option value="">Sem substituto</option>
            {opcoes(titular)}
          </AppSelect>
        </div>
        <p style={texto}>A pessoa não está na lista? Cadastre em Ajustes › Usuários. Cada pessoa é Requisitante de uma unidade só.</p>
        {usuarios.isError && <NoticeBar tone="danger">Não foi possível carregar as pessoas: {usuarios.error.message}</NoticeBar>}
        {erro && <NoticeBar tone="danger" testId="demandas-pf-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
