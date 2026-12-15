import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchContratosGovGarantias, fetchContratosGovHistorico, fetchContratosGovResponsaveis } from '../api';
import { limparPaginasGuardadas } from '../contratosGovTransparenciaService';

const PAGINAS = import.meta.glob('./fixtures/contratosGovTransparencia/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const PAGINA = PAGINAS['./fixtures/contratosGovTransparencia/contrato-475876.html'];
const html = (status: number, corpo: string) => new Response(corpo, { status });

describe('consultas por contrato no Contratos.gov.br (página pública)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    limparPaginasGuardadas();
  });

  it('as três leituras saem de uma única página', async () => {
    const f = vi.fn(async () => html(200, PAGINA));
    vi.stubGlobal('fetch', f);
    const historico = await fetchContratosGovHistorico(475876, { falharSeErro: true });
    const responsaveis = await fetchContratosGovResponsaveis(475876, { falharSeErro: true });
    const garantias = await fetchContratosGovGarantias(475876, { falharSeErro: true });
    expect(f).toHaveBeenCalledTimes(1);
    expect(historico).toHaveLength(3);
    expect(historico[0]).toMatchObject({ tipo: 'Contrato', numero: '00002/2025', data_assinatura: '2025-02-12', valor_global: '1.706.600,00' });
    expect(responsaveis).toHaveLength(5);
    expect(responsaveis[4]).toMatchObject({ funcao_id: 'Gestor', situacao: 'Ativo' });
    expect(responsaveis[4].usuario).toMatch(/^\*\*\*\.000\.000-\*\* - PESSOA/);
    expect(garantias).toEqual([]);
  });

  it('sem opção: falha vira lista vazia (comportamento antigo)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(503, '')));
    await expect(fetchContratosGovHistorico(1)).resolves.toEqual([]);
    await expect(fetchContratosGovResponsaveis(1)).resolves.toEqual([]);
    await expect(fetchContratosGovGarantias(1)).resolves.toEqual([]);
  });

  it('falharSeErro: erro HTTP, página fora do formato e falha de rede lançam', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(503, '')));
    await expect(fetchContratosGovHistorico(1, { falharSeErro: true })).rejects.toThrow('503');
    vi.stubGlobal('fetch', vi.fn(async () => html(200, '<html>manutenção</html>')));
    await expect(fetchContratosGovResponsaveis(2, { falharSeErro: true })).rejects.toThrow('formato');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchContratosGovGarantias(3, { falharSeErro: true })).rejects.toThrow('Failed to fetch');
  });
});
