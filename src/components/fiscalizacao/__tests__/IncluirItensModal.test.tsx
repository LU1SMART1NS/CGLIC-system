import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../../design-system/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../../design-system/components/Modal', () => ({
  Modal: ({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) => (
    <div>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      {children}
      {footer}
    </div>
  )
}));
vi.mock('../../../hooks/useEmendas', () => ({ useBeneficiariosEmendas: () => ({ data: [], isLoading: false }) }));
vi.mock('../../../hooks/useFiscalizacao', () => ({
  useIncluirEntregasContrato: () => ({ mutate: vi.fn(), isPending: false }),
  useProgramasFiscalizacao: () => ({
    data: [
      { id: 'p1', nome: 'Pégasus', unidadeSigla: 'DGFNSP', ativo: true },
      { id: 'p2', nome: 'Programa antigo', unidadeSigla: null, ativo: false }
    ]
  })
}));
import { IncluirItensModal } from '../IncluirItensModal';

describe('janela Incluir itens', () => {
  it('mostra o que falta do contrato, só programas ativos e o botão travado até ter beneficiário', () => {
    const html = renderToStaticMarkup(
      <IncluirItensModal
        contractKey="200331-00237-2026"
        contratoNumero="00237/2026"
        faltas={[
          { itemKey: '00044/2024-200331-00003', nome: 'Drone', contratado: 11, acompanhados: 4, faltam: 7 },
          { itemKey: '00044/2024-200331-00004', nome: 'Bateria', contratado: 2, acompanhados: 2, faltam: 0 }
        ]}
        onClose={() => {}}
      />
    );
    expect(html).toContain('Incluir itens');
    expect(html).toContain('Contrato 00237/2026 · unidades que não são de emenda');
    expect(html).toContain('Drone · faltam 7 de 11');
    expect(html).not.toContain('Bateria');
    expect(html).toContain('Pégasus · DGFNSP');
    expect(html).not.toContain('Programa antigo');
    expect(html).toContain('a Fiscalização já acompanha 4: faltam 7');
    expect(html).toMatch(/data-testid="fisc-incluir-salvar"[^>]*disabled|disabled[^>]*data-testid="fisc-incluir-salvar"/);
  });
});
