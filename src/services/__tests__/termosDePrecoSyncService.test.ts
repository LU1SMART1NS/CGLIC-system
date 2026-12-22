import { describe, it, expect, vi, beforeEach } from 'vitest';

const banco = vi.hoisted(() => ({
  fila: [] as unknown[],
  erroDaFila: null as null | { code: string; message: string },
  gravacoes: [] as Array<Record<string, any>>
}));
vi.mock('../supabaseClient', () => ({
  supabase: {
    rpc: vi.fn(async (nome: string, args: Record<string, unknown>) => {
      if (nome === 'atas_para_termos_de_preco') return { data: banco.erroDaFila ? null : banco.fila, error: banco.erroDaFila };
      banco.gravacoes.push(args.p_payload as Record<string, any>);
      return { data: { success: true }, error: null };
    })
  }
}));

import { sincronizarTermosDePreco } from '../termosDePrecoSyncService';

const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
const PDF = (t: string) => new Response(new TextEncoder().encode(`%PDF-1.4 ${t}`));
const reequilibrio = (de: string, para: string, sei: string, dia: string) =>
  PDF(`tem por objeto a recomposição do equilíbrio econômico-financeiro. R$ ${de} R$ ${para}. O preço registrado unitário passa a ser de R$ ${para} (por extenso) para o item 1. Documento assinado eletronicamente por FULANO, em ${dia}, às 10:33. Referência: Processo nº 08206.001124/2023-11 SEI nº ${sei}`);

const respostas: Record<string, () => Response> = {
  arquivos: () =>
    json([
      { sequencialDocumento: 3, titulo: 'Segundo reequilíbrio', url: 'https://pncp/3', dataPublicacaoPncp: '2026-11-02T09:00:00' },
      { sequencialDocumento: 1, titulo: 'Ata', url: 'https://pncp/1' },
      { sequencialDocumento: 2, titulo: 'Termo Aditivo 01/2026', url: 'https://pncp/2', dataPublicacaoPncp: '2026-09-10T09:13:21' }
    ]),
  'https://pncp/2': () => reequilibrio('4.257,00', '7.312,82', '148005827', '09/09/2026'),
  'https://pncp/3': () => reequilibrio('7.312,82', '8.000,00', '149000000', '01/11/2026')
};
const contexto = (restaMs = () => 90_000) => ({
  leitor: { textoDoPdf: async (b: Uint8Array) => new TextDecoder().decode(b), arquivosDoZip: async () => [] },
  fetcher: vi.fn(async (url: string) => (url.endsWith('/atas/1/arquivos') ? respostas.arquivos() : respostas[url]())) as any,
  esperar: async () => {},
  restaMs
});

describe('sincronizarTermosDePreco', () => {
  beforeEach(() => {
    banco.erroDaFila = null;
    banco.gravacoes = [];
    banco.fila = [{
      ata_id: 'a1', numero_ata: '00005/2025', codigo_uasg: '200342', numero_controle_pncp: '00394494000136-1-000918/2025-000001',
      documentos_pncp_lidos: [], itens: [{ numero_item: '00001', preco: 4257 }]
    }];
  });

  it('lê os termos em ordem; o segundo parte do preço que o primeiro deixou', async () => {
    const r = await sincronizarTermosDePreco(contexto());
    expect(r).toEqual({ lidas: 1, falhas: 0, pendentes: 0, primeiroErro: null });
    expect(banco.gravacoes[0]).toMatchObject({ ata_id: 'a1', documentos_lidos: [1, 2, 3], completo: true });
    expect(banco.gravacoes[0].termos.map((t: any) => [t.sei_documento, t.efeito_inicio, t.itens])).toEqual([
      ['148005827', '2026-09-09', [{ numero_item: '00001', preco_antes: 4257, preco: 7312.82 }]],
      ['149000000', '2026-11-01', [{ numero_item: '00001', preco_antes: 7312.82, preco: 8000 }]]
    ]);
  });

  it('documento já lido não é baixado de novo, mas a ata é gravada (um termo pode começar a valer hoje)', async () => {
    (banco.fila[0] as any).documentos_pncp_lidos = [1, 2, 3];
    const ctx = contexto();
    await sincronizarTermosDePreco(ctx);
    expect(ctx.fetcher).toHaveBeenCalledTimes(1);
    expect(banco.gravacoes[0]).toMatchObject({ documentos_lidos: [], termos: [], completo: true });
  });

  it('sem tempo no meio da ata: grava o que leu e ela volta para a fila', async () => {
    const restas = [90_000, 90_000, 10_000];
    const r = await sincronizarTermosDePreco(contexto(() => restas.shift() ?? 10_000));
    expect(r.pendentes).toBe(1);
    expect(banco.gravacoes[0]).toMatchObject({ documentos_lidos: [1, 2], completo: false });
  });

  it('antes da migration 359, não lê nada nem acusa falha', async () => {
    banco.erroDaFila = { code: 'PGRST202', message: 'Could not find the function' };
    expect(await sincronizarTermosDePreco(contexto())).toEqual({ lidas: 0, falhas: 0, pendentes: 0, primeiroErro: null });
  });
});
