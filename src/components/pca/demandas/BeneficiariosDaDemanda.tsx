import React from 'react';
import { DataTable, SectionHeader } from '../../../design-system';
import { conjuntosDaDemanda, localDe, nomeDe, type ConjuntoDoBeneficiario } from './beneficiarios';
import type { ItemDemanda } from './demandasEstado';
import { pilha, texto } from './demandasEstilos';
import { Detalhe } from './demandasUi';

const emLinha = (itens: { nome: string; quantidade: number }[]) => itens.map((i) => `${i.nome} (${i.quantidade})`).join(', ');

/** O conjunto que cada beneficiário recebe. Só aparece quando algum item tem beneficiário. */
export const BeneficiariosDaDemanda: React.FC<{ itens: ItemDemanda[] }> = ({ itens }) => {
  const { conjuntos, aDefinir } = conjuntosDaDemanda(itens);
  if (!conjuntos.length) return null;
  return (
    <div style={{ ...pilha, gap: '0.5rem' }} data-testid="demandas-conjuntos">
      <SectionHeader title="Quem vai receber" />
      <DataTable<ConjuntoDoBeneficiario> data={conjuntos} keyExtractor={(c) => c.chave} columns={[
        { key: 'quem', header: 'Beneficiário', priority: 'primary', render: ({ beneficiario: b }) => <><strong>{nomeDe(b)}</strong><Detalhe>{[localDe(b), !b.beneficiarioId && 'fora do cadastro'].filter(Boolean).join(' · ')}</Detalhe></> },
        { key: 'itens', header: 'Recebe', render: (c) => emLinha(c.itens) }
      ]} />
      {aDefinir.length > 0 && <p style={texto}><strong>A definir:</strong> {emLinha(aDefinir)}.</p>}
    </div>
  );
};
