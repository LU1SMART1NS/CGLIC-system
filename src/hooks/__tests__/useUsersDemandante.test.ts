import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requisitanteDe, unidadesAbaixo, unidadesDaColeta } from '../../utils/unidadesInternas';
import { definirUnidadeNaColeta, listarVinculosDemandas } from '../../services/demandasVinculosService';
import { supabase } from '../../services/supabaseClient';

vi.mock('../../services/supabaseClient', () => ({ isSupabaseConfigured: true, supabase: { rpc: vi.fn() } }));
const rpc = supabase!.rpc as unknown as ReturnType<typeof vi.fn>;

const UNIDADES = [
  { id: 'd', sigla: 'D', ativo: true, tipo: 'diretoria' as const, requisitante: true },
  { id: 'g', sigla: 'G', ativo: true, tipo: 'coordenacao_geral' as const, superiorId: 'd' },
  { id: 'c1', sigla: 'C1', ativo: true, tipo: 'coordenacao' as const, superiorId: 'g' },
  { id: 'c2', sigla: 'C2', ativo: false, tipo: 'coordenacao' as const, superiorId: 'd' },
  { id: 'x', sigla: 'X', ativo: true, tipo: null }
];

describe('Unidade da pessoa na coleta', () => {
  beforeEach(() => rpc.mockReset());

  it('oferece as unidades ativas que têm requisitante e a que já está gravada', () => {
    expect(unidadesDaColeta(UNIDADES).map((u) => u.id)).toEqual(['d', 'g', 'c1']);
    expect(unidadesDaColeta(UNIDADES, 'c2').map((u) => u.id)).toEqual(['d', 'g', 'c1', 'c2']);
  });

  it('a demanda vai para a requisitante mais próxima, a própria unidade inclusive', () => {
    expect([requisitanteDe(UNIDADES, 'c1')?.id, requisitanteDe(UNIDADES, 'd')?.id, requisitanteDe(UNIDADES, 'x')]).toEqual(['d', 'd', null]);
    const comGeral = UNIDADES.map((u) => (u.id === 'g' ? { ...u, requisitante: true } : u));
    expect(requisitanteDe(comGeral, 'c1')?.id).toBe('g');
    expect([unidadesAbaixo(comGeral, 'd').map((u) => u.id), unidadesAbaixo(comGeral, 'g').map((u) => u.id)]).toEqual([['c2'], ['c1']]);
  });

  it('mostra a recusa do banco sem o código', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'INVALID_PAYLOAD: Escolha uma unidade ativa de Unidades Internas.' } });
    await expect(definirUnidadeNaColeta({ userId: 'u', unidadeId: 'c2' })).rejects.toThrow(/^Escolha uma unidade ativa/);
  });

  it('lê os vínculos no formato da tela', async () => {
    rpc.mockResolvedValue({ data: [{ user_id: 'u', nome: 'N', email: 'e', unidade_id: 'c1', ativo: true }], error: null });
    expect(await listarVinculosDemandas()).toEqual([{ userId: 'u', nome: 'N', email: 'e', unidadeId: 'c1', ativo: true }]);
  });
});
