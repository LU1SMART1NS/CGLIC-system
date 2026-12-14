import React, { useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton, AppDateInput, AppSelect, AppTextarea, NoticeBar } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import { useGravarPlanejamentoPca } from '../../hooks/usePca';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { formatCurrency } from '../../utils/format';
import { dataBR } from '../../utils/pcaDetector';
import {
  ROTULO_COMPLEXIDADE,
  TEXTO_DO_AVISO,
  avisosDoPlanejamento,
  prazoSugerido,
  rotuloCategoria,
  type ComplexidadePca,
  type ContratacaoNaConsolidacao
} from '../../utils/pcaConsolidacao';
import { fraco, plural, rotaDoDfd } from './pcaTriagem';
import { PublicadoDaContratacao } from './PublicadoDaContratacao';
import type { AlteracaoDoPublicado, ConferenciaDaContratacao, ItemPublicado } from '../../utils/pcaPublicado';

const linhaInfo: React.CSSProperties = { display: 'flex', gap: '0.5rem', fontSize: '0.85rem', flexWrap: 'wrap' };

/**
 * Planejamento de uma contratação do PCA (entrega 3, migration 340): complexidade e prazo para a área mandar o ETP e
 * o TR à CGLIC, com as sugestões e os avisos. A consulta só lê. Embaixo, o PCA publicado (entrega 4, migration 341).
 */
export const PlanejamentoContratacaoModal: React.FC<{
  linha: ContratacaoNaConsolidacao;
  podeGravar: boolean;
  onClose: () => void;
  /** PCA publicado (entrega 4): a conferência e o histórico desta contratação. */
  publicado?: { conferencia: ConferenciaDaContratacao | null; historico: AlteracaoDoPublicado[]; itens: Map<string, ItemPublicado>; lidoEm: string | null };
}> = ({ linha, podeGravar, onClose, publicado }) => {
  const { contratacao: c, resumo, planejamento: p } = linha;
  const toast = useToast();
  const gravar = useGravarPlanejamentoPca();
  const navigate = useNavigateWithOrigin();
  const [complexidade, setComplexidade] = useState<ComplexidadePca | ''>(p?.complexidade ?? '');
  const [prazo, setPrazo] = useState(p?.prazoEtpTr ?? '');
  const [observacao, setObservacao] = useState(p?.observacao ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const sugestaoPrazo = prazoSugerido(c.anoPca, complexidade || linha.complexidadeSugerida.valor, c.inicio);
  const avisos = avisosDoPlanejamento(c, { ...(p ?? { uasg: c.uasg, numero: c.numero, definidoPorNome: null, definidoEm: '' }), complexidade: complexidade || null, prazoEtpTr: prazo || null, observacao: observacao || null });

  const salvar = async (limpar = false) => {
    setErro(null);
    try {
      await gravar.mutateAsync({
        uasg: c.uasg,
        itens: [limpar
          ? { numero: c.numero, complexidade: null, prazoEtpTr: null, observacao: null }
          : { numero: c.numero, complexidade: complexidade || null, prazoEtpTr: prazo || null, observacao: observacao.trim() || null }]
      });
      toast.success(limpar ? `Planejamento da contratação ${c.numero} apagado.` : `Contratação ${c.numero} gravada.`);
      onClose();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível gravar. Tente de novo.');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!gravar.isPending}
      size="lg"
      title={`Contratação ${c.numero}`}
      subtitle={c.titulo}
      testId="pca-planejamento"
      footer={
        podeGravar ? (
          <>
            {p && <ActionButton action="limpar" size="sm" label="Apagar planejamento" onClick={() => void salvar(true)} disabled={gravar.isPending} data-testid="pca-planejamento-limpar" />}
            <ActionButton action="cancelar" size="sm" onClick={onClose} disabled={gravar.isPending} />
            <ActionButton action="salvar" size="sm" onClick={() => void salvar()} disabled={gravar.isPending} data-testid="pca-planejamento-salvar">
              {gravar.isPending ? 'Gravando...' : 'Salvar'}
            </ActionButton>
          </>
        ) : (
          <ActionButton action="fechar" size="sm" onClick={onClose} />
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }} data-testid="pca-planejamento-info">
          <div style={linhaInfo}><b>Categoria:</b> {rotuloCategoria(c.categoria)} · <b>Valor:</b> {formatCurrency(resumo.valorTotal)} · <b>Itens:</b> {resumo.itens}{resumo.genericos ? ` (${resumo.genericos} no PDM ou na classe)` : ''}</div>
          <div style={linhaInfo}><b>No PGC:</b> início {dataBR(c.inicio)}, conclusão {dataBR(c.conclusao)}{c.situacaoExecucao ? ` · ${c.situacaoExecucao}` : ''}</div>
          <div style={linhaInfo}><b>Prioridade dos DFDs:</b> {resumo.prioridades.length ? resumo.prioridades.join(' · ') : '—'}{resumo.dataPedida ? ` · área pediu a conclusão até ${dataBR(resumo.dataPedida)}` : ''}</div>
          <div style={{ ...linhaInfo, alignItems: 'center' }}>
            <b>{plural(resumo.dfds.length, 'DFD', 'DFDs')}:</b>
            {resumo.dfds.map((d) => (
              <AppButton key={d} size="xs" variant="link" onClick={() => { onClose(); navigate(rotaDoDfd(c.uasg, d, c.anoPca)); }}>{d}</AppButton>
            ))}
            <span style={fraco}>{resumo.areas.join(', ')}</span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
          <div>
            <AppSelect
              label="Complexidade (Portaria 405, art. 12)"
              value={complexidade}
              onChange={(e) => setComplexidade(e.target.value as ComplexidadePca | '')}
              disabled={!podeGravar}
              data-testid="pca-planejamento-complexidade"
            >
              <option value="">A definir</option>
              {(['ALTA', 'MEDIA', 'BAIXA'] as ComplexidadePca[]).map((k) => <option key={k} value={k}>{ROTULO_COMPLEXIDADE[k]}</option>)}
            </AppSelect>
            <div style={fraco}>
              Sugestão: <b>{ROTULO_COMPLEXIDADE[linha.complexidadeSugerida.valor]}</b> ({linha.complexidadeSugerida.motivo}).
              {podeGravar && complexidade !== linha.complexidadeSugerida.valor && (
                <> <AppButton size="xs" variant="link" onClick={() => setComplexidade(linha.complexidadeSugerida.valor)}>Usar</AppButton></>
              )}
            </div>
          </div>
          <div>
            <AppDateInput label="Prazo para a área mandar ETP e TR" value={prazo} onValueChange={setPrazo} disabled={!podeGravar} data-testid="pca-planejamento-prazo" />
            <div style={fraco}>
              {sugestaoPrazo ? <>Sugestão: <b>{dataBR(sugestaoPrazo.valor)}</b> ({sugestaoPrazo.motivo}).</> : 'Sem sugestão: o PGC não tem a data de início.'}
              {podeGravar && sugestaoPrazo && prazo !== sugestaoPrazo.valor && (
                <> <AppButton size="xs" variant="link" onClick={() => setPrazo(sugestaoPrazo.valor)}>Usar</AppButton></>
              )}
            </div>
          </div>
        </div>
        <AppTextarea label="Observação" value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} maxLength={1000} disabled={!podeGravar} data-testid="pca-planejamento-observacao" />
        {avisos.length > 0 && (
          <NoticeBar tone="warning" testId="pca-planejamento-avisos">{avisos.map((a) => TEXTO_DO_AVISO[a]).join('. ')}.</NoticeBar>
        )}
        {p && <div style={fraco}>Gravado por {p.definidoPorNome ?? '—'}.</div>}
        {erro && <NoticeBar tone="danger" testId="pca-planejamento-erro">{erro}</NoticeBar>}
        {publicado && <PublicadoDaContratacao {...publicado} />}
      </div>
    </Modal>
  );
};
