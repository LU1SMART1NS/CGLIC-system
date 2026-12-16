import { describe, it, expect, vi } from 'vitest';

vi.mock('../supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));

import {
  buscarPagamentosPeloPortal,
  dataDoPortal,
  filaDeEmpenhos,
  ordemBancariaDoPortal,
  pagamentosDoEmpenho,
  RECONSULTA_EMPENHO_HORAS,
  type DadosDoPagamentoPeloPortal,
  type FaturaSemNp,
  type NotaDoContrato,
  type OrdemDoPortal
} from '../pagamentoPeloPortalService';
import { ChaveRecusadaError } from '../itensNotasSiafiSyncService';

const relacionado = (fase: string, documento: string, data: string) => ({ fase, documento, documentoResumido: documento.slice(11), data, valor: '1,00' });
const docOb = (codigo: string, data: string, valor: string, observacao: string) => ({
  documento: codigo,
  documentoResumido: codigo.slice(11),
  data,
  valor,
  observacao,
  codigoFavorecido: '00.000.000/0001-00',
  nomeFavorecido: 'EMPRESA EXEMPLO LTDA',
  numeroProcesso: '00000.000000/2026-00'
});

describe('leitura do Portal', () => {
  it('converte a data do Portal', () => {
    expect(dataDoPortal('09/11/2026')).toBe('2026-11-09');
    expect(dataDoPortal('2026-11-09')).toBeNull();
    expect(dataDoPortal(undefined)).toBeNull();
  });

  it('fica só com os pagamentos (OB) entre os documentos do empenho, sem repetir', () => {
    const lista = [
      relacionado('Liquidação', '200330000012026NS003024', '04/09/2026'),
      relacionado('Pagamento', '200330000012026OB005760', '09/11/2026'),
      relacionado('Pagamento', '200330000012026DF800268', '06/11/2026'),
      relacionado('Pagamento', '200330000012026OB005760', '09/11/2026')
    ];
    expect(pagamentosDoEmpenho(lista)).toEqual([{ codigo: '200330000012026OB005760', data: '2026-11-09' }]);
  });

  it('resposta que não é lista é falha, não "sem pagamento"', () => {
    expect(() => pagamentosDoEmpenho({ erro: 'x' })).toThrow();
  });

  it('documento da OB vira linha da tabela; sem valor ou data, null', () => {
    const ob = ordemBancariaDoPortal(docOb('200331000012026OB160756', '19/11/2026', '3.106.950,00', 'PAGAMENTO DA NF 13701.'));
    expect(ob).toEqual({
      ug: '200331',
      gestao: '00001',
      numero: '2026OB160756',
      emissao: '2026-11-19',
      valor: 3106950,
      observacao: 'PAGAMENTO DA NF 13701.',
      favorecido_documento: '00.000.000/0001-00',
      favorecido_nome: 'EMPRESA EXEMPLO LTDA',
      processo: '00000.000000/2026-00'
    });
    expect(ordemBancariaDoPortal({ ...docOb('200331000012026OB160756', '19/11/2026', '', 'x') })).toBeNull();
    expect(ordemBancariaDoPortal({ ...docOb('200331000012026NS000001', '19/11/2026', '1,00', 'x') })).toBeNull();
  });
});

describe('fila de empenhos', () => {
  const agora = Date.parse('2026-12-15T12:00:00Z');
  const faturas: FaturaSemNp[] = [
    { id_fatura: 1, contract_key: '200331-00079-2024', emissao: '2026-10-07' },
    { id_fatura: 2, contract_key: '200331-00079-2024', emissao: '2026-09-01' },
    { id_fatura: 3, contract_key: '200331-00145-2025', emissao: '2026-06-03' }
  ];
  const notas: NotaDoContrato[] = [
    { contract_key: '200331-00079-2024', ug: '200331', numero: '2024NE000637' },
    { contract_key: '200331-00079-2024', ug: '200331', numero: '2023NE000001' }, // antes dos restos a pagar
    { contract_key: '200331-00145-2025', ug: '200330', numero: '2026NE000155' },
    { contract_key: '200331-00145-2025', ug: '200330', numero: '2025NE000278 HPE' }, // fora do formato
    { contract_key: '200331-99999-2026', ug: '200331', numero: '2026NE000999' } // contrato sem fatura pendente
  ];

  it('usa só empenhos dos contratos com fatura pendente, até 2 anos antes, com a fatura mais antiga', () => {
    const fila = filaDeEmpenhos(faturas, notas, new Map(), { agora });
    expect(fila).toEqual([
      { ug: '200330', numero: '2026NE000155', desde: '2026-06-03' },
      { ug: '200331', numero: '2024NE000637', desde: '2026-09-01' }
    ]);
  });

  it('nunca lidos primeiro, depois o mais antigo; lido há pouco sai da fila, a não ser forçando', () => {
    const recente = new Date(agora - 1 * 3600_000).toISOString();
    const antigo = new Date(agora - (RECONSULTA_EMPENHO_HORAS + 1) * 3600_000).toISOString();
    const fila = filaDeEmpenhos(faturas, notas, new Map([['200330|2026NE000155', recente], ['200331|2024NE000637', antigo]]), { agora });
    expect(fila.map((e) => e.numero)).toEqual(['2024NE000637']);
    const forcada = filaDeEmpenhos(faturas, notas, new Map([['200330|2026NE000155', recente]]), { agora, forcar: true });
    expect(forcada.map((e) => e.numero)).toEqual(['2024NE000637', '2026NE000155']);
  });
});

describe('busca dos pagamentos pelo Portal', () => {
  const faturas: FaturaSemNp[] = [{ id_fatura: 9, contract_key: '200331-00079-2024', emissao: '2026-10-07' }];
  const notas: NotaDoContrato[] = [
    { contract_key: '200331-00079-2024', ug: '200331', numero: '2024NE000637' },
    { contract_key: '200331-00079-2024', ug: '200331', numero: '2024NE000656' }
  ];

  function montar(respostas: Record<string, unknown>, conhecidas: string[] = []) {
    const gravadas: Array<{ ug: string; numero: string; novas: OrdemDoPortal[]; conhecidas: string[] }> = [];
    const dados: DadosDoPagamentoPeloPortal = {
      faturasSemNp: vi.fn(async () => faturas),
      notasDosContratos: vi.fn(async () => notas),
      consultas: vi.fn(async () => new Map()),
      obsConhecidas: vi.fn(async (codigos: string[]) => new Set(codigos.filter((c) => conhecidas.includes(c)))),
      gravar: vi.fn(async (ug, numero, novas, conh) => {
        gravadas.push({ ug, numero, novas, conhecidas: conh });
        return novas.length;
      })
    };
    const chamadas: string[] = [];
    const consultor = vi.fn(async (caminho: string) => {
      chamadas.push(caminho);
      if (!(caminho in respostas)) throw new Error(`sem resposta para ${caminho}`);
      const r = respostas[caminho];
      if (r instanceof Error) throw r;
      return r;
    });
    return { dados, consultor, gravadas, chamadas };
  }

  const REL_637 = '/documentos-relacionados?codigoDocumento=200331000012024NE000637&fase=1';
  const REL_656 = '/documentos-relacionados?codigoDocumento=200331000012024NE000656&fase=1';

  it('lê os pagamentos de cada empenho, busca só as OBs novas e posteriores à fatura, e grava por empenho', async () => {
    const { dados, consultor, gravadas, chamadas } = montar(
      {
        [REL_637]: [
          relacionado('Pagamento', '200331000012026OB160756', '19/11/2026'),
          relacionado('Pagamento', '200331000012026OB160793', '19/11/2026'),
          relacionado('Pagamento', '200331000012025OB000001', '10/03/2025') // antes da fatura
        ],
        [REL_656]: [],
        '/documentos/200331000012026OB160756': docOb('200331000012026OB160756', '19/11/2026', '3.106.950,00', 'PAGAMENTO DA NF 13701.')
      },
      ['200331000012026OB160793']
    );
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados, agora: () => Date.parse('2026-12-15T12:00:00Z') });

    expect(chamadas).toEqual([REL_656, REL_637, '/documentos/200331000012026OB160756']);
    expect(gravadas).toEqual([
      { ug: '200331', numero: '2024NE000656', novas: [], conhecidas: [] },
      { ug: '200331', numero: '2024NE000637', novas: [expect.objectContaining({ numero: '2026OB160756', valor: 3106950 })], conhecidas: ['200331000012026OB160793'] }
    ]);
    expect(r.erros).toEqual([]);
    expect(r.adiados).toBe(0);
    expect(r.partes).toContain('2 de 2 empenho(s) lidos no Portal');
    expect(r.partes).toContain('1 OB(s) do Portal gravada(s)');
    expect(dados.faturasSemNp).toHaveBeenCalledWith('200331', '2025-12-15');
  });

  it('falha num empenho não grava nada dele e não para os outros', async () => {
    const { dados, consultor, gravadas } = montar({ [REL_656]: new Error('Portal respondeu 500.'), [REL_637]: [] });
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados });
    expect(gravadas.map((g) => g.numero)).toEqual(['2024NE000637']);
    expect(r.erros).toEqual(['2024NE000656: Portal respondeu 500.']);
  });

  it('OB que o Portal devolve sem data ou valor fica de fora, sem travar o empenho', async () => {
    const { dados, consultor, gravadas } = montar({
      [REL_656]: [relacionado('Pagamento', '200331000012026OB141431', '19/11/2026'), relacionado('Pagamento', '200331000012026OB160756', '19/11/2026')],
      '/documentos/200331000012026OB141431': { documento: '200331000012026OB141431', data: '19/11/2026' },
      '/documentos/200331000012026OB160756': docOb('200331000012026OB160756', '19/11/2026', '10,00', 'NF 13701'),
      [REL_637]: []
    });
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados });
    expect(gravadas.map((g) => [g.numero, g.novas.map((o) => o.numero)])).toEqual([
      ['2024NE000656', ['2026OB160756']],
      ['2024NE000637', []]
    ]);
    expect(r.erros).toEqual([]);
    expect(r.lidos).toBe(2);
    expect(r.partes).toContain('1 OB(s) sem data ou valor no Portal (ex.: 2026OB141431)');
  });

  it('chave recusada interrompe a execução', async () => {
    const { dados, consultor, gravadas } = montar({ [REL_656]: new ChaveRecusadaError(401), [REL_637]: [] });
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados });
    expect(gravadas).toEqual([]);
    expect(r.erros).toHaveLength(1);
    expect(r.adiados).toBe(1);
  });

  it('respeita o orçamento de tempo: o que não coube fica para a próxima', async () => {
    let t = 0;
    const { dados, consultor, gravadas } = montar({ [REL_656]: [], [REL_637]: [] });
    consultor.mockImplementation(async () => {
      t += 60_000;
      return [];
    });
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados, orcamentoMs: 50_000, agora: () => t });
    expect(gravadas).toHaveLength(1);
    expect(r.adiados).toBe(1);
  });

  it('sem fatura pendente não consulta o Portal; sem chave não faz nada', async () => {
    const { dados, consultor } = montar({});
    (dados.faturasSemNp as any).mockResolvedValueOnce([]);
    const r = await buscarPagamentosPeloPortal('200331', { consultor, dados });
    expect(consultor).not.toHaveBeenCalled();
    expect(r.partes).toEqual(['nenhuma fatura sem NP à espera de pagamento']);
    const semChave = await buscarPagamentosPeloPortal('200331', { dados });
    expect(semChave.partes[0]).toMatch(/falta a chave/);
  });
});
