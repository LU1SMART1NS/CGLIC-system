import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchContratosGovEmpenhos, fetchPncpContractEmpenhos, TempoEsgotadoError, TEMPO_LIMITE_EMPENHOS_MS } from '../api';
import { limparPaginasGuardadas } from '../contratosGovTransparenciaService';

const resposta = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PAGINAS = import.meta.glob('./fixtures/contratosGovTransparencia/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const PAGINA = PAGINAS['./fixtures/contratosGovTransparencia/contrato-475876.html'];
const PAGINA_SEM_EMPENHOS = PAGINA.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>)/, '$1$2');
const html = (status: number, corpo: string) => new Response(corpo, { status });
const notaDoTesouro = (url: string) => {
  const numero = url.match(/(\d{4}NE\d{6})$/)?.[1] ?? '';
  return new Response(JSON.stringify({ numero, emissao: '2026-01-02', nome: 'FORNECEDOR', cpfcnpjugidgener: '00.000.000/0001-00' }));
};

describe('fetchContratosGovEmpenhos (página pública): falha da fonte não vira "sem empenho"', () => {
  afterEach(() => limparPaginasGuardadas());

  it('lista vazia só quando a página mostra o contrato sem empenho', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(200, PAGINA_SEM_EMPENHOS)));
    await expect(fetchContratosGovEmpenhos(977042)).resolves.toEqual([]);
  });

  it('devolve os empenhos da página, com emissão e credor do Tesouro', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.startsWith('/api-sta/') ? notaDoTesouro(url) : html(200, PAGINA))));
    const empenhos = await fetchContratosGovEmpenhos(475876);
    expect(empenhos).toHaveLength(9);
    expect(empenhos[0]).toMatchObject({ unidade_gestora: '200330', numero: '2024NE000268', data_emissao: '2026-01-02', empenhado: 24500, credor: 'FORNECEDOR' });
  });

  it('nota que o Tesouro ainda não tem fica de fora (não é inventada)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.startsWith('/api-sta/') ? new Response('{}') : html(200, PAGINA))));
    await expect(fetchContratosGovEmpenhos(475876)).resolves.toEqual([]);
  });

  it('HTTP de erro lança com o status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(500, '<html>')));
    await expect(fetchContratosGovEmpenhos(1)).rejects.toThrow(/respondeu 500/);
  });

  it('falha de rede lança com mensagem legível', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchContratosGovEmpenhos(1)).rejects.toThrow(/Falha de rede ao consultar o Contratos\.gov\.br/);
  });

  it('página fora do formato lança', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(200, '<html><body>Em manutenção</body></html>')));
    await expect(fetchContratosGovEmpenhos(1)).rejects.toThrow(/formato pode ter mudado/);
  });

  it('id que não é do Contratos.gov.br lança', async () => {
    await expect(fetchContratosGovEmpenhos('200331-00052-2018')).rejects.toThrow(/inválido/);
  });

  it('desiste depois do tempo limite (o contrato 22571 não respondia em 300 s)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          })
      )
    );
    const promessa = fetchContratosGovEmpenhos(22571);
    const verificacao = expect(promessa).rejects.toBeInstanceOf(TempoEsgotadoError);
    await vi.advanceTimersByTimeAsync(TEMPO_LIMITE_EMPENHOS_MS + 1);
    await verificacao;
    await expect(promessa).rejects.toThrow(/não respondeu em 30 s/);
  });
});

describe('fetchPncpContractEmpenhos', () => {
  it('404 ("Nenhum empenho do contrato encontrado") é lista vazia', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => resposta(404, { message: 'Nenhum empenho do contrato encontrado.' })));
    await expect(fetchPncpContractEmpenhos('00394494000136', '2025', '2662')).resolves.toEqual([]);
  });

  it('400 (parâmetro recusado) é lista vazia', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => resposta(400, { erros: [] })));
    await expect(fetchPncpContractEmpenhos('30911', '2026', '236')).resolves.toEqual([]);
  });

  it('429 e 5xx são falha da fonte', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => resposta(503, null)));
    await expect(fetchPncpContractEmpenhos('00394494000136', '2026', '1')).rejects.toThrow(/PNCP respondeu 503/);
    vi.stubGlobal('fetch', vi.fn(async () => resposta(429, null)));
    await expect(fetchPncpContractEmpenhos('00394494000136', '2026', '1')).rejects.toThrow(/PNCP respondeu 429/);
  });
});
