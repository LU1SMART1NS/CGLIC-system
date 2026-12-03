import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../supabaseClient', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
// A trava do banco não é o assunto aqui: o resultado do trabalho é devolvido como está.
vi.mock('../sincronizacaoFontesService', async (orig) => ({
  ...(await orig<typeof import('../sincronizacaoFontesService')>()),
  executarComReserva: async (_r: string, _u: string, _o: unknown, trabalho: () => Promise<unknown>) => trabalho()
}));

import { contarDocumentosDasAtasPendentes, documentosDaListagem, sincronizarDocumentosDasAtas } from '../ataDocumentosSyncService';

/** Arquivos reais das atas 00005/2025 e 00008/2025 da UASG 200342 no PNCP (03/12/2026). Todos vêm como "Ata de Registro de Preços". */
const ARQUIVOS_ATA_05 = [
  { sequencialDocumento: 1, dataPublicacaoPncp: '2025-10-06T17:19:08', titulo: 'Ata de Registro de Preços nº 00005', tipoDocumentoNome: 'Ata de Registro de Preços' },
  { sequencialDocumento: 3, dataPublicacaoPncp: '2026-09-25T17:32:13', titulo: 'Prorrogação de vigência e renovação de quantitativo', tipoDocumentoNome: 'Ata de Registro de Preços' },
  { sequencialDocumento: 2, dataPublicacaoPncp: '2026-09-10T09:13:21', titulo: 'TERMO ADITIVO nº 0001/2026 À ATA DE REGISTRO DE PREÇOS Nº 05/2025/DTI/PF', tipoDocumentoNome: 'Ata de Registro de Preços' }
];

const ata = (n: string, seq: number) => ({ ata_id: `id-${n}`, numero_ata: n, codigo_uasg: '200342', numero_controle_pncp: `00394494000136-1-000918/2025-${String(seq).padStart(6, '0')}`, papel_senasp: 'PARTICIPANTE' });
const resposta = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { 'content-type': 'application/json' } });

describe('documentosDaListagem', () => {
  it('ignora o arquivo 1 (a própria ata), ordena pelo sequencial e corta a data de publicação', () => {
    expect(documentosDaListagem(ARQUIVOS_ATA_05)).toEqual([
      { sequencial: 2, titulo: 'TERMO ADITIVO nº 0001/2026 À ATA DE REGISTRO DE PREÇOS Nº 05/2025/DTI/PF', publicado_em: '2026-09-10' },
      { sequencial: 3, titulo: 'Prorrogação de vigência e renovação de quantitativo', publicado_em: '2026-09-25' }
    ]);
  });

  it('aceita lacunas no sequencial (na ata 00008 o PNCP lista 2 e 6) e repetidos', () => {
    const docs = documentosDaListagem([
      { sequencialDocumento: 6, titulo: 'Termo Aditivo - Prorrogação', dataPublicacaoPncp: '2026-10-06T16:47:45' },
      { sequencialDocumento: 2, titulo: 'Termo Aditivo de Reequilíbrio', dataPublicacaoPncp: '2026-09-25T17:22:14' },
      { sequencialDocumento: 2, titulo: 'repetido' }
    ]);
    expect(docs.map((d) => d.sequencial)).toEqual([2, 6]);
    expect(docs[0].titulo).toBe('Termo Aditivo de Reequilíbrio');
  });

  it('sem título usa o tipo do documento; sem data de publicação vai nulo (o banco trata como a classificar)', () => {
    expect(documentosDaListagem([{ sequencialDocumento: 4, tipoDocumentoNome: 'Apostilamento' }])).toEqual([{ sequencial: 4, titulo: 'Apostilamento', publicado_em: null }]);
  });

  it('lista vazia ou só com a ata não devolve documento', () => {
    expect(documentosDaListagem([])).toEqual([]);
    expect(documentosDaListagem([{ sequencialDocumento: 1, titulo: 'Ata' }])).toEqual([]);
  });
});

describe('sincronizarDocumentosDasAtas', () => {
  beforeEach(() => rpc.mockReset());

  it('lista os arquivos de cada ata (qualquer papel), grava os documentos e soma os novos', async () => {
    const fila = [ata('00005/2025', 1), ata('00008/2025', 4)];
    rpc.mockImplementation(async (nome: string) => {
      if (nome === 'atas_para_documentos') return { data: fila, error: null };
      if (nome === 'gravar_documentos_da_ata') return { data: 2, error: null };
      return { data: null, error: new Error(`rpc inesperada ${nome}`) };
    });
    const pedidos: string[] = [];
    const fetcher = (async (url: string) => {
      pedidos.push(String(url));
      return resposta(ARQUIVOS_ATA_05);
    }) as typeof fetch;

    const r = await sincronizarDocumentosDasAtas({ fetcher, esperar: async () => {}, agora: () => 0 });

    expect(r).toMatchObject({ status: 'SUCESSO', total: 4 });
    expect(pedidos).toEqual([
      '/api-pncp/api/pncp/v1/orgaos/00394494000136/compras/2025/918/atas/1/arquivos',
      '/api-pncp/api/pncp/v1/orgaos/00394494000136/compras/2025/918/atas/4/arquivos'
    ]);
    const gravacoes = rpc.mock.calls.filter((c) => c[0] === 'gravar_documentos_da_ata');
    expect(gravacoes).toHaveLength(2);
    expect(gravacoes[0][1].p_payload).toMatchObject({ ata_id: 'id-00005/2025', documentos: [{ sequencial: 2 }, { sequencial: 3 }] });
  });

  it('ata sem arquivos (404 no PNCP) ainda é gravada com lista vazia, para sair da fila', async () => {
    rpc.mockImplementation(async (nome: string) => (nome === 'atas_para_documentos' ? { data: [ata('00005/2025', 1)], error: null } : { data: 0, error: null }));
    const fetcher = (async () => new Response('{}', { status: 404 })) as typeof fetch;
    const r = await sincronizarDocumentosDasAtas({ fetcher, esperar: async () => {}, agora: () => 0 });
    expect(r).toMatchObject({ status: 'SUCESSO', total: 0 });
    expect(rpc).toHaveBeenCalledWith('gravar_documentos_da_ata', { p_payload: { ata_id: 'id-00005/2025', documentos: [] } });
  });

  it('uma ata que falha não derruba as outras: fica PARCIAL e diz quantas', async () => {
    rpc.mockImplementation(async (nome: string) => (nome === 'atas_para_documentos' ? { data: [ata('00005/2025', 1), ata('00008/2025', 4)], error: null } : { data: 1, error: null }));
    // O PNCP erra sempre na primeira ata (o pedido é refeito 3 vezes) e responde na segunda.
    const fetcher = (async (url: string) => (String(url).includes('/atas/1/') ? new Response('erro', { status: 500 }) : resposta(ARQUIVOS_ATA_05))) as typeof fetch;
    const r = await sincronizarDocumentosDasAtas({ fetcher, esperar: async () => {}, agora: () => 0 });
    expect(r).toMatchObject({ status: 'PARCIAL', total: 1, fontesComFalha: ['PNCP (documentos das atas)'] });
    expect((r as { mensagem: string }).mensagem).toMatch(/1 ata não pôde ser conferida/);
  });

  it('sem tempo no orçamento, as atas restantes ficam para a próxima execução', async () => {
    rpc.mockImplementation(async (nome: string) => (nome === 'atas_para_documentos' ? { data: [ata('00005/2025', 1), ata('00008/2025', 4)], error: null } : { data: 0, error: null }));
    const fetcher = (async () => resposta([])) as typeof fetch;
    let t = 0;
    const r = await sincronizarDocumentosDasAtas({ fetcher, esperar: async () => {}, agora: () => (t += 60_000), orcamentoMs: 100_000 });
    expect(r).toMatchObject({ status: 'PARCIAL' });
    expect((r as { mensagem: string }).mensagem).toMatch(/ficou? para a próxima execução|ficaram para a próxima execução/);
  });
});

describe('contarDocumentosDasAtasPendentes', () => {
  it('conta a fila por papel, sem gravar', async () => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: [ata('1', 1), ata('2', 2), { ...ata('3', 3), papel_senasp: 'GERENCIADORA' }], error: null });
    expect(await contarDocumentosDasAtasPendentes()).toEqual({ naFila: 3, porPapel: { PARTICIPANTE: 2, GERENCIADORA: 1 } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
