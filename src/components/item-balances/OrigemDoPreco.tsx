import React from 'react';
import { AppButton, NoticeBar } from '../../design-system';
import { NumeroSeiEtiqueta } from '../../design-system/components/NumeroSeiEtiqueta';
import type { PrecoDoItem, PrecoDoTermo } from '../../services/precoDoTermoService';
import { formatDateBR } from '../../services/temporalEngineService';
import { formatCurrency } from '../../utils/format';

/** "reequilíbrio desde 09/09/2026", "reajuste de 3,91% (ICTI) desde 24/07/2026" ou quem informou. */
export function textoDaOrigem(p: PrecoDoTermo): string {
  const desde = p.efeitoInicio ? ` desde ${formatDateBR(p.efeitoInicio)}` : '';
  if (p.origem === 'GESTOR') return `informado${p.informadoPorNome ? ` por ${p.informadoPorNome}` : ''}${desde}`;
  if (p.tipo === 'REAJUSTE') {
    const pct = p.percentual != null ? ` de ${p.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : '';
    return `reajuste${pct}${p.indice ? ` (${p.indice})` : ''}${desde}`;
  }
  return `${p.tipo === 'REEQUILIBRIO' ? 'reequilíbrio' : 'termo da ata'}${desde}`;
}

/** Ao lado do valor unitário: o preço de antes, o termo que mudou e o SEI. O gestor da ata informa ou corrige. */
export const OrigemDoPreco: React.FC<{ preco: PrecoDoItem; onInformar?: () => void }> = ({ preco, onInformar }) => {
  const v = preco.vigente;
  if (!v && !onInformar) return null;
  return (
    <span data-testid="item-origem-preco" style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem', marginLeft: '0.35rem' }}>
      {v && (
        <>
          <span>
            {v.precoAntes != null && `· antes ${formatCurrency(v.precoAntes)} `}· {textoDaOrigem(v)}
          </span>
          <NumeroSeiEtiqueta numero={v.sei} testId="item-preco-sei" />
        </>
      )}
      {onInformar && (
        <AppButton type="button" variant="link" size="sm" onClick={onInformar} data-testid="item-informar-preco">
          {v ? 'Corrigir preço' : 'Informar preço novo'}
        </AppButton>
      )}
    </span>
  );
};

/** Termo publicado que muda preço da ata, mas sem valor lido com segurança. */
export const TermoSemPrecoAviso: React.FC<{ preco: PrecoDoItem; onInformar?: () => void }> = ({ preco, onInformar }) => {
  const t = preco.semLeitura;
  if (!t) return null;
  return (
    <NoticeBar
      tone="warning"
      testId="item-termo-sem-preco"
      action={onInformar && <AppButton variant="secondary" size="sm" onClick={onInformar}>Informar preço</AppButton>}
    >
      Um termo de {t.tipo === 'REEQUILIBRIO' ? 'reequilíbrio' : 'reajuste'} desta ata foi publicado no PNCP{t.sei ? ` (SEI ${t.sei})` : ''}, mas o
      preço não pôde ser lido. Confira no termo se ele muda o preço deste item.
    </NoticeBar>
  );
};
