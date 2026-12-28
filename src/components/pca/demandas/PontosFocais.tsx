import React, { useState } from 'react';
import { ActionButton, AppSelect, DataTable, Modal, NoticeBar, StatusBadge, SummaryBar, useConfirmDialog, useToast, type Column } from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { useDefinirPontoFocal, useVinculosDemandas } from '../../../hooks/useDemandasVinculos';
import { useDepartments } from '../../../hooks/useDepartments';
import { useUsers } from '../../../hooks/useUsers';
import type { VinculoDaColeta } from '../../../services/demandasVinculosService';
import type { InternalDepartment } from '../../../services/unitService';
import { UNASSIGNED_ROLE_ID, type SystemUser } from '../../../types/user';
import { coordenacoesDaDiretoria } from '../../../utils/unidadesInternas';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { gradeDeCampos, pilha, texto } from './demandasEstilos';
import { Detalhe } from './demandasUi';

interface LinhaDiretoria {
  unidade: InternalDepartment;
  titular?: VinculoDaColeta;
  substituto?: VinculoDaColeta;
  coordenacoes: Array<{ unidade: InternalDepartment; pessoas: VinculoDaColeta[] }>;
}

const Pessoa: React.FC<{ v?: VinculoDaColeta }> = ({ v }) => v ? <>{v.nome}<Detalhe>{v.email}{!v.ativo && ' · acesso desativado'}</Detalhe></> : <>—</>;

function situacao(l: LinhaDiretoria): { label: string; variant: 'danger' | 'warning' | 'success' } {
  if (!l.titular) return { label: 'Sem ponto focal', variant: 'danger' };
  if (!l.titular.ativo || l.substituto?.ativo === false) return { label: 'Acesso desativado', variant: 'danger' };
  return l.substituto ? { label: 'Completo', variant: 'success' } : { label: 'Sem substituto', variant: 'warning' };
}

/**
 * Ponto focal (titular e substituto) de cada Diretoria, gravado no banco (migration 362). Só o administrador escolhe, entre
 * pessoas já cadastradas em Usuários; o gestor de PCA consulta. As unidades vêm de Unidades Internas.
 */
export const PontosFocais: React.FC = () => {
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
    { key: 'coords', header: 'Coordenações', align: 'right', render: (l) => l.coordenacoes.length },
    { key: 'titular', header: 'Ponto focal', render: (l) => <Pessoa v={l.titular} /> },
    { key: 'substituto', header: 'Substituto', render: (l) => <Pessoa v={l.substituto} /> },
    { key: 'sit', header: 'Situação', render: (l) => <StatusBadge size="sm" {...situacao(l)} /> }
  ];
  const erro = unidades.error ?? vinculos.error;
  return (
    <>
      <SummaryBar testId="demandas-pf-resumo" items={[
        { label: 'Unidades com ponto focal', value: `${com.length} de ${linhas.length}`, unit: '' },
        { label: 'Sem substituto', value: String(com.filter((l) => !l.substituto).length), unit: '' },
        { label: 'Coordenações com Demandante', value: `${coordenacoes.filter((c) => c.pessoas.length > 0).length} de ${coordenacoes.length}`, unit: '' }
      ]} />
      <p style={texto}>
        {podeEscolher
          ? 'Escolha o ponto focal entre as pessoas já cadastradas em Usuários; ali também se dá o perfil Demandante e se escolhe a Coordenação de cada um. Abra a linha para ver as Coordenações e as pessoas.'
          : 'Só o administrador escolhe o ponto focal e dá acesso às Coordenações. Abra a linha para ver as Coordenações e as pessoas.'}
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
            ? <ActionButton action="editar" size="sm" aria-label={`Editar o ponto focal: ${l.unidade.sigla}`} onClick={() => setAberta(l)} />
            : <ActionButton action="atribuir" size="sm" label="Escolher ponto focal" aria-label={`Escolher ponto focal: ${l.unidade.sigla}`} onClick={() => setAberta(l)} /> : undefined} />
      </AdminListShell>
      {aberta && <PontoFocalModal linha={aberta} vinculos={vinculos.data ?? []} onClose={() => setAberta(null)} />}
    </>
  );
};

/** Quem pode ser escolhido: com perfil, com acesso ativo e sem ser ponto focal de outra unidade; mais quem já está gravado nesta. */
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
    enviar(titular, substituto || null, `Ponto focal de ${unidade.sigla} gravado.`);
  };
  const desvincular = async () => {
    if (!(await confirm({ title: 'Tirar o ponto focal?', message: `${unidade.sigla} fica sem titular e sem substituto. O acesso das pessoas ao sistema não muda.`, confirmLabel: 'Tirar' }))) return;
    enviar(null, null, `${unidade.sigla} ficou sem ponto focal.`);
  };
  const opcoes = (fora: string) => pessoas.filter((p) => p.id !== fora).map((p) => <option key={p.id} value={p.id}>{p.nome} · {p.email}</option>);
  return (
    <Modal isOpen onClose={onClose} size="lg" title={`Ponto focal · ${unidade.sigla}`} subtitle={unidade.nomeCompleto} testId="demandas-pf-janela"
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
        <p style={texto}>A pessoa não está na lista? Cadastre em Ajustes › Usuários. Cada pessoa é ponto focal de uma unidade só.</p>
        {usuarios.isError && <NoticeBar tone="danger">Não foi possível carregar as pessoas: {usuarios.error.message}</NoticeBar>}
        {erro && <NoticeBar tone="danger" testId="demandas-pf-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
