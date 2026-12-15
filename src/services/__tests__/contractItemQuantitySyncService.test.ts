import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api', () => ({
  fetchContratoItensComprasGov: vi.fn()
}));
vi.mock('../../adapters/arpContractLinkRpcAdapter', () => ({ syncContractItemQuantityRpc: vi.fn() }));

import * as api from '../api';
import * as rpcAdapter from '../../adapters/arpContractLinkRpcAdapter';
import { fetchContractItemDetails } from '../contractItemsService';
import { syncContractItemQuantity } from '../contractItemQuantitySyncService';

const contract = { uasg: '200331', numero: '001602026', ano: 2026, numeroControlePncp: '00394494000136-2-000126/2026' };

describe('fetchContractItemDetails', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lê quantidade e preço unitário dos itens do contrato (formato BR)', async () => {
    vi.mocked(api.fetchContratoItensComprasGov).mockResolvedValueOnce([
      { numeroItem: '00001', quantidadeItem: 400, valorUnitarioItem: 1394 }
    ] as any);
    const details = await fetchContractItemDetails(contract);
    expect(details.get(1)).toEqual({ quantidade: 400, valorUnitario: 1394 });
  });

  it('lê os itens do Compras.gov pelo número de controle do PNCP', async () => {
    vi.mocked(api.fetchContratoItensComprasGov).mockResolvedValueOnce([
      { numeroItem: '3', quantidadeItem: 60, valorUnitarioItem: 1394 } as any
    ]);
    const details = await fetchContractItemDetails({ ...contract, numeroControlePncp: '00394494000136-2-000126/2026' });
    expect(details.get(3)).toEqual({ quantidade: 60, valorUnitario: 1394 });
  });
});

describe('syncContractItemQuantity', () => {
  beforeEach(() => vi.clearAllMocks());

  const params = {
    numeroAta: '00059/2025',
    uasg: '200331',
    numeroItem: '1',
    contractKey: '200331-00160-2026',
    contract
  };

  it('grava a quantidade contratada do item lida da API no vínculo', async () => {
    vi.mocked(api.fetchContratoItensComprasGov).mockResolvedValueOnce([
      { numeroItem: '00001', quantidadeItem: 400, valorUnitarioItem: 1394 },
      { numeroItem: '00002', quantidadeItem: 9, valorUnitarioItem: 10 }
    ] as any);
    vi.mocked(rpcAdapter.syncContractItemQuantityRpc).mockResolvedValueOnce({} as any);

    const result = await syncContractItemQuantity(params);

    expect(rpcAdapter.syncContractItemQuantityRpc).toHaveBeenCalledWith({
      itemKey: '00059/2025-200331-00001',
      contractKey: '200331-00160-2026',
      quantidade: 400,
      valorUnitario: 1394
    });
    expect(result).toEqual({ quantidade: 400, valorUnitario: 1394, listado: true });
  });

  it('registra nulo quando a API lista o contrato mas não lista o item', async () => {
    vi.mocked(api.fetchContratoItensComprasGov).mockResolvedValueOnce([
      { numeroItem: '00005', quantidadeItem: 2, valorUnitarioItem: 1 }
    ] as any);
    vi.mocked(rpcAdapter.syncContractItemQuantityRpc).mockResolvedValueOnce({} as any);

    const result = await syncContractItemQuantity(params);

    expect(rpcAdapter.syncContractItemQuantityRpc).toHaveBeenCalledWith(expect.objectContaining({ quantidade: null, valorUnitario: null }));
    expect(result.listado).toBe(false);
  });

  it('não marca como lido quando a API não devolve nenhum item', async () => {
    vi.mocked(api.fetchContratoItensComprasGov).mockResolvedValueOnce([]);

    await expect(syncContractItemQuantity(params)).rejects.toThrow(/não retornou os itens/);
    expect(rpcAdapter.syncContractItemQuantityRpc).not.toHaveBeenCalled();
  });
});
