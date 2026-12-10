import { describe, it, expect, vi } from 'vitest';

// Banco falso: uma ata com um item já com o código do Compras.gov.br e outro ainda sem (só lido pelo PNCP).
const linhas = vi.hoisted(() => [
  {
    numero_ata: '00049/2025', codigo_uasg: '200331', status_ata: 'Ata de Registro de Preços', data_vigencia_final: '2027-03-16',
    itens_ata: [
      { numero_item: '00001', codigo_item: 17183, tipo_item: 'Serviço', codigo_pdm: null, descricao_item: 'Serviço X' },
      { numero_item: '00002', codigo_item: null, tipo_item: null, codigo_pdm: 6811, descricao_item: 'Material Y' }
    ]
  }
]);

vi.mock('../supabaseClient', () => {
  const consulta: any = { eq: () => consulta, ilike: () => consulta, order: () => consulta, range: () => consulta, then: (ok: (r: unknown) => unknown) => ok({ data: linhas, error: null }) };
  return { isSupabaseConfigured: true, ehServidor: false, supabase: { from: () => ({ select: () => consulta }) } };
});

import { codigoDoItemParaGravar, fetchArpsWithItemsFromDb } from '../dbCacheService';

describe('código do item da ata (migration 334)', () => {
  it('grava o código e o tipo só quando a fonte traz o código', () => {
    expect(codigoDoItemParaGravar({ codigoItem: 603545, tipoItem: 'Material' })).toEqual({ codigo_item: 603545, tipo_item: 'Material' });
    expect(codigoDoItemParaGravar({ codigoItem: 17183, tipoItem: 'Serviço' })).toEqual({ codigo_item: 17183, tipo_item: 'Serviço' });
    expect(codigoDoItemParaGravar({ codigoItem: 17183, tipoItem: 'SERVICO' })).toEqual({ codigo_item: 17183, tipo_item: 'Serviço' });
    // PNCP: sem código, os dois nulos (o gatilho mantém o que já estava gravado).
    expect(codigoDoItemParaGravar({ codigoItem: null, tipoItem: 'Material' })).toEqual({ codigo_item: null, tipo_item: null });
    expect(codigoDoItemParaGravar({ codigoItem: 0, tipoItem: 'Material' })).toEqual({ codigo_item: null, tipo_item: null });
  });

  it('a leitura do banco traz o código gravado e não inventa o número do item no lugar', async () => {
    const { itemsByAta } = await fetchArpsWithItemsFromDb('200331');
    const itens = itemsByAta['00049/2025-200331'];
    expect(itens.map((i) => [i.numeroItem, i.codigoItem, i.tipoItem])).toEqual([
      ['00001', 17183, 'Serviço'],
      ['00002', null, 'Material']
    ]);
  });
});
