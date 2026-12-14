import React, { useMemo, useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppSelect, AppTextarea, NoticeBar } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import { useLigarCompraPca } from '../../hooks/usePca';
import { formatCurrency, formatDataHoraBR } from '../../utils/format';
import { dataBR } from '../../utils/pcaDetector';
import { rotuloDaCompra, type CompraDaUasg, type ContratacaoNaExecucao } from '../../utils/pcaExecucao';
import { fraco } from './pcaTriagem';

const linhaInfo: React.CSSProperties = { display: 'flex', gap: '0.5rem', fontSize: '0.85rem', flexWrap: 'wrap' };
const FORA = '__FORA__';

/**
 * Uma compra da UASG (entrega 6b, migration 346): a gestora liga a compra a uma contratação do PCA, ou a marca como fora
 * do PCA com justificativa (exceções do art. 7º do Decreto 10.947/2022). A compra sem ligação é o aviso da Q11.
 */
export const LigarCompraPcaModal: React.FC<{
  compra: CompraDaUasg;
  contratacoes: ContratacaoNaExecucao[];
  anoPca: number | null;
  podeGravar: boolean;
  onClose: () => void;
}> = ({ compra: k, contratacoes, anoPca, podeGravar, onClose }) => {
  const toast = useToast();
  const ligar = useLigarCompraPca();
  const [escolha, setEscolha] = useState(k.ligacao?.foraDoPca ? FORA : k.ligacao?.numeroContratacao ?? '');
  const [justificativa, setJustificativa] = useState(k.ligacao?.justificativa ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const opcoes = useMemo(
    () => [...contratacoes].sort((a, b) => Number(a.linha.contratacao.numero.split('/')[0]) - Number(b.linha.contratacao.numero.split('/')[0])),
    [contratacoes]
  );
  const ligadaForaDaLista = k.ligacao?.numeroContratacao && !opcoes.some((o) => o.linha.contratacao.numero === k.ligacao?.numeroContratacao);

  const gravar = async (desfazer = false) => {
    setErro(null);
    const fora = !desfazer && escolha === FORA;
    if (!desfazer && !escolha) {
      setErro('Escolha a contratação do PCA ou "Fora do PCA".');
      return;
    }
    if (fora && justificativa.trim().length < 5) {
      setErro('Escreva a justificativa da contratação fora do PCA: ela vai para o relatório.');
      return;
    }
    try {
      await ligar.mutateAsync({
        idCompra: k.idCompra,
        uasg: k.uasg,
        numero: desfazer || fora ? null : escolha,
        fora,
        justificativa: desfazer ? null : justificativa.trim() || null
      });
      toast.success(desfazer ? `${rotuloDaCompra(k)} ficou sem ligação.` : fora ? `${rotuloDaCompra(k)} marcada como fora do PCA.` : `${rotuloDaCompra(k)} ligada à contratação ${escolha}.`);
      onClose();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível gravar. Tente de novo.');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!ligar.isPending}
      size="lg"
      title={rotuloDaCompra(k)}
      subtitle={k.processo ? `Processo ${k.processo}` : undefined}
      testId="pca-compra-janela"
      footer={
        podeGravar ? (
          <>
            {k.ligacao && <ActionButton action="desfazer" size="sm" label="Desfazer a ligação" onClick={() => void gravar(true)} disabled={ligar.isPending} data-testid="pca-compra-desfazer" />}
            <ActionButton action="cancelar" size="sm" onClick={onClose} disabled={ligar.isPending} />
            <ActionButton action="salvar" size="sm" onClick={() => void gravar()} disabled={ligar.isPending} data-testid="pca-compra-salvar">
              {ligar.isPending ? 'Gravando...' : 'Salvar'}
            </ActionButton>
          </>
        ) : (
          <ActionButton action="fechar" size="sm" onClick={onClose} />
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }} data-testid="pca-compra-info">
          <div style={{ fontSize: '0.9rem' }}>{k.objeto ?? <span style={fraco}>sem objeto na fonte</span>}</div>
          <div style={linhaInfo}>
            <b>Estimado:</b> {k.valorEstimado != null ? formatCurrency(k.valorEstimado) : '—'}
            {k.valorHomologado != null && <> · <b>Homologado:</b> {formatCurrency(k.valorHomologado)}</>}
            {k.srp && <> · registro de preços</>}
          </div>
          <div style={linhaInfo}>
            <b>Publicada em:</b> {dataBR(k.publicadaEm) || '—'} · <b>Situação:</b> {k.situacao ?? '—'}{k.existeResultado ? ' · com resultado' : ''}
          </div>
          {k.amparoLegal && <div style={linhaInfo}><b>Amparo:</b> {k.amparoLegal}</div>}
          {k.excluida && <NoticeBar tone="warning" testId="pca-compra-excluida">A fonte marca esta compra como excluída do PNCP: ela não conta na execução.</NoticeBar>}
        </div>
        {k.ligacao && (
          <div style={fraco}>
            {k.ligacao.foraDoPca ? 'Marcada como fora do PCA' : `Ligada à contratação ${k.ligacao.numeroContratacao}`} por {k.ligacao.definidoPorNome ?? '—'} em {formatDataHoraBR(k.ligacao.definidoEm)}.
          </div>
        )}
        {podeGravar ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <AppSelect label={anoPca ? `Contratação do PCA ${anoPca}` : 'Contratação do PCA'} value={escolha} onChange={(e) => setEscolha(e.target.value)} data-testid="pca-compra-contratacao">
              <option value="">Escolha...</option>
              {ligadaForaDaLista && <option value={k.ligacao!.numeroContratacao!}>{k.ligacao!.numeroContratacao} (de outro PCA)</option>}
              {opcoes.map((o) => (
                <option key={o.linha.contratacao.numero} value={o.linha.contratacao.numero}>
                  {o.linha.contratacao.numero} · {o.linha.contratacao.titulo.slice(0, 90)}
                </option>
              ))}
              <option value={FORA}>Fora do PCA (com justificativa)</option>
            </AppSelect>
            <AppTextarea
              label={escolha === FORA ? 'Justificativa (vai para o relatório)' : 'Observação (opcional)'}
              placeholder={escolha === FORA ? 'Ex.: contratação emergencial (art. 75, VIII), não prevista no PCA.' : undefined}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              rows={2}
              maxLength={1000}
              data-testid="pca-compra-justificativa"
            />
          </div>
        ) : !k.ligacao ? (
          <div style={fraco}>Ainda sem ligação ao PCA.</div>
        ) : k.ligacao.justificativa ? (
          <div style={{ fontSize: '0.85rem' }}><span style={fraco}>{k.ligacao.foraDoPca ? 'Justificativa' : 'Observação'}:</span> {k.ligacao.justificativa}</div>
        ) : null}
        {erro && <NoticeBar tone="danger" testId="pca-compra-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
