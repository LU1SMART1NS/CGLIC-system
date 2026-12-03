import React from 'react';
import { ActionButton, AppButton, AppTextarea, Modal, NoticeBar, useToast } from '../../../design-system';
import { useAcoesDoAditivo } from '../../../hooks/useAtaDocumentos';
import { EFEITOS_DO_ADITIVO, ROTULO_EFEITO, type DocumentoDaAta, type EfeitoDoAditivo } from '../../../services/ataDocumentosService';
import { ehConflitoEdicao, MENSAGEM_CONFLITO_EDICAO } from '../../../utils/conflitoEdicao';
import { formatDateBR } from '../../../services/temporalEngineService';

interface Props {
  aberto: boolean;
  ataId: string | null;
  numeroAta: string;
  uasg: string;
  documento: DocumentoDaAta | null;
  onFechar: () => void;
}

const DICA: Record<EfeitoDoAditivo, string> = {
  PRECO: 'Reajuste, reequilíbrio ou revisão: o preço unitário de algum item muda.',
  QUANTIDADE: 'Acréscimo, supressão ou renovação do quantitativo registrado.',
  DESCRICAO: 'A descrição ou a especificação de algum item muda.'
};

/**
 * O PNCP marca todo arquivo da ata como "Ata de Registro de Preços": só o título distingue um aditivo de preço de uma
 * prorrogação. Quem lê o documento diz o que ele altera (migration 327). Gestor da ata ou coordenador.
 */
export const ClassificarAditivoModal: React.FC<Props> = ({ aberto, ataId, numeroAta, uasg, documento, onFechar }) => {
  const toast = useToast();
  const { classificar } = useAcoesDoAditivo(numeroAta, uasg);
  const [efeitos, setEfeitos] = React.useState<Set<EfeitoDoAditivo>>(new Set());
  const [semEfeito, setSemEfeito] = React.useState(false);
  const [observacao, setObservacao] = React.useState('');
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!aberto || !documento) return;
    setEfeitos(new Set(documento.efeitos));
    setSemEfeito(documento.situacao === 'CLASSIFICADO' && documento.efeitos.length === 0);
    setObservacao(documento.observacao ?? '');
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, documento?.sequencial]);

  const alternar = (e: EfeitoDoAditivo) => {
    setSemEfeito(false);
    setEfeitos((atual) => {
      const novo = new Set(atual);
      if (novo.has(e)) novo.delete(e);
      else novo.add(e);
      return novo;
    });
  };

  const gravar = async () => {
    if (!documento || !ataId) return;
    setErro(null);
    if (!semEfeito && efeitos.size === 0) return setErro('Marque o que o documento altera, ou "Não altera valor".');
    try {
      await classificar.mutateAsync({ ataId, sequencial: documento.sequencial, efeitos: semEfeito ? [] : EFEITOS_DO_ADITIVO.filter((e) => efeitos.has(e)), observacao });
      toast.success('Documento classificado.');
      onFechar();
    } catch (err) {
      setErro(ehConflitoEdicao(err) ? MENSAGEM_CONFLITO_EDICAO : (err as Error)?.message || 'Não foi possível classificar o documento.');
    }
  };

  return (
    <Modal
      isOpen={aberto}
      onClose={onFechar}
      dismissible={!classificar.isPending}
      title="Classificar o documento"
      subtitle={documento ? `Ata ${numeroAta} · documento ${documento.sequencial}` : `Ata ${numeroAta}`}
      testId="classificar-aditivo"
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={classificar.isPending} />
          <AppButton variant="primary" onClick={gravar} disabled={classificar.isPending} data-testid="classificar-aditivo-gravar">
            {classificar.isPending ? 'Gravando…' : 'Gravar classificação'}
          </AppButton>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {documento && (
          <div style={{ fontSize: '0.85rem' }}>
            <strong>{documento.titulo || 'Documento sem título'}</strong>
            {documento.publicadoEm && <span style={{ color: 'var(--text-secondary)' }}> · publicado em {formatDateBR(documento.publicadoEm)}</span>}
          </div>
        )}
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <legend style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.4rem' }}>O que o documento altera? (pode marcar mais de um)</legend>
          {EFEITOS_DO_ADITIVO.map((e) => (
            <label key={e} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', cursor: 'pointer', minHeight: 44 }}>
              <input type="checkbox" checked={efeitos.has(e)} onChange={() => alternar(e)} data-testid={`classificar-efeito-${e}`} style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--primary)' }} />
              <span>
                <strong>{ROTULO_EFEITO[e]}</strong>
                <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{DICA[e]}</span>
              </span>
            </label>
          ))}
          <label style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', cursor: 'pointer', minHeight: 44, borderTop: '1px solid var(--border)', paddingTop: '0.6rem' }}>
            <input
              type="checkbox"
              checked={semEfeito}
              onChange={() => {
                setSemEfeito((v) => !v);
                setEfeitos(new Set());
              }}
              data-testid="classificar-sem-efeito"
              style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--primary)' }}
            />
            <span>
              <strong>Não altera valor</strong>
              <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Prorrogação de vigência, troca de representante, correção formal…</span>
            </span>
          </label>
        </fieldset>
        <AppTextarea label="Observação (opcional)" value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={500} rows={3} data-testid="classificar-observacao" />
        <NoticeBar tone="info" testId="classificar-explica">
          Quando marcar o preço, o sistema pede o preço novo de cada item. Quantitativo e descrição ficam como pendência até você lançar e marcar como tratado.
        </NoticeBar>
        {erro && <NoticeBar tone="danger" testId="classificar-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
