import React, { useState } from 'react';
import { ActionButton, AppInput, DataTable, Modal, NoticeBar, StatusBadge, SummaryBar, type Column } from '../../../design-system';
import { AdminListShell } from '../../admin/shared/AdminListShell';
import { ESTRUTURA_SENASP, type DiretoriaSenasp } from './estruturaSenasp';
import { siglaDaUnidade, type PontoFocal } from './demandasEstado';
import { gradeDeCampos, pilha, texto } from './demandasEstilos';
import { Detalhe, type VisaoProps } from './demandasUi';

const VAZIO: PontoFocal = { titular: '', email: '', substituto: '', emailSubstituto: '' };

/** A CGLIC vincula o ponto focal (titular e substituto) de cada Diretoria. O cadastro das unidades fica em Unidades Internas. */
export const PontosFocais: React.FC<VisaoProps> = ({ estado, mudar }) => {
  const [aberta, setAberta] = useState<DiretoriaSenasp | null>(null);
  const com = ESTRUTURA_SENASP.filter((u) => estado.pontosFocais[u.sigla]);
  const colunas: Column<DiretoriaSenasp>[] = [
    { key: 'unidade', header: 'Unidade', priority: 'primary', render: (u) => <><strong>{siglaDaUnidade(u.sigla)}</strong><Detalhe>{u.nome}</Detalhe></> },
    { key: 'coords', header: 'Coordenações', align: 'right', render: (u) => u.coordenacoes.length },
    { key: 'titular', header: 'Ponto focal', render: (u) => estado.pontosFocais[u.sigla]?.titular || '—' },
    { key: 'substituto', header: 'Substituto', render: (u) => estado.pontosFocais[u.sigla]?.substituto || '—' },
    { key: 'sit', header: 'Situação', render: (u) => { const p = estado.pontosFocais[u.sigla]; return <StatusBadge size="sm" label={!p ? 'Sem ponto focal' : p.substituto ? 'Completo' : 'Sem substituto'} variant={!p ? 'danger' : p.substituto ? 'success' : 'warning'} />; } }
  ];
  return (
    <>
      <SummaryBar testId="demandas-pf-resumo" items={[
        { label: 'Unidades com ponto focal', value: `${com.length} de ${ESTRUTURA_SENASP.length}`, unit: '' },
        { label: 'Sem substituto', value: String(com.filter((u) => !estado.pontosFocais[u.sigla].substituto).length), unit: '' },
        { label: 'Coordenações atendidas', value: `${com.reduce((t, u) => t + u.coordenacoes.length, 0)} de ${ESTRUTURA_SENASP.reduce((t, u) => t + u.coordenacoes.length, 0)}`, unit: '' }
      ]} />
      <p style={texto}>Só o ponto focal recebe as demandas das Coordenações da Diretoria, monta os DFDs e registra o lançamento no PGC. Sem ele, as demandas ficam em rascunho. Abra a linha para ver as Coordenações.</p>
      <AdminListShell>
        <DataTable<DiretoriaSenasp> className="data-table-container--flush" testId="demandas-pontos-focais" data={ESTRUTURA_SENASP} keyExtractor={(u) => u.sigla} columns={colunas} expandLabel={(u) => `Coordenações de ${u.nome}`}
          renderExpanded={(u) => <ul style={{ ...texto, paddingLeft: '1.2rem' }}>{u.coordenacoes.map((c) => <li key={c.nome}>{c.nome}{c.cg && ` · ${c.cg}`}</li>)}</ul>}
          rowActions={(u) => estado.pontosFocais[u.sigla]
            ? <ActionButton action="editar" size="sm" aria-label={`Editar o ponto focal: ${siglaDaUnidade(u.sigla)}`} onClick={() => setAberta(u)} />
            : <ActionButton action="atribuir" size="sm" label="Vincular ponto focal" aria-label={`Vincular ponto focal: ${siglaDaUnidade(u.sigla)}`} onClick={() => setAberta(u)} />} />
      </AdminListShell>
      {aberta && (
        <PontoFocalModal unidade={aberta} atual={estado.pontosFocais[aberta.sigla]} onClose={() => setAberta(null)}
          onSalvar={(p) => { mudar({ ...estado, pontosFocais: { ...estado.pontosFocais, [aberta.sigla]: p } }); setAberta(null); }}
          onDesvincular={() => { mudar({ ...estado, pontosFocais: Object.fromEntries(Object.entries(estado.pontosFocais).filter(([s]) => s !== aberta.sigla)) }); setAberta(null); }} />
      )}
    </>
  );
};

const PontoFocalModal: React.FC<{ unidade: DiretoriaSenasp; atual?: PontoFocal; onClose: () => void; onSalvar: (p: PontoFocal) => void; onDesvincular: () => void }> = ({ unidade, atual, onClose, onSalvar, onDesvincular }) => {
  const [p, setP] = useState<PontoFocal>(atual ?? VAZIO);
  const [erro, setErro] = useState('');
  const campo = (k: keyof PontoFocal) => ({ value: p[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setP({ ...p, [k]: e.target.value }); setErro(''); } });
  const salvar = () => {
    if (!p.titular.trim() || !p.email.trim()) { setErro('Informe o nome e o e-mail do titular.'); return; }
    if (p.substituto.trim() && !p.emailSubstituto.trim()) { setErro('Informe o e-mail do substituto.'); return; }
    onSalvar(p);
  };
  return (
    <Modal isOpen onClose={onClose} size="lg" title={`Ponto focal · ${siglaDaUnidade(unidade.sigla)}`} subtitle={unidade.nome} testId="demandas-pf-janela"
      footer={<>{atual && <ActionButton action="desvincular" onClick={onDesvincular} />}<ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" onClick={salvar} data-testid="demandas-pf-salvar" /></>}>
      <div style={pilha}>
        <NoticeBar tone="info">Protótipo: use nomes fictícios. Nenhum acesso é criado.</NoticeBar>
        <div style={gradeDeCampos}>
          <AppInput label="Titular" {...campo('titular')} data-testid="demandas-pf-titular" />
          <AppInput label="E-mail do titular" type="email" {...campo('email')} data-testid="demandas-pf-email" />
          <AppInput label="Substituto" {...campo('substituto')} />
          <AppInput label="E-mail do substituto" type="email" {...campo('emailSubstituto')} />
        </div>
        {erro && <NoticeBar tone="danger">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
