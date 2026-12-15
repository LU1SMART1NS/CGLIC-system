import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api', () => ({
  fetchContratosGovData: vi.fn(),
  fetchContratoItensComprasGov: vi.fn()
}));

import { fetchContratosGovData, fetchContratoItensComprasGov } from '../api';
import { fetchContractItemDetails, lerItensDoContrato } from '../contractItemsService';

const itemGov = {
  tipo_id: 'Material',
  catmatseritem_id: 'CARRETA REBOQUE',
  descricao_complementar: 'CARRETA REBOQUE CAPACIDADE 500 KG',
  quantidade: '27',
  valorunitario: '21.357,95',
  valortotal: '576.664,65',
  numero_item_compra: '00004'
};

const gov = (itens: any[]) => async () => itens;

describe('lerItensDoContrato', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.mocked(fetchContratosGovData).mockReset().mockResolvedValue({ items: [] });
    vi.mocked(fetchContratoItensComprasGov).mockReset().mockResolvedValue([]);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('não consulta o Contratos.gov.br (a rota de itens saiu do ar e a página pública não tem o número do item)', async () => {
    const r = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668 } as any);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetchContratosGovData).not.toHaveBeenCalled();
    expect(r).toEqual({ fonte: null, itens: [] });
  });

  it('com um leitor do Contratos.gov.br (API v1, quando houver acesso), usa os itens dele', async () => {
    const r = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668 } as any, { itensContratosGov: gov([itemGov]) });
    expect(r).toEqual({
      fonte: 'CONTRATOS_GOV',
      itens: [{ numeroItem: 4, descricao: 'CARRETA REBOQUE CAPACIDADE 500 KG', tipo: 'Material', codigoItem: null, quantidade: 27, valorUnitario: 21357.95, valorTotal: 576664.65 }]
    });
  });

  it('sem descrição complementar usa o nome do catálogo', async () => {
    const r = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026' } as any, { itensContratosGov: gov([{ ...itemGov, descricao_complementar: '' }]) });
    expect(r.itens[0].descricao).toBe('CARRETA REBOQUE');
  });

  it('sem itens no Contratos.gov.br, lê do Compras.gov.br pelo número de controle do PNCP', async () => {
    vi.mocked(fetchContratoItensComprasGov).mockResolvedValue([
      { numeroItem: '00002', codigoItem: 25631, descricaoIitem: 'Serviço de manutenção', tipoItem: 'Serviço', quantidadeItem: 12, valorUnitarioItem: 100, valorTotalItem: 1200 }
    ] as any);
    const r = await lerItensDoContrato({ uasg: '200330', numero: '00010', ano: '2025', numeroControlePncp: 'X-1' } as any);
    expect(fetchContratoItensComprasGov).toHaveBeenCalledWith('X-1');
    expect(r).toEqual({
      fonte: 'COMPRAS_GOV',
      itens: [{ numeroItem: 2, descricao: 'Serviço de manutenção', tipo: 'Serviço', codigoItem: 25631, quantidade: 12, valorUnitario: 100, valorTotal: 1200 }]
    });
  });

  it('as telas não pagam a consulta ao Compras.gov.br quando o Contratos.gov.br responde', async () => {
    await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668, numeroControlePncp: 'X-1' } as any, { itensContratosGov: gov([itemGov]) });
    expect(fetchContratoItensComprasGov).not.toHaveBeenCalled();
  });

  it('com comCodigo, junta o código CATMAT/CATSER do Compras.gov.br pelo número do item e pelo tipo', async () => {
    const leitor = gov([itemGov, { ...itemGov, tipo_id: 'Serviço', numero_item_compra: '7' }, { ...itemGov, numero_item_compra: '9' }]);
    vi.mocked(fetchContratoItensComprasGov).mockResolvedValue([
      { numeroItem: '00004', codigoItem: 606413, tipoItem: 'Material' },
      // Mesmo número, outro catálogo: não junta.
      { numeroItem: '00007', codigoItem: 25631, tipoItem: 'Material' }
    ] as any);
    const r = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668, numeroControlePncp: 'X-1' } as any, { comCodigo: true, itensContratosGov: leitor });
    expect(fetchContratoItensComprasGov).toHaveBeenCalledWith('X-1');
    expect(r.fonte).toBe('CONTRATOS_GOV');
    expect(r.itens.map((i) => [i.numeroItem, i.codigoItem])).toEqual([[4, 606413], [7, null], [9, null]]);
  });

  it('com comCodigo e o Compras.gov.br sem resposta, segue com os itens e sem código', async () => {
    const leitor = gov([{ ...itemGov, tipo_id: 'SERVICO' }]);
    vi.mocked(fetchContratoItensComprasGov).mockResolvedValue([{ numeroItem: '4', codigoItem: 25631, tipoItem: 'Serviço' }] as any);
    const r = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668, numeroControlePncp: 'X-1' } as any, { comCodigo: true, itensContratosGov: leitor });
    // "SERVICO" e "Serviço" são o mesmo tipo.
    expect(r.itens[0].codigoItem).toBe(25631);
    vi.mocked(fetchContratoItensComprasGov).mockResolvedValue([]);
    const sem = await lerItensDoContrato({ uasg: '200331', numero: '00173', ano: '2026', contratoId: 924668, numeroControlePncp: 'X-1' } as any, { comCodigo: true, itensContratosGov: leitor });
    expect(sem.itens).toHaveLength(1);
    expect(sem.itens[0].codigoItem).toBeNull();
  });

  it('nenhuma fonte com itens: fonte nula e lista vazia', async () => {
    expect(await lerItensDoContrato({ uasg: '200330', numero: '1', ano: '2025' } as any)).toEqual({ fonte: null, itens: [] });
  });

  it('a leitura resumida dos vínculos sai da mesma leitura (número do item -> quantidade e preço)', async () => {
    vi.mocked(fetchContratoItensComprasGov).mockResolvedValue([
      { numeroItem: '00004', quantidadeItem: 27, valorUnitarioItem: 21357.95 },
      { numeroItem: null, quantidadeItem: 1, valorUnitarioItem: 1 }
    ] as any);
    const detalhes = await fetchContractItemDetails({ uasg: '200331', numero: '00173', ano: '2026', contratoId: '924668', numeroControlePncp: 'X-1' } as any);
    expect(Array.from(detalhes)).toEqual([[4, { quantidade: 27, valorUnitario: 21357.95 }]]);
  });
});
