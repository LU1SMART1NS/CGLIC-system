import React from 'react';
import { ActionButton, AppButton, AppInput, Modal, NoticeBar, useToast } from '../../design-system';
import { useInformarPrecoDoItem } from '../../hooks/usePrecoDoItem';
import { ehConflitoEdicao, MENSAGEM_CONFLITO_EDICAO } from '../../utils/conflitoEdicao';
import { formatCurrency } from '../../utils/format';
import { lerValorBR, mascaraValorBR } from '../../utils/mascaras';

interface Props {
  aberto: boolean;
  itemKey: string;
  tituloItem: string;
  precoAtual: number;
  /** SEI do termo em vigor ou do que não pôde ser lido. */
  seiSugerido: string | null;
  onFechar: () => void;
}

/** Preço do termo da gerenciadora numa ata de outro órgão (migration 359). Gestor da ata ou coordenador. */
export const InformarPrecoDoTermoModal: React.FC<Props> = ({ aberto, itemKey, tituloItem, precoAtual, seiSugerido, onFechar }) => {
  const toast = useToast();
  const informar = useInformarPrecoDoItem();
  const [valor, setValor] = React.useState('');
  const [sei, setSei] = React.useState('');
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!aberto) return;
    setValor('');
    setSei(seiSugerido ?? '');
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const gravar = async () => {
    setErro(null);
    const preco = lerValorBR(valor);
    if (!(preco != null && preco > 0)) return setErro('Informe o preço unitário como está no termo.');
    if (!/^\d{7,10}$/.test(sei.trim())) return setErro('Informe o número do documento SEI do termo, com 7 a 10 dígitos.');
    try {
      await informar.mutateAsync({ itemKey, preco, sei, precoVisto: precoAtual });
      toast.success('Preço do item gravado.');
      onFechar();
    } catch (err) {
      setErro(ehConflitoEdicao(err) ? MENSAGEM_CONFLITO_EDICAO : (err as Error)?.message || 'Não foi possível gravar o preço.');
    }
  };

  return (
    <Modal
      isOpen={aberto}
      onClose={onFechar}
      dismissible={!informar.isPending}
      title="Preço do termo da ata"
      subtitle={tituloItem}
      testId="informar-preco-termo"
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={informar.isPending} />
          <AppButton variant="primary" onClick={gravar} disabled={informar.isPending} data-testid="informar-preco-termo-gravar">
            {informar.isPending ? 'Gravando…' : 'Gravar preço'}
          </AppButton>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Preço de hoje: <strong>{formatCurrency(precoAtual)}</strong>. Copie o preço unitário do termo publicado pela gerenciadora da ata.
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', fontWeight: 600 }}>
          Preço unitário no termo (R$)
          <AppInput inputMode="decimal" value={valor} style={{ width: 180, textAlign: 'right' }}
            onChange={(e) => setValor(mascaraValorBR(e.target.value, valor))} data-testid="informar-preco-termo-valor" />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', fontWeight: 600 }}>
          Número do documento SEI do termo
          <AppInput inputMode="numeric" maxLength={10} value={sei} style={{ width: 180 }}
            onChange={(e) => setSei(e.target.value.replace(/\D/g, ''))} data-testid="informar-preco-termo-sei" />
        </label>
        <NoticeBar tone="info">
          O preço passa a valer em todo o sistema, no lugar do preço do Compras.gov.br. Os contratos já assinados continuam com o preço deles.
        </NoticeBar>
        {erro && <NoticeBar tone="danger" testId="informar-preco-termo-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
