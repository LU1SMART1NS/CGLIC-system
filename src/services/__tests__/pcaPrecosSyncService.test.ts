import { describe, expect, it, vi } from 'vitest';
import { lerClasse, mediana, mensagemDosPrecos, precosDaClasse, testarPcaPrecos, type BancoDosPrecos, type LinhaDoCatalogo } from '../pcaPrecosSyncService';

vi.mock('../supabaseClient', () => ({ supabase: null }));

const semEspera = async () => {};
const linha = (codigoUasg: string, codigoItemCatalogo: string, valorUnitarioItem: number | null): LinhaDoCatalogo => ({ codigoUasg, codigoItemCatalogo, valorUnitarioItem });
const pagina = (resultado: LinhaDoCatalogo[], paginasRestantes = 0) => new Response(JSON.stringify({ resultado, paginasRestantes }), { status: 200 });

describe('pcaPrecosSyncService', () => {
  it('mediana com número par e ímpar de valores', () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
  });

  it('preços por código: sem as UASGs da CGLIC, sem valor zerado, com o número de UASGs', () => {
    const p = precosDaClasse([
      linha('160001', '25631', 10), linha('160001', '25631', 14), linha('170002', '25631', 12), linha('180003', '25631', 30),
      linha('200331', '25631', 999), linha('200330', '25631', 999), linha('190004', '25631', 0), linha('190004', '25631', null),
      linha('160001', '304622', 2800)
    ]);
    expect(precosDaClasse([linha('160001', '25631', 10), linha('160001', '304622', 2800)], ['304622']).map((x) => x.codigo_item)).toEqual(['304622']);
    expect(p).toEqual([
      { codigo_item: '25631', mediana: 13, minimo: 10, maximo: 30, orgaos: 3, registros: 4 },
      { codigo_item: '304622', mediana: 2800, minimo: 2800, maximo: 2800, orgaos: 1, registros: 1 }
    ]);
  });

  it('lê a classe pelas páginas, com o tipo e o ano certos; passou de 10 páginas, fica incompleta', async () => {
    const urls: string[] = [];
    const fetcher = vi.fn(async (u: string) => { urls.push(u); return pagina([linha('160001', '1', 1)], u.includes('pagina=2&') ? 0 : 1); }) as unknown as typeof fetch;
    const r = await lerClasse({ ano_pca: 2027, classificacao: 'SERVICO', codigo_classe: 1234 }, { fetcher, esperar: semEspera });
    expect(r).toMatchObject({ completo: true });
    expect(r.linhas).toHaveLength(2);
    expect(urls[0]).toContain('anoPcaProjetoCompra=2027&tipo=Servico&codigo=1234');
    const sempre = vi.fn(async () => pagina([linha('160001', '1', 1)], 5)) as unknown as typeof fetch;
    const g = await lerClasse({ ano_pca: 2027, classificacao: 'MATERIAL', codigo_classe: 7510 }, { fetcher: sempre, esperar: semEspera });
    expect(g.completo).toBe(false);
    expect(sempre).toHaveBeenCalledTimes(10);
  });

  it('segue a fila do banco até o tempo acabar; falha numa classe não para as outras', async () => {
    let t = 0;
    const banco: BancoDosPrecos = {
      classes: vi.fn(async () => [
        { ano_pca: 2027, classificacao: 'MATERIAL' as const, codigo_classe: 1, codigos: ['x1'] },
        { ano_pca: 2027, classificacao: 'MATERIAL' as const, codigo_classe: 2, codigos: [] },
        { ano_pca: 2027, classificacao: 'MATERIAL' as const, codigo_classe: 3, codigos: [] },
        { ano_pca: 2027, classificacao: 'MATERIAL' as const, codigo_classe: 4, codigos: [] }
      ]),
      gravar: vi.fn(async (l) => l.precos.length)
    };
    const fetcher = vi.fn(async (u: string) => {
      t += 30_000;
      if (u.includes('codigo=2')) return new Response('', { status: 200 });
      return pagina([linha('160001', `x${u.slice(-1)}`, 5)]);
    }) as unknown as typeof fetch;
    const r = await testarPcaPrecos({ banco, fetcher, esperar: semEspera, agora: () => t, orcamentoMs: 100_000 });
    expect(r).toMatchObject({ lidas: 1, itens: 1, pendentes: 2 });
    expect((r.falhas as string[])[0]).toMatch(/^material 2 \(PCA 2027\): /);
  });

  it('resume a execução numa frase', () => {
    expect(mensagemDosPrecos({ lidas: 0, itens: 0, pendentes: 0, incompletas: 0, falhas: [] })).toBe('nenhuma classe vencida (todas lidas há menos de 7 dias)');
    expect(mensagemDosPrecos({ lidas: 30, itens: 120, pendentes: 115, incompletas: 1, falhas: ['a'] }))
      .toBe('30 classe(s) lida(s), 120 itens com preço de outros órgãos; 1 com mais de 5.000 linhas (mediana das primeiras); 115 para as próximas execuções; falhas: a');
  });
});
