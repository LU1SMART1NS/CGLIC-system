import { afterEach, describe, expect, it, vi } from 'vitest';
import { contratoPeloNumero, empenhosPelaPagina, reaisComoTexto, type FontesDaNota } from '../contratosGovPelaTransparencia';
import { limparPaginasGuardadas } from '../contratosGovTransparenciaService';

const ARQUIVOS = import.meta.glob('./fixtures/contratosGovTransparencia/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const PAGINA = ARQUIVOS['./fixtures/contratosGovTransparencia/contrato-475876.html'];
const CONTRATOS_00305 = ARQUIVOS['./fixtures/contratosGovTransparencia/contratos-00305-2026.json'];

afterEach(() => {
  vi.unstubAllGlobals();
  limparPaginasGuardadas();
});

describe('reaisComoTexto', () => {
  it('formata como a API antiga', () => {
    expect(reaisComoTexto(1270002)).toBe('1.270.002,00');
    expect(reaisComoTexto(16518.66)).toBe('16.518,66');
    expect(reaisComoTexto(-5)).toBe('-5,00');
    expect(reaisComoTexto(null)).toBeNull();
  });
});

describe('empenhosPelaPagina', () => {
  it('usa a emissão e o credor do banco; só pergunta ao Tesouro as notas que o banco não tem', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(PAGINA)));
    const doTesouro = vi.fn(async (_ug: string, numero: string) =>
      numero === '2026NE000742' ? { data_emissao: '2026-12-10', credor_nome: 'NOVO', credor_cnpj_cpf: null } : null
    );
    const fontes: FontesDaNota = {
      doBanco: async (notas) => new Map(notas.filter((n) => n.numero.startsWith('2024')).map((n) => [`${n.ug}|${n.numero}`, { data_emissao: '2024-12-23', credor_nome: 'INBRA', credor_cnpj_cpf: '26.836.227/0001-65' }])),
      doTesouro
    };
    const r = await empenhosPelaPagina(475876, fontes);
    // 7 notas de 2024 no banco, a 742 no Tesouro, a 743 ainda em nenhum dos dois
    expect(r.empenhos.map((e) => e.numero)).toHaveLength(8);
    expect(r.aguardandoTesouro).toEqual(['200331 2026NE000743']);
    expect(doTesouro).toHaveBeenCalledTimes(2);
    expect(r.empenhos[0]).toMatchObject({ numero: '2024NE000268', data_emissao: '2024-12-23', credor_obj: { cnpj_cpf_idgener: '26.836.227/0001-65' }, id: 0 });
    expect(r.empenhos[7]).toMatchObject({ numero: '2026NE000742', data_emissao: '2026-12-10', credor: 'NOVO', empenhado: 49000 });
  });

  it('falha do Tesouro numa nota não derruba as outras', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(PAGINA)));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await empenhosPelaPagina(475876, {
      doBanco: async () => new Map(),
      doTesouro: async () => {
        throw new Error('Tesouro (STA) respondeu 503');
      }
    });
    expect(r.empenhos).toEqual([]);
    expect(r.aguardandoTesouro).toHaveLength(9);
  });

  it('falha do banco interrompe a leitura (não vira lista vazia)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(PAGINA)));
    await expect(
      empenhosPelaPagina(475876, {
        doBanco: async () => {
          throw new Error('banco fora');
        },
        doTesouro: async () => null
      })
    ).rejects.toThrow('banco fora');
  });
});

describe('contratoPeloNumero', () => {
  const linhas = JSON.parse(CONTRATOS_00305);
  const busca = (dados: unknown) =>
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/transparencia/contratos/1096242')) return new Response(PAGINA.replace(/00002\/2025/g, '00305/2026'));
      if (!init?.method) return new Response('<meta name="csrf-token" content="T">');
      return new Response(JSON.stringify(dados));
    });

  it('acha pelo número na unidade e lê a página', async () => {
    vi.stubGlobal('fetch', busca(linhas));
    const c = await contratoPeloNumero('305/2026', null, ['200331']);
    expect(c).toMatchObject({ id: 1096242, numero: '00305/2026' });
  });

  it('com dois contratos de mesmo número, não adivinha', async () => {
    const outro = [...linhas.data[0]];
    outro[outro.length - 1] = String(outro[outro.length - 1]).replace('1096242', '1096243');
    vi.stubGlobal('fetch', busca({ ...linhas, recordsFiltered: 2, data: [linhas.data[0], outro] }));
    await expect(contratoPeloNumero('00305/2026', null, ['200331'])).resolves.toBeNull();
  });

  it('nenhuma unidade com o contrato: null', async () => {
    vi.stubGlobal('fetch', busca({ recordsFiltered: 0, data: [] }));
    await expect(contratoPeloNumero('00305/2026', null, ['200331', '200330'])).resolves.toBeNull();
  });
});
