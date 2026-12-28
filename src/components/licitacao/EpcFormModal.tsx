import React, { useState } from 'react';
import { DEMANDANTE_ROLE_ID } from '../../types/user';
import { ActionButton, AppButton, AppDateInput, AppInput, AppSelect, CampoComPesquisa, NoticeBar, useToast } from '../../design-system';
import { useUsers } from '../../hooks/useUsers';
import { useSalvarEpc } from '../../hooks/useLicitacao';
import { hojeEmBrasilia } from '../../utils/fiscalizacao';
import { PAPEIS, paraBusca, erroDaEquipe, errosDaPortaria, nomeDaEpc, type Epc, type MembroDaEpc, type PapelNaEpc } from '../../utils/licitacao';
import { JanelaDeFormulario } from './JanelaDeFormulario';
import { fraco, grade, mensagemDoErro, tituloDeGrupo } from './estilos';

/** Cadastro da EPC, registro da portaria que faltava e nova portaria (troca de membros). */
export const EpcFormModal: React.FC<{ epc?: Epc; onClose: () => void }> = ({ epc, onClose }) => {
  const toast = useToast();
  const usuarios = useUsers();
  const salvarEpc = useSalvarEpc();
  const hoje = hojeEmBrasilia();
  const [portaria, setPortaria] = useState({ numero: '', data: '', sei: '' });
  const [aguarda, setAguarda] = useState(false);
  const [membros, setMembros] = useState<MembroDaEpc[]>(epc?.membros ?? PAPEIS.filter((p) => p.obrigatorio).map((p) => ({ papel: p.id, userId: '', nome: '' })));
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ativos = (usuarios.data ?? []).filter((u) => u.ativo && u.perfil !== DEMANDANTE_ROLE_ID).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const mudar = (i: number, m: Partial<MembroDaEpc>) => setMembros((l) => l.map((x, k) => (k === i ? { ...x, ...m } : x)));
  const erros = tentou && !aguarda ? errosDaPortaria(portaria, hoje) : {};
  const equipe = erroDaEquipe(membros);
  const validos = membros.filter((m) => m.userId);
  const saem = (epc?.membros ?? []).filter((m) => !validos.some((x) => x.userId === m.userId));

  const salvar = async () => {
    setTentou(true);
    setErro(null);
    if (equipe || (!aguarda && Object.values(errosDaPortaria(portaria, hoje)).some(Boolean))) return;
    try {
      await salvarEpc.mutateAsync({
        id: epc?.id ?? null,
        portaria: aguarda ? null : { numero: portaria.numero.trim(), data: portaria.data, sei: portaria.sei.trim() },
        membros: validos.map((m) => ({ userId: m.userId, papel: m.papel }))
      });
      toast.success(epc ? 'Portaria registrada.' : 'EPC cadastrada.');
      onClose();
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível gravar a EPC. Tente de novo.'));
    }
  };

  return (
    <JanelaDeFormulario testId="epc-form" titulo={!epc ? 'Nova EPC' : epc.portaria ? 'Nova portaria: trocar membros' : 'Registrar a portaria'} sub={epc ? nomeDaEpc(epc) : 'Equipe de Planejamento da Contratação'}
      rotulo={epc ? 'Registrar portaria' : 'Cadastrar EPC'} gravando={salvarEpc.isPending} erro={erro} onSalvar={() => void salvar()} onClose={onClose}>
      {!epc && <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.88rem' }}>
        <input type="checkbox" checked={aguarda} onChange={(e) => setAguarda(e.target.checked)} data-testid="epc-form-aguarda" /> A portaria ainda não saiu
      </label>}
      {aguarda ? <NoticeBar tone="info">A EPC pode começar a trabalhar sem a portaria. Ela fica pendente até você registrar.</NoticeBar> : <div style={grade}>
        <AppInput label="Número da portaria" placeholder="58/2027" value={portaria.numero} onChange={(e) => setPortaria({ ...portaria, numero: e.target.value })} error={erros.numero} data-testid="epc-form-portaria" />
        <AppDateInput label="Publicada em" value={portaria.data} onValueChange={(data) => setPortaria((p) => ({ ...p, data }))} max={hoje} error={erros.data} />
        <AppInput label="Número SEI · Portaria" inputMode="numeric" value={portaria.sei} onChange={(e) => setPortaria({ ...portaria, sei: e.target.value })} error={erros.sei} data-testid="epc-form-sei" />
      </div>}
      <div style={tituloDeGrupo}>Membros <span style={{ ...fraco, fontWeight: 400 }}>· no mínimo três pessoas: agente de contratação, integrante técnico e integrante administrativo</span></div>
      {usuarios.isError && <NoticeBar tone="danger">Não foi possível carregar os usuários do sistema. Feche e tente de novo.</NoticeBar>}
      {membros.map((m, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '0.6rem', alignItems: 'end' }}>
          <div style={{ ...grade, gap: '0.6rem' }}>
          <AppSelect label="Papel" value={m.papel} onChange={(e) => mudar(i, { papel: e.target.value as PapelNaEpc })}>
            {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </AppSelect>
          <CampoComPesquisa label="Pessoa" escolhida={m.userId ? { id: m.userId, titulo: m.nome } : null} disabled={usuarios.isLoading} placeholderDaPesquisa="Buscar por nome ou e-mail"
            pesquisar={(texto) => ativos.filter((u) => paraBusca(`${u.nome} ${u.email}`).includes(paraBusca(texto))).map((u) => ({ id: u.id, titulo: u.nome, detalhe: u.email }))}
            onEscolher={(id) => mudar(i, { userId: id, nome: ativos.find((u) => u.id === id)?.nome ?? '' })} semResultado="Ninguém encontrado. A pessoa precisa ser usuária ativa do sistema." testId={`epc-form-pessoa-${i}`} />
          </div>
          <ActionButton action="remover" iconOnly size="sm" type="button" label="Retirar membro" onClick={() => setMembros((l) => l.filter((_, k) => k !== i))} />
        </div>
      ))}
      <div><AppButton type="button" size="sm" variant="link" onClick={() => setMembros((l) => [...l, { papel: 'TECNICO', userId: '', nome: '' }])} data-testid="epc-form-mais">+ Incluir membro</AppButton></div>
      {tentou && equipe && <NoticeBar tone="danger" testId="epc-form-equipe">{equipe}</NoticeBar>}
      {saem.length > 0 && <NoticeBar tone="warning" testId="epc-form-saem">Com esta portaria, {saem.length === 1 ? 'sai' : 'saem'} da EPC: <b>{saem.map((m) => m.nome).join(', ')}</b>.</NoticeBar>}
    </JanelaDeFormulario>
  );
};
