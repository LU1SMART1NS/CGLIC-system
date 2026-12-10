import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CreateCycleModal } from '../PaymentCycleModals';
import type { PaymentFollowUpCycle } from '../../../../types/paymentFollowUp';

// Sem DOM nos testes: a janela vira um bloco simples com título, corpo e rodapé.
vi.mock('../../../../design-system', async (orig) => ({
  ...(await orig<typeof import('../../../../design-system')>()),
  Modal: ({ title, children, footer }: { title: React.ReactNode; children: React.ReactNode; footer: React.ReactNode }) => (
    <div>
      {title}
      {children}
      {footer}
    </div>
  )
}));

vi.mock('../cicloPagamentoShared', async (orig) => ({
  ...(await orig<typeof import('../cicloPagamentoShared')>()),
  useEmpenhosDoContrato: () => ({ data: [], isLoading: false })
}));

const ciclo = {
  cycleKey: 'k', contractKey: '200331-00271-2026', competencia: '2026-12', status: 'RECEBIDO', alerts: [],
  input: {
    contractKey: '200331-00271-2026', competencia: '2026-12', dataRecebimento: '2026-12-08', dataAssinaturaAtesto: '2026-12-05',
    dataVencimentoFatura: '2026-12-30', prazoConferenciaAte: '2026-12-11', documentoAtestoSei: '37942557', valorAtesto: 1500.5, numeroProcessoPagamentoSei: '08020.000123/2026-45'
  },
  itens: [{ id: 'i1', notaFiscal: '118', atestoSei: '37942557', empenhoCanonicalKey: '200331-2026-NE000001', valorBruto: 1500.5, jurosMulta: 0, glosa: 0, desconto: 0, valorAPagar: 1500.5 }]
} as unknown as PaymentFollowUpCycle;

describe('Corrigir dados do recebimento', () => {
  it('abre preenchida com o ciclo, com o prazo de conferência e sem o responsável, e pede o motivo', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <CreateCycleModal isOpen onClose={vi.fn()} ciclo={ciclo} onCorrigir={vi.fn()} />
      </QueryClientProvider>
    );
    expect(html).toContain('Corrigir dados do recebimento');
    expect(html).toContain('08020.000123/2026-45');
    expect(html).toContain('05/12/2026');
    expect(html).toContain('30/12/2026');
    expect(html).toContain('value="118"');
    expect(html).toContain('1.500,50');
    expect(html).toContain('Motivo da correção');
    expect(html).toContain('Salvar correção');
    expect(html).not.toContain('Servidor designado');
    expect(html).toContain('Conferir a documentação até');
    expect(html).toContain('11/12/2026');
  });
});
