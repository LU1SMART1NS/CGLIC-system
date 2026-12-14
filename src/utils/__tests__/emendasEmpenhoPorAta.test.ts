import { describe, it, expect } from 'vitest';
import { conferirPorAta, linhasParaConferirEmpenho, registrosDasAtas, seiDasNotas, type LinhaParaConferirEmpenho } from '../emendasConferenciaEmpenho';
import { autorizacaoDaAta, avisosDoPedido, progressoDoEmpenho, rotuloDaEtapaDoPedido } from '../emendasPedidos';
import type { DocumentoSeiDoPedido, ItemCaep, LinhaPedido, NotaDaLinha, PedidoEmenda } from '../../services/emendasService';

const linha = (id: string, itemKey: string, extra: Partial<LinhaPedido> = {}): LinhaPedido => ({
  id, ordem: 1, tipo: 'ITEM', itemKey, kitId: null, kitNome: null, kitVersao: null, kitComposicao: null,
  quantidade: 2, beneficiarioId: 'b', cancelada: false, canceladaMotivo: null,
  empenhoDocumentoSei: null, contratoNumero: null, despachoDocumentoSei: null, ccgaSituacao: null, ...extra
});
const pedido = (extra: Partial<PedidoEmenda>): PedidoEmenda => ({
  id: 'p1', numero: 1, autorId: 'C:1', etapa: 'CGOFI', origem: 'SISTEMA', observacao: null, contatoNome: null, contatoTelefone: null, contatoEmail: null, reservadoEm: '2026-03-01',
  minutaEm: '2026-03-02', minutaDocumentoSei: null, oficioNumero: null, oficioDocumentoSei: '41000001', oficioProcessoSei: null, oficioEm: '2026-03-05', divergencia: null, devolvidoEm: null,
  siopEmenda: null, siopEmendaAno: null, siopValor: null, siopGnd: null, conferidoEm: '2026-03-06', solicitadoEm: '2026-03-07', solicitadoDocumentoSei: '41000002',
  autorizadoEm: '2026-03-08', autorizadoDocumentoSei: '41000002', cgofiEm: '2026-03-09', cgofiDocumentoSei: '41000003',
  empenhadoEm: null, empenhadoDocumentosSei: [], contratacaoEm: null, contratacaoDocumentosSei: [], canceladoEm: null,
  canceladoMotivo: null, versao: 1, atualizadoPorNome: null, atualizadoEm: null, linhas: [], devolucoes: [], documentos: [], pedidoOrigemId: null, pedidoOrigemNome: null, anulacoes: [], emendaId: null, outrasEmendas: [], ...extra
});
const solicitacao = (id: string, ataKey: string, assinadaEm: string | null): DocumentoSeiDoPedido => ({
  id, etapa: 'AUTORIZACAO', numero: `3498${id.padStart(4, '0')}`, data: '2026-03-20', ataKey, assinadaEm, linhas: [], enviosCgofi: [], solicitacoes: []
});
const nota = (linhaId: string, numero: string, emitidaEm = '2026-03-27'): NotaDaLinha => ({
  linhaId, nota: numero, regra: 'SEI', motivo: null, contractKey: null, empenhoId: 'e', valorEmpenhado: 10, valorLiquidado: 0, valorPago: 0,
  entregaPrevista: null, entregaPrevistaValor: null, emitidaEm, atualizadoEm: null
});
const item = (itemKey: string, valorUnitario: number, fornecedor: string): ItemCaep =>
  ({ itemKey, numeroAta: itemKey.split('-')[0], codigoUasg: itemKey.split('-')[1], numeroItem: itemKey.split('-')[2], descricao: `Item ${itemKey}`, codigoPdm: null, valorUnitario, vigenciaFinal: null, ataEncerrada: false, alocado: 0, fornecedor }) as ItemCaep;

// Três atas: a 5 com dois beneficiários do mesmo item (nota lida e confere), a 18 com uma unidade a menos na nota, a 90
// autorizada e ainda sem nota, e a 91 sem a assinatura da Diretora do FNSP.
const A5 = '00005/2025-200342';
const A18 = '00018/2025-200331';
const A90 = '00090/2024-200331';
const A91 = '00091/2024-200331';
const linhas = [
  linha('l1', `${A5}-00004`, { quantidade: 3 }),
  linha('l2', `${A5}-00004`, { quantidade: 2, beneficiarioId: 'c' }),
  linha('l3', `${A18}-00001`, { quantidade: 4 }),
  linha('l4', `${A90}-00002`, { quantidade: 1 }),
  linha('l5', `${A91}-00003`, { quantidade: 1 }),
  linha('l6', `${A91}-00004`, { cancelada: true })
];
const itens = new Map([item(`${A5}-00004`, 100, 'Positivo'), item(`${A18}-00001`, 50, 'GM'), item(`${A90}-00002`, 10, 'Vanguarda'), item(`${A91}-00003`, 7, 'Vanguarda')].map((i) => [i.itemKey, i]));
const notas = new Map([nota('l1', '2026NE000060', '2026-03-31'), nota('l2', '2026NE000060', '2026-03-31'), nota('l3', '2026NE000045')].map((n) => [n.linhaId, n]));
const quantidades = new Map([
  ['l1', { nota: '2026NE000060', quantidade: 5 }],
  ['l2', { nota: '2026NE000060', quantidade: 5 }],
  ['l3', { nota: '2026NE000045', quantidade: 3 }]
]);
const precos = new Map([
  ['l1', { nota: '2026NE000060', unitario: 100 }],
  ['l2', { nota: '2026NE000060', unitario: 100 }],
  ['l3', { nota: '2026NE000045', unitario: 50 }]
]);
const documentos: DocumentoSeiDoPedido[] = [
  solicitacao('1', A5, '2026-03-26'),
  solicitacao('2', A18, '2026-03-20'),
  solicitacao('3', A90, '2026-03-26'),
  solicitacao('4', A91, null),
  { id: 'n1', etapa: 'EMPENHO', numero: '35105779', data: null, ataKey: null, assinadaEm: null, linhas: [], nota: '2026NE000060' }
];
const base = pedido({ linhas, documentos });
const nomes = (id: string | null) => (id === 'c' ? 'GM Ipojuca' : 'GM Camaragibe');

describe('conferência do empenho por ata (migration 345)', () => {
  const paraConferir = linhasParaConferirEmpenho(base, itens, notas, quantidades, precos, nomes);

  it('monta uma linha por item avulso ativo, com a nota, a quantidade e o preço lidos no Portal', () => {
    expect(paraConferir.map((l) => l.linhaId)).toEqual(['l1', 'l2', 'l3', 'l4', 'l5']);
    expect(paraConferir[0]).toMatchObject({ ata: A5, fornecedor: 'Positivo', nota: '2026NE000060', emitidaEm: '2026-03-31', notaQuantidade: 5, notaUnitario: 100, precoDoOficio: 100 });
    expect(paraConferir[3]).toMatchObject({ nota: null, notaQuantidade: null, notaUnitario: null });
  });

  it('agrupa por ata: soma os beneficiários do item e separa o que confere, a diferença e o que espera a nota', () => {
    const atas = conferirPorAta(paraConferir);
    expect(atas.map((a) => [a.numeroAta, a.situacao])).toEqual([
      ['00018/2025', 'DIFERENCA'],
      ['00005/2025', 'CONFERE'],
      ['00090/2024', 'SEM_NOTA'],
      ['00091/2024', 'SEM_NOTA']
    ]);
    const a5 = atas.find((a) => a.ata === A5)!;
    expect(a5.itens[0]).toMatchObject({ qtdPedido: 5, qtdNota: 5, beneficiarios: ['GM Camaragibe', 'GM Ipojuca'], situacao: 'CONFERE' });
    expect(a5.valorNotas).toBe(500);
    const a18 = atas.find((a) => a.ata === A18)!;
    expect(a18.itens[0].situacao).toBe('QUANTIDADE');
    expect(a18.diferencas).toBe(1);
  });

  it('nota ligada sem os itens lidos no Portal: SEM_ITENS, e não "aguardando nota"', () => {
    const semItens = linhasParaConferirEmpenho(base, itens, new Map([...notas, ['l4', nota('l4', '2026NE000449')]]), quantidades, precos, nomes);
    expect(conferirPorAta(semItens).find((a) => a.ata === A90)?.situacao).toBe('SEM_ITENS');
  });

  it('o SEI de cada nota vem do documento do empenho lido no processo', () => {
    expect(seiDasNotas(base).get('2026NE000060')).toBe('35105779');
  });

  it('autorização da ata: a solicitação que cobre os itens; sem assinatura, ainda não autorizada', () => {
    expect(autorizacaoDaAta(base, A90)?.assinadaEm).toBe('2026-03-26');
    expect(autorizacaoDaAta(base, A91)?.assinadaEm).toBeNull();
  });
});

describe('registro e progresso do empenho por ata', () => {
  it('antes do primeiro registro: nada por ata, sem rótulo parcial nem tarefa', () => {
    const e = progressoDoEmpenho(base);
    expect(e).toMatchObject({ total: 4, registradas: 0, porAta: false });
    expect(registrosDasAtas(base).size).toBe(0);
  });

  it('com a primeira ata registrada: "Empenho parcial" e a tarefa das atas autorizadas sem registro', () => {
    const registrado = (l: LinhaPedido) => (l.itemKey?.startsWith(A5) ? { ...l, empenhoDocumentoSei: '35105779', empenhoEm: '2026-03-31', empenhoPorNome: 'CAEP' } : l);
    const p = pedido({ etapa: 'EMPENHADO', empenhadoEm: '2026-03-31', linhas: linhas.map(registrado), documentos });
    expect(progressoDoEmpenho(p)).toMatchObject({ total: 4, registradas: 1, porAta: true, autorizadasSemRegistro: [A18, A90] });
    expect(registrosDasAtas(p).get(A5)).toMatchObject({ sei: '35105779', data: '2026-03-31', porAta: true, porNome: 'CAEP' });
    expect(rotuloDaEtapaDoPedido(p, notas)).toBe('Empenho parcial · 1 de 4 atas');
    const aviso = avisosDoPedido(p, itens, '2026-04-01', notas).find((a) => a.tipo === 'empenhoDaAta');
    expect(aviso?.texto).toContain('00018/2025 e 00090/2024');
    expect(aviso?.texto).toContain('1 de 4 atas');
    expect(aviso?.linhaId).toBe('l3');
  });

  it('SEI da planilha antiga conta como registrado, mas não liga o empenho por ata nem pode ser desfeito', () => {
    const p = pedido({ etapa: 'EMPENHADO', linhas: linhas.map((l) => ({ ...l, empenhoDocumentoSei: '41111111' })), documentos });
    expect(progressoDoEmpenho(p)).toMatchObject({ registradas: 4, porAta: false });
    expect(registrosDasAtas(p).get(A5)?.porAta).toBe(false);
    expect(avisosDoPedido(p, itens, '2026-04-01', notas).some((a) => a.tipo === 'empenhoDaAta')).toBe(false);
    expect(rotuloDaEtapaDoPedido(p, notas)).not.toContain('parcial');
  });

  it('todas as atas registradas: sem parcial e sem tarefa', () => {
    const p = pedido({ etapa: 'EMPENHADO', linhas: linhas.map((l) => ({ ...l, empenhoDocumentoSei: '41111111', empenhoEm: '2026-03-31' })), documentos });
    expect(progressoDoEmpenho(p)).toMatchObject({ registradas: 4, total: 4, autorizadasSemRegistro: [] });
    expect(rotuloDaEtapaDoPedido(p, notas)).not.toContain('parcial');
  });
});

describe('conferirPorAta com linhas montadas à mão', () => {
  it('preço da nota diferente do ofício é diferença', () => {
    const l: LinhaParaConferirEmpenho = {
      linhaId: 'x', itemKey: `${A5}-00001`, nome: 'Notebook', ata: A5, fornecedor: 'Positivo', beneficiario: 'GM', quantidade: 2,
      precoDoOficio: 100, nota: '2026NE000060', emitidaEm: '2026-03-31', notaQuantidade: 2, notaUnitario: 110
    };
    const [a] = conferirPorAta([l]);
    expect(a.situacao).toBe('DIFERENCA');
    expect(a.itens[0].situacao).toBe('PRECO');
    expect(a.valorPedido).toBe(200);
    expect(a.valorNotas).toBe(220);
  });
});
