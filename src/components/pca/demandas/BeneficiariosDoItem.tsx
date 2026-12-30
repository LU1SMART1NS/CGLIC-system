import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, NoticeBar } from '../../../design-system';
import { CampoComPesquisa } from '../../../design-system/components/CampoComPesquisa';
import { useBeneficiariosDaColeta } from '../../../hooks/useDemandasColeta';
import { UFS } from '../../../utils/emendasBeneficiarios';
import { distribuido, grupoDaArea, localDe, nomeDe, pesquisarBeneficiarios, repetido, type LinhaDeBeneficiario } from './beneficiarios';
import type { BeneficiarioDoItem } from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { Bloco, Detalhe } from './demandasUi';

const ORDEM_UFS = [...UFS].sort();

interface Props {
  titulo: string;
  linhas: LinhaDeBeneficiario[];
  onMudar: (linhas: LinhaDeBeneficiario[]) => void;
  quantidade: number;
  area: string;
  /** Os do último item da demanda que tem beneficiários. */
  doAnterior: BeneficiarioDoItem[];
}

/** Quem vai receber o item, e quanto cada um recebe. Opcional: o que não for distribuído fica a definir. */
export const BeneficiariosDoItem: React.FC<Props> = ({ titulo, linhas, onMudar, quantidade, area, doAnterior }) => {
  const cadastro = useBeneficiariosDaColeta();
  const [todos, setTodos] = useState(false);
  const [fora, setFora] = useState<{ nome: string; municipio: string; uf: string } | null>(null);
  const [erro, setErro] = useState('');
  const grupo = grupoDaArea(area);
  const filtro = todos ? null : grupo;
  const falta = quantidade - distribuido(linhas);
  const lista = cadastro.data ?? [];

  const incluir = (b: Omit<BeneficiarioDoItem, 'quantidade'>) => { onMudar([...linhas, { ...b, quantidade: falta > 0 ? String(falta) : '' }]); setErro(''); };
  const incluirDeFora = () => {
    if (!fora?.nome.trim() || !fora.uf) { setErro('Informe o nome e a UF do beneficiário.'); return; }
    const novo = { beneficiarioId: null, nome: fora.nome.trim(), sigla: null, municipio: fora.municipio.trim() || null, uf: fora.uf };
    if (repetido(linhas, novo)) { setErro('Este beneficiário já está no item.'); return; }
    incluir(novo);
    setFora(null);
  };
  return (
    <Bloco titulo={titulo} subtitulo="Opcional. Se ainda não sabe, deixe em branco." testId="demandas-beneficiarios">
      {linhas.map((l, n) => (
        <div key={l.beneficiarioId ?? `${l.nome}|${l.municipio}|${l.uf}`} style={{ ...linhaDeBotoes, borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0, fontSize: '0.9rem' }}>
            <strong>{nomeDe(l)}</strong>
            <Detalhe>{[localDe(l), !l.beneficiarioId && 'fora do cadastro: a equipe de Emendas vai conferir'].filter(Boolean).join(' · ')}</Detalhe>
          </div>
          <div style={{ width: '8rem' }}>
            <AppInput label="Quantidade" type="number" min={1} step={1} value={l.quantidade} onChange={(e) => onMudar(linhas.map((x, k) => (k === n ? { ...x, quantidade: e.target.value } : x)))} data-testid={`demandas-beneficiario-qtd-${n}`} />
          </div>
          <ActionButton action="remover" size="sm" aria-label={`Retirar ${l.nome}`} onClick={() => onMudar(linhas.filter((_, k) => k !== n))} />
        </div>
      ))}
      {linhas.length > 0 && <p style={texto} data-testid="demandas-beneficiarios-falta">{falta > 0 ? `Falta definir o destino de ${falta} de ${quantidade}.` : falta === 0 ? 'Toda a quantidade tem destino.' : `Passou da quantidade do item em ${-falta}.`}</p>}
      {cadastro.isError ? <NoticeBar tone="warning">Não foi possível carregar os beneficiários: {cadastro.error.message} <AppButton variant="link" size="sm" onClick={() => void cadastro.refetch()}>Tentar de novo</AppButton></NoticeBar> : (
        <CampoComPesquisa label="Adicionar beneficiário" escolhida={null} disabled={!cadastro.data} placeholderDaPesquisa="Buscar por nome, sigla, cidade ou UF"
          pesquisar={(t) => pesquisarBeneficiarios(lista, t, filtro, linhas).map((b) => ({ id: b.id, titulo: nomeDe(b), detalhe: localDe(b) }))}
          onEscolher={(id) => { const b = lista.find((x) => x.id === id); if (b) incluir({ beneficiarioId: b.id, nome: b.nome, sigla: b.sigla, municipio: b.municipio, uf: b.uf }); }}
          semResultado={filtro ? `Nenhum encontrado em ${area}.` : 'Nenhum beneficiário encontrado.'} testId="demandas-beneficiario"
          rodape={grupo && <><span>{filtro ? `Só ${area}.` : 'Todas as instituições.'}</span><AppButton type="button" variant="link" size="xs" onClick={() => setTodos(!todos)}>{filtro ? 'Mostrar todas' : `Só ${area}`}</AppButton></>} />
      )}
      {fora ? (
        <div style={gradeDeCampos}>
          <AppInput label="Nome do beneficiário" maxLength={200} value={fora.nome} onChange={(e) => setFora({ ...fora, nome: e.target.value })} placeholder="Nome oficial do órgão" data-testid="demandas-beneficiario-nome" />
          <AppInput label="Município (opcional)" maxLength={100} value={fora.municipio} onChange={(e) => setFora({ ...fora, municipio: e.target.value })} />
          <AppSelect label="UF" value={fora.uf} onChange={(e) => setFora({ ...fora, uf: e.target.value })} data-testid="demandas-beneficiario-uf">
            <option value="">Escolha</option>
            {ORDEM_UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </AppSelect>
          <div style={linhaDeBotoes}>
            <ActionButton action="adicionar" size="sm" onClick={incluirDeFora} data-testid="demandas-beneficiario-incluir" />
            <ActionButton action="cancelar" size="sm" onClick={() => { setFora(null); setErro(''); }} />
          </div>
        </div>
      ) : (
        <div style={linhaDeBotoes}>
          {!linhas.length && doAnterior.length > 0 && <AppButton size="sm" variant="outline" onClick={() => onMudar(doAnterior.map((b) => ({ ...b, quantidade: '' })))} data-testid="demandas-beneficiarios-copiar">Usar os mesmos do item anterior</AppButton>}
          <span style={texto}>Não está na lista? <AppButton variant="link" size="sm" onClick={() => setFora({ nome: '', municipio: '', uf: '' })} data-testid="demandas-beneficiario-fora">Peça a inclusão</AppButton></span>
        </div>
      )}
      {erro && <NoticeBar tone="danger">{erro}</NoticeBar>}
    </Bloco>
  );
};
