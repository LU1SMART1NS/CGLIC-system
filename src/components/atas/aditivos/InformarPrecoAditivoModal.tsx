import React from 'react';
import { ActionButton, AppButton, AppInput, Modal, NoticeBar, useToast } from '../../../design-system';
import { useAcoesDoAditivo } from '../../../hooks/useAtaDocumentos';
import type { DocumentoDaAta } from '../../../services/ataDocumentosService';
import { ehConflitoEdicao, MENSAGEM_CONFLITO_EDICAO } from '../../../utils/conflitoEdicao';
import { lerValorBR, mascaraValorBR } from '../../../utils/mascaras';
import { formatCurrency } from '../../../utils/format';
import { variacaoDoPreco } from './aditivoRotulos';

export interface ItemParaPreco {
  numeroItem: string;
  descricao: string;
  precoAtual: number;
  /** Quantidade registrada da SENASP no item (nulo quando o saldo ainda não a trouxe). */
  quantidadeAtual: number | null;
}

interface Props {
  aberto: boolean;
  ataId: string | null;
  numeroAta: string;
  uasg: string;
  documento: DocumentoDaAta | null;
  itens: ItemParaPreco[];
  onFechar: () => void;
}

/**
 * Preço do aditivo (migration 327): copie o preço unitário novo dos itens que o documento alterou; os outros ficam em
 * branco. O preço informado passa a valer no sistema no lugar do preço do Compras.gov.br, que costuma demorar a mudar,
 * e a gravação vale para ata de qualquer papel (gerenciadora, participante e adesão). Gestor da ata ou coordenador.
 */
export const InformarPrecoAditivoModal: React.FC<Props> = ({ aberto, ataId, numeroAta, uasg, documento, itens, onFechar }) => {
  const toast = useToast();
  const { informarPreco } = useAcoesDoAditivo(numeroAta, uasg);
  const [valores, setValores] = React.useState<Record<string, string>>({});
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!aberto) return;
    setValores({});
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, documento?.sequencial]);

  const gravar = async () => {
    if (!documento || !ataId) return;
    setErro(null);
    const precos: Record<string, number> = {};
    for (const i of itens) {
      const texto = (valores[i.numeroItem] ?? '').trim();
      if (!texto) continue;
      const v = lerValorBR(texto);
      if (!(v != null && v > 0)) return setErro(`Preço inválido no item ${Number(i.numeroItem)}.`);
      precos[i.numeroItem] = v;
    }
    if (Object.keys(precos).length === 0) return setErro('Informe o preço novo de pelo menos um item.');
    try {
      await informarPreco.mutateAsync({ ataId, sequencial: documento.sequencial, precos });
      toast.success('Preço do aditivo gravado. A ata passa a usar o preço novo.');
      onFechar();
    } catch (err) {
      setErro(ehConflitoEdicao(err) ? MENSAGEM_CONFLITO_EDICAO : (err as Error)?.message || 'Não foi possível gravar o preço.');
    }
  };

  return (
    <Modal
      isOpen={aberto}
      onClose={onFechar}
      dismissible={!informarPreco.isPending}
      size="lg"
      title="Preço do aditivo"
      subtitle={documento ? `Ata ${numeroAta} · documento ${documento.sequencial}` : `Ata ${numeroAta}`}
      testId="informar-preco-aditivo"
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={informarPreco.isPending} />
          <AppButton variant="primary" onClick={gravar} disabled={informarPreco.isPending} data-testid="informar-preco-aditivo-gravar">
            {informarPreco.isPending ? 'Gravando…' : 'Gravar preço'}
          </AppButton>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {documento?.titulo ? <strong style={{ color: 'var(--text-primary)' }}>{documento.titulo}. </strong> : null}
          Copie o preço unitário novo, como está no documento, só dos itens que ele alterou. Os outros ficam em branco.
        </div>
        <div className="table-scroll">
          <table className="ds-table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>Item</th>
                <th style={{ textAlign: 'right' }}>Preço atual</th>
                <th style={{ textAlign: 'right' }}>Preço no aditivo</th>
                <th style={{ textAlign: 'right' }}>Variação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => {
                const v = lerValorBR(valores[i.numeroItem] ?? '');
                return (
                  <tr key={i.numeroItem}>
                    <td>
                      {Number(i.numeroItem)} · {i.descricao}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{formatCurrency(i.precoAtual)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <AppInput
                        inputMode="decimal"
                        aria-label={`Preço do item ${Number(i.numeroItem)} no aditivo`}
                        placeholder="sem mudança"
                        value={valores[i.numeroItem] ?? ''}
                        style={{ width: 150, textAlign: 'right' }}
                        onChange={(e) => {
                          const novo = mascaraValorBR(e.target.value, valores[i.numeroItem] ?? '');
                          setValores((x) => ({ ...x, [i.numeroItem]: novo }));
                        }}
                        data-testid={`informar-preco-aditivo-item-${Number(i.numeroItem)}`}
                      />
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>{v != null && v > 0 ? variacaoDoPreco(v, i.precoAtual) : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <NoticeBar tone="info" testId="informar-preco-aditivo-explica">
          O preço informado passa a valer em todo o sistema, no lugar do preço do Compras.gov.br. Se o Compras.gov.br trouxer outro preço depois, a diferença fica registrada no histórico da ata.
        </NoticeBar>
        {erro && <NoticeBar tone="danger" testId="informar-preco-aditivo-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
