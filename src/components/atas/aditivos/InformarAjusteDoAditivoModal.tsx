import React from 'react';
import { ActionButton, AppButton, AppInput, AppTextarea, Modal, NoticeBar, useToast } from '../../../design-system';
import { useAcoesDoAditivo } from '../../../hooks/useAtaDocumentos';
import type { DocumentoDaAta } from '../../../services/ataDocumentosService';
import { ehConflitoEdicao, MENSAGEM_CONFLITO_EDICAO } from '../../../utils/conflitoEdicao';
import { formatNumber } from '../../../utils/format';
import { soDigitos, variacaoDaQuantidade } from './aditivoRotulos';
import type { ItemParaPreco } from './InformarPrecoAditivoModal';

interface Props {
  campo: 'QUANTIDADE' | 'DESCRICAO';
  aberto: boolean;
  ataId: string | null;
  numeroAta: string;
  uasg: string;
  documento: DocumentoDaAta | null;
  itens: ItemParaPreco[];
  onFechar: () => void;
}

/**
 * Quantitativo ou descrição do aditivo (migration 328): copie o valor novo, como está no documento, só dos itens que ele
 * alterou. O valor informado passa a valer no sistema no lugar do que o Compras.gov.br manda e o sistema avisa quando a
 * fonte passar a trazer o mesmo valor. A quantidade é a registrada da SENASP no item (a das outras unidades da ata
 * continua vindo da fonte e da ata assinada). Gestor da ata ou coordenador.
 */
export const InformarAjusteDoAditivoModal: React.FC<Props> = ({ campo, aberto, ataId, numeroAta, uasg, documento, itens, onFechar }) => {
  const toast = useToast();
  const { informarQuantidade, informarDescricao } = useAcoesDoAditivo(numeroAta, uasg);
  const gravando = campo === 'QUANTIDADE' ? informarQuantidade.isPending : informarDescricao.isPending;
  const [valores, setValores] = React.useState<Record<string, string>>({});
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!aberto) return;
    setValores({});
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, documento?.sequencial, campo]);

  const gravar = async () => {
    if (!documento || !ataId) return;
    setErro(null);
    const preenchidos = itens.filter((i) => (valores[i.numeroItem] ?? '').trim() !== '');
    if (preenchidos.length === 0) return setErro(campo === 'QUANTIDADE' ? 'Informe a quantidade nova de pelo menos um item.' : 'Informe a descrição nova de pelo menos um item.');
    try {
      if (campo === 'QUANTIDADE') {
        const quantidades: Record<string, number> = {};
        for (const i of preenchidos) quantidades[i.numeroItem] = Number(soDigitos(valores[i.numeroItem]));
        await informarQuantidade.mutateAsync({ ataId, sequencial: documento.sequencial, quantidades });
        toast.success('Quantitativo do aditivo gravado. A ata passa a usar a quantidade nova.');
      } else {
        const descricoes: Record<string, string> = {};
        for (const i of preenchidos) {
          const texto = valores[i.numeroItem].trim();
          if (texto.length < 5) return setErro(`A descrição do item ${Number(i.numeroItem)} é curta demais.`);
          descricoes[i.numeroItem] = texto;
        }
        await informarDescricao.mutateAsync({ ataId, sequencial: documento.sequencial, descricoes });
        toast.success('Descrição do aditivo gravada. A ata passa a usar a descrição nova.');
      }
      onFechar();
    } catch (err) {
      setErro(ehConflitoEdicao(err) ? MENSAGEM_CONFLITO_EDICAO : (err as Error)?.message || 'Não foi possível gravar.');
    }
  };

  const rotulo = campo === 'QUANTIDADE' ? 'Quantitativo do aditivo' : 'Descrição do aditivo';
  return (
    <Modal
      isOpen={aberto}
      onClose={onFechar}
      dismissible={!gravando}
      size="lg"
      title={rotulo}
      subtitle={documento ? `Ata ${numeroAta} · documento ${documento.sequencial}` : `Ata ${numeroAta}`}
      testId={`informar-${campo.toLowerCase()}-aditivo`}
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={gravando} />
          <AppButton variant="primary" onClick={gravar} disabled={gravando} data-testid={`informar-${campo.toLowerCase()}-aditivo-gravar`}>
            {gravando ? 'Gravando…' : 'Gravar'}
          </AppButton>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {documento?.titulo ? <strong style={{ color: 'var(--text-primary)' }}>{documento.titulo}. </strong> : null}
          {campo === 'QUANTIDADE'
            ? 'Copie a quantidade registrada da SENASP em cada item, como está no documento (o valor novo, não o acréscimo). Os itens que o documento não alterou ficam em branco.'
            : 'Copie a descrição nova de cada item, como está no documento. Os itens que o documento não alterou ficam em branco.'}
        </div>
        <div className="table-scroll">
          <table className="ds-table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>Item</th>
                {campo === 'QUANTIDADE' ? (
                  <>
                    <th style={{ textAlign: 'right' }}>Quantidade atual</th>
                    <th style={{ textAlign: 'right' }}>Quantidade no aditivo</th>
                    <th style={{ textAlign: 'right' }}>Diferença</th>
                  </>
                ) : (
                  <th>Descrição no aditivo</th>
                )}
              </tr>
            </thead>
            <tbody>
              {itens.map((i) =>
                campo === 'QUANTIDADE' ? (
                  <tr key={i.numeroItem}>
                    <td>
                      {Number(i.numeroItem)} · {i.descricao}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{i.quantidadeAtual == null ? '—' : formatNumber(i.quantidadeAtual)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <AppInput
                        inputMode="numeric"
                        aria-label={`Quantidade do item ${Number(i.numeroItem)} no aditivo`}
                        placeholder="sem mudança"
                        value={valores[i.numeroItem] ?? ''}
                        style={{ width: 150, textAlign: 'right' }}
                        onChange={(e) => {
                          const digitos = soDigitos(e.target.value);
                          setValores((x) => ({ ...x, [i.numeroItem]: digitos === '' ? '' : Number(digitos).toLocaleString('pt-BR') }));
                        }}
                        data-testid={`informar-quantidade-aditivo-item-${Number(i.numeroItem)}`}
                      />
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {(valores[i.numeroItem] ?? '') !== '' ? variacaoDaQuantidade(Number(soDigitos(valores[i.numeroItem])), i.quantidadeAtual) : ''}
                    </td>
                  </tr>
                ) : (
                  <tr key={i.numeroItem}>
                    <td style={{ verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600 }}>Item {Number(i.numeroItem)}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: 280 }}>Atual: {i.descricao}</div>
                    </td>
                    <td>
                      <AppTextarea
                        aria-label={`Descrição do item ${Number(i.numeroItem)} no aditivo`}
                        placeholder="sem mudança"
                        rows={3}
                        maxLength={2000}
                        value={valores[i.numeroItem] ?? ''}
                        onChange={(e) => setValores((x) => ({ ...x, [i.numeroItem]: e.target.value }))}
                        data-testid={`informar-descricao-aditivo-item-${Number(i.numeroItem)}`}
                      />
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
        <NoticeBar tone="info" testId={`informar-${campo.toLowerCase()}-aditivo-explica`}>
          O valor informado passa a valer em todo o sistema, no lugar do que o Compras.gov.br manda. Quando a fonte passar a trazer o mesmo valor, o Início avisa e você encerra o ajuste.
        </NoticeBar>
        {erro && <NoticeBar tone="danger" testId={`informar-${campo.toLowerCase()}-aditivo-erro`}>{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
