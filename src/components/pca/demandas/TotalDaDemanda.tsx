import React from 'react';
import { plural } from '../pcaTriagem';
import { valorOuVazio } from './colunasDoItem';
import { somaDosItens, type ItemDemanda } from './demandasEstado';
import { Detalhe } from './demandasUi';

/** Total em destaque, no pé da lista de itens. */
export const TotalDaDemanda: React.FC<{ itens: ItemDemanda[] }> = ({ itens }) => {
  const { total, semValor } = somaDosItens(itens);
  if (!itens.length) return null;
  return (
    <div style={{ textAlign: 'right', borderTop: '2px solid #e2e8f0', paddingTop: '0.75rem' }} data-testid="demandas-total">
      <div style={{ fontSize: '0.85rem', color: '#475569' }}>Valor total da demanda · {plural(itens.length, 'item', 'itens')}</div>
      <strong style={{ fontSize: '1.25rem' }}>{valorOuVazio(total)}</strong>
      {semValor > 0 && total > 0 && <Detalhe>Soma parcial: {plural(semValor, 'item ainda sem valor', 'itens ainda sem valor')}</Detalhe>}
    </div>
  );
};

/** O mesmo total na coluna das listas de demandas. */
export const ValorNaLista: React.FC<{ itens: ItemDemanda[] }> = ({ itens }) => {
  const { total, semValor } = somaDosItens(itens);
  if (!itens.length) return <>—</>;
  return <><span style={{ whiteSpace: 'nowrap' }}>{valorOuVazio(total)}</span>{semValor > 0 && total > 0 && <Detalhe>{semValor} sem valor</Detalhe>}</>;
};
