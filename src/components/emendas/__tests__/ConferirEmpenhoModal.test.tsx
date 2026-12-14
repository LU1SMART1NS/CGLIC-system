import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DocumentoSeiDoPedido, ItemCaep, LinhaPedido, NotaDaLinha, PedidoEmenda } from '../../../services/emendasService';

vi.mock('../../../hooks/useEmendas', () => ({
  hojeEmBrasilia: () => '2026-03-31',
  useQuantidadesDaNota: () => ({ data: new Map([['l1', { nota: '2026NE000060', quantidade: 8 }]]) }),
  usePrecosDaNota: () => ({ data: new Map([['l1', { nota: '2026NE000060', unitario: 100 }]]) }),
  useRegistrarEmpenhoDasAtas: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useDesfazerEmpenhoDaAta: () => ({ isPending: false, mutateAsync: vi.fn() })
}));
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

import { ConferirEmpenhoModal } from '../pedido360/ConferirEmpenhoModal';

const A = '00005/2025-200342';
const B = '00090/2024-200331';
const C = '00091/2024-200331';
const item = (k: string, numeroAta: string, nomeCurto: string, fornecedor: string): ItemCaep => ({
  itemKey: k, numeroAta, codigoUasg: k.split('-')[1], numeroItem: '00001', descricao: nomeCurto, codigoPdm: 1, valorUnitario: 100,
  vigenciaFinal: '2027-06-25', ataEncerrada: false, alocado: 100, nomeCurto, fornecedor
});
const itens = new Map([item(`${A}-00001`, '00005/2025', 'Notebook', 'POSITIVO'), item(`${B}-00001`, '00090/2024', 'Mouse', 'VANGUARDA'), item(`${C}-00001`, '00091/2024', 'Teclado', 'VANGUARDA')].map((i) => [i.itemKey, i]));
const linha = (id: string, itemKey: string, quantidade: number, extra: Partial<LinhaPedido> = {}): LinhaPedido => ({
  id, ordem: 1, tipo: 'ITEM', itemKey, kitId: null, kitNome: null, kitVersao: null, kitComposicao: null, quantidade, beneficiarioId: 'b',
  cancelada: false, canceladaMotivo: null, empenhoDocumentoSei: null, contratoNumero: null, despachoDocumentoSei: null, ...extra
});
const sol = (id: string, ataKey: string, numero: string, assinadaEm: string | null): DocumentoSeiDoPedido => ({
  id, etapa: 'AUTORIZACAO', numero, data: '2026-03-20', ataKey, assinadaEm, linhas: [], enviosCgofi: [], solicitacoes: []
});
const pedido = (linhas: LinhaPedido[], etapa: PedidoEmenda['etapa'] = 'CGOFI'): PedidoEmenda => ({
  id: 'p', numero: 1, autorId: 'A1', etapa, origem: 'SISTEMA', observacao: null, contatoNome: null, contatoTelefone: null, contatoEmail: null, reservadoEm: '2026-03-01',
  minutaEm: null, minutaDocumentoSei: null, oficioNumero: null, oficioDocumentoSei: null, oficioProcessoSei: null, oficioEm: null, divergencia: null, devolvidoEm: null,
  siopEmenda: '28630004', siopEmendaAno: null, siopValor: null, siopGnd: null, conferidoEm: null, solicitadoEm: null, solicitadoDocumentoSei: null, autorizadoEm: null, autorizadoDocumentoSei: null,
  cgofiEm: null, cgofiDocumentoSei: null, empenhadoEm: null, empenhadoDocumentosSei: [], contratacaoEm: null, contratacaoDocumentosSei: [], canceladoEm: null, canceladoMotivo: null,
  versao: 1, atualizadoPorNome: null, atualizadoEm: null, linhas, devolucoes: [],
  documentos: [
    sol('s1', A, '34980179', '2026-03-26'),
    sol('s2', B, '37263229', '2026-03-26'),
    sol('s3', C, '37263466', null),
    { id: 'e1', etapa: 'EMPENHO', numero: '35105779', data: null, ataKey: null, assinadaEm: null, linhas: [], nota: '2026NE000060' }
  ],
  pedidoOrigemId: null, pedidoOrigemNome: null, anulacoes: [], emendaId: null, outrasEmendas: [], oficioValor: 900
}) as PedidoEmenda;
const notas = new Map<string, NotaDaLinha>([
  ['l1', { linhaId: 'l1', nota: '2026NE000060', regra: 'SEI', motivo: null, contractKey: null, empenhoId: 'e', valorEmpenhado: 800, valorLiquidado: 0, valorPago: 0, entregaPrevista: null, entregaPrevistaValor: null, emitidaEm: '2026-03-31', atualizadoEm: null }]
]);
const render = (p: PedidoEmenda) =>
  renderToStaticMarkup(<ConferirEmpenhoModal pedido={p} itens={itens} notas={notas} nomeDoBeneficiario={() => 'GM Camaragibe'} onClose={() => {}} />);

describe('registrar o empenho por ata (migration 345)', () => {
  const linhas = [linha('l1', `${A}-00001`, 8), linha('l2', `${B}-00001`, 3), linha('l3', `${C}-00001`, 1)];

  it('a ata com a nota lida e conferida entra no lote, com o SEI da nota já lido do processo', () => {
    const html = render(pedido(linhas));
    expect(html).toContain('Registrar empenho por ata');
    expect(html).toContain('3 itens em 3 atas');
    expect(html).toContain('Registrar a ata que confere');
    expect(html).toContain('empenho-lote-sei-00005/2025-200342');
    expect(html).toContain('value="35105779"');
    expect(html).toContain('lido do processo SEI');
    expect(html).toContain('Autorização SEI 34980179 (26/03/2026) → 2026NE000060 (31/03/2026)');
    expect(html).toContain('O pedido passa a &quot;Empenhado&quot; na primeira ata registrada.');
  });

  it('separa a ata autorizada sem nota da que espera a assinatura da Diretora do FNSP', () => {
    const html = render(pedido(linhas));
    expect(html).toContain('Aguardando nota (1)');
    expect(html).toContain('Aguardando autorização (1)');
    expect(html).toContain('1 sem autorização assinada');
  });

  it('com uma ata registrada: empenho parcial e o registro com o SEI', () => {
    const registradas = linhas.map((l) => (l.id === 'l1' ? { ...l, empenhoDocumentoSei: '35105779', empenhoEm: '2026-03-31', empenhoPorNome: 'Ana' } : l));
    const html = render(pedido(registradas, 'EMPENHADO'));
    expect(html).toContain('1 de 3 atas registradas');
    expect(html).toContain('Empenho parcial: 1 de 3 atas');
    expect(html).toContain('Registradas (1)');
    expect(html).not.toContain('Registrar a ata que confere');
  });
});
