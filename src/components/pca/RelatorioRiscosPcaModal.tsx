import React, { useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppTextarea } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import { copiar } from '../../utils/copiarQuadro';
import { textoDoRelatorioDeRiscos, type CompraDaUasg, type ContratacaoNaExecucao } from '../../utils/pcaExecucao';
import { baixarArquivo, gerarExcel } from '../../services/excelSimples';
import { planilhaDaExecucaoPca } from '../../services/pcaExecucaoExcel';
import { fraco } from './pcaTriagem';

/**
 * Relatório de riscos do PCA (Decreto 10.947/2022, art. 19): o texto sai pronto e editável, para copiar no SEI; o
 * Excel traz todas as contratações com a situação e o motivo.
 */
export const RelatorioRiscosPcaModal: React.FC<{
  ano: number;
  uasg: string;
  hoje: string;
  posicaoPgc: string | null;
  linhas: ContratacaoNaExecucao[];
  pcaSeguinteCarregado: boolean;
  /** Compras da UASG no ano (entrega 6b): as fora do PCA e as sem ligação entram no texto. */
  compras?: CompraDaUasg[];
  onClose: () => void;
}> = ({ ano, uasg, hoje, posicaoPgc, linhas, pcaSeguinteCarregado, compras, onClose }) => {
  const toast = useToast();
  const [texto, setTexto] = useState(() => textoDoRelatorioDeRiscos({ ano, uasg, hoje, posicaoPgc, linhas, pcaSeguinteCarregado, compras }));
  const [gerando, setGerando] = useState(false);

  const copiarTexto = async () => {
    try {
      await copiar(null, texto);
      toast.success('Relatório copiado. Cole no documento do SEI.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie com Ctrl+C.');
    }
  };

  const baixarExcel = async () => {
    setGerando(true);
    try {
      const blob = await gerarExcel([planilhaDaExecucaoPca(ano, uasg, hoje, linhas, pcaSeguinteCarregado)]);
      baixarArquivo(blob, `execucao-pca-${ano}-${uasg}-${hoje}.xlsx`);
    } catch {
      toast.error('Não foi possível gerar o Excel.');
    } finally {
      setGerando(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="xl"
      title={`Relatório de riscos do PCA ${ano}`}
      subtitle="Decreto 10.947/2022, art. 19: a partir de julho, ao menos em julho, setembro e novembro; não realizadas no fim do ano."
      testId="pca-relatorio"
      footer={
        <>
          <ActionButton action="exportar" size="sm" label={gerando ? 'Gerando...' : 'Baixar Excel'} onClick={() => void baixarExcel()} disabled={gerando} data-testid="pca-relatorio-excel" />
          <ActionButton action="fechar" size="sm" onClick={onClose} />
          <ActionButton action="copiar" size="sm" label="Copiar texto" onClick={() => void copiarTexto()} data-testid="pca-relatorio-copiar" />
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={fraco}>O texto pode ser editado antes de copiar. A fase de cada contratação é a do último CSV do PGC: importe um novo antes de gerar o relatório.</div>
        <AppTextarea label="Texto do relatório" value={texto} onChange={(e) => setTexto(e.target.value)} rows={22} data-testid="pca-relatorio-texto" style={{ fontSize: '0.85rem' }} />
      </div>
    </Modal>
  );
};
