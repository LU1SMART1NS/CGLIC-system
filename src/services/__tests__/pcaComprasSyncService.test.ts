import { describe, expect, it, vi } from 'vitest';
import { MODALIDADES, anosDasCompras, leiturasDoDia, compraParaGravar, lerCompras, mensagemDasCompras, testarPcaCompras, type CompraDaFonte } from '../pcaComprasSyncService';

vi.mock('../supabaseClient', () => ({ supabase: null }));

const semEspera = async () => {};

/** Compra da fonte, no formato medido em 14/12/2026 (UASG 200331, 2025). */
const daFonte = (id: string, extra: Partial<CompraDaFonte> = {}): CompraDaFonte => ({
  idCompra: id,
  numeroControlePNCP: '00394494000136-1-000713/2025',
  anoCompraPncp: 2025,
  numeroCompra: '238',
  codigoModalidade: 6,
  modalidadeNome: 'Dispensa',
  amparoLegalNome: 'Lei 14.133/2021, Art. 75, VIII',
  processo: '08020.006656/2025-76',
  objetoCompra: 'Contratação emergencial de agência de passagens aéreas internacionais',
  srp: false,
  valorTotalEstimado: 106193.2824,
  valorTotalHomologado: 106193.2824,
  existeResultado: true,
  situacaoCompraNomePncp: 'Divulgada no PNCP',
  dataPublicacaoPncp: '2025-06-26T17:16:06',
  contratacaoExcluida: false,
  ...extra
});

const pagina = (resultado: CompraDaFonte[], paginasRestantes = 0) =>
  new Response(JSON.stringify({ resultado, totalRegistros: resultado.length, totalPaginas: 1, paginasRestantes }), { status: 200 });

describe('pcaComprasSyncService', () => {
  it('converte a compra da fonte e ignora a sem idCompra', () => {
    expect(compraParaGravar(daFonte('20033106002382025'))).toEqual({
      id_compra: '20033106002382025', numero_compra: '238', ano_compra: 2025, modalidade_codigo: 6, modalidade: 'Dispensa',
      amparo_legal: 'Lei 14.133/2021, Art. 75, VIII', processo: '08020.006656/2025-76',
      objeto: 'Contratação emergencial de agência de passagens aéreas internacionais', srp: false,
      valor_estimado: 106193.2824, valor_homologado: 106193.2824, existe_resultado: true, situacao: 'Divulgada no PNCP',
      numero_controle_pncp: '00394494000136-1-000713/2025', publicada_em: '2025-06-26', excluida: false
    });
    expect(compraParaGravar(daFonte('', {}))).toBeNull();
    expect(compraParaGravar(daFonte('x', { contratacaoExcluida: true }))?.excluida).toBe(true);
  });

  it('lê o ano corrente; de janeiro a março, também o anterior (em Brasília)', () => {
    expect(anosDasCompras(Date.parse('2026-12-14T12:00:00Z'))).toEqual([2026]);
    expect(anosDasCompras(Date.parse('2027-01-01T02:00:00Z'))).toEqual([2026]);
    expect(anosDasCompras(Date.parse('2027-01-01T04:00:00Z'))).toEqual([2027, 2026]);
    expect(anosDasCompras(Date.parse('2027-03-31T12:00:00Z'))).toEqual([2027, 2026]);
    expect(anosDasCompras(Date.parse('2027-04-01T12:00:00Z'))).toEqual([2027]);
  });

  it('lê as 14 modalidades, segue as páginas e junta pelo idCompra', async () => {
    const urls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes('codigoModalidade=5&') || url.endsWith('codigoModalidade=5')) {
        return url.includes('pagina=1&') ? pagina([daFonte('a', { codigoModalidade: 5 })], 1) : pagina([daFonte('b', { codigoModalidade: 5 }), daFonte('a', { codigoModalidade: 5 })]);
      }
      if (url.endsWith('codigoModalidade=6')) return pagina([daFonte('c')]);
      return pagina([]);
    }) as unknown as typeof fetch;
    const compras = await lerCompras('200331', 2025, { fetcher, esperar: semEspera });
    expect(compras.map((c) => c.id_compra)).toEqual(['a', 'b', 'c']);
    expect(urls).toHaveLength(MODALIDADES.length + 1);
    expect(urls[0]).toContain('unidadeOrgaoCodigoUnidade=200331&dataPublicacaoPncpInicial=2025-01-01&dataPublicacaoPncpFinal=2025-12-31&codigoModalidade=1');
  });

  it('falha numa modalidade: a UASG e o ano não são gravados, os outros seguem', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('unidadeOrgaoCodigoUnidade=200330') && url.endsWith('codigoModalidade=3')) return new Response('', { status: 200 });
      return pagina(url.endsWith('codigoModalidade=5') ? [daFonte(url.includes('200330') ? 'x' : 'y')] : []);
    }) as unknown as typeof fetch;
    const r = await testarPcaCompras({ fetcher, esperar: semEspera, agora: () => Date.parse('2027-02-10T12:00:00Z') });
    expect([...(r.falhas as string[])].sort()).toEqual([expect.stringMatching(/^2026 200330: /), expect.stringMatching(/^2027 200330: /)]);
    expect(r.leituras).toEqual(expect.arrayContaining([{ uasg: '200331', ano: 2027, compras: 1 }, { uasg: '200331', ano: 2026, compras: 1 }]));
  });

  it('de janeiro a março, alterna a ordem a cada dia para o ano anterior não ficar sempre pendente', () => {
    const chaves = (t: string) => leiturasDoDia(Date.parse(t)).map((l) => `${l.ano} ${l.uasg}`);
    const dia1 = chaves('2027-02-10T12:00:00Z');
    const dia2 = chaves('2027-02-11T12:00:00Z');
    expect(new Set([...dia1.slice(0, 2), ...dia2.slice(0, 2)]).size).toBe(4);
    expect(dia1).toHaveLength(4);
    // Fora de janeiro a março, só o ano corrente, na mesma ordem todo dia.
    expect(chaves('2026-12-14T12:00:00Z')).toEqual(chaves('2026-12-15T12:00:00Z'));
  });

  it('sem tempo, deixa para a próxima execução', async () => {
    let t = Date.parse('2027-02-10T12:00:00Z');
    const fetcher = vi.fn(async () => { t += 20_000; return pagina([]); }) as unknown as typeof fetch;
    const r = await testarPcaCompras({ fetcher, esperar: semEspera, agora: () => t, orcamentoMs: 40_000 });
    expect((r.leituras as unknown[]).length).toBe(1);
    expect(r.pendentes).toBe(3);
  });

  it('resume a leitura numa frase', () => {
    expect(mensagemDasCompras({ feitas: [{ uasg: '200331', ano: 2026, compras: 12, novas: 2 }], pendentes: 1, falhas: ['2025 200330: fora do ar'] }))
      .toBe('1 leitura(s); 200331 2026: 12 compras (2 novas); 1 para a próxima execução; falhas: 2025 200330: fora do ar');
  });
});
