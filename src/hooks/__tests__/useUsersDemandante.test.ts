import { beforeEach, describe, expect, it, vi } from 'vitest';
import { avisoSemCoordenacao, coordenacoesDaDiretoria, coordenacoesParaEscolher } from '../../utils/unidadesInternas';
import { definirCoordenacaoDoDemandante, listarVinculosDemandas } from '../../services/demandasVinculosService';
import { supabase } from '../../services/supabaseClient';

vi.mock('../../services/supabaseClient', () => ({ isSupabaseConfigured: true, supabase: { rpc: vi.fn() } }));
const rpc = supabase!.rpc as unknown as ReturnType<typeof vi.fn>;

const UNIDADES = [
  { id: 'd', sigla: 'D', ativo: true, tipo: 'diretoria' as const },
  { id: 'g', sigla: 'G', ativo: true, tipo: 'coordenacao_geral' as const, superiorId: 'd' },
  { id: 'c1', sigla: 'C1', ativo: true, tipo: 'coordenacao' as const, superiorId: 'g' },
  { id: 'c2', sigla: 'C2', ativo: false, tipo: 'coordenacao' as const, superiorId: 'd' },
  { id: 'x', sigla: 'X', ativo: true, tipo: null }
];

describe('Coordenação do Demandante', () => {
  it('sem nenhuma Coordenação, diz o que falta e quais unidades estão sem tipo', () => {
    const u = (sigla: string, tipo: 'diretoria' | null, ativo = true) => ({ id: sigla, sigla, tipo, ativo });
    expect(avisoSemCoordenacao([u('DIR', 'diretoria'), u('COX', null), u('VELHA', null, false)])).toContain('Sem tipo definido: COX. Classifique');
    expect(avisoSemCoordenacao([u('DIR', 'diretoria')])).not.toContain('Sem tipo');
  });

  beforeEach(() => rpc.mockReset());

  it('oferece as Coordenações ativas e a que já está gravada', () => {
    expect(coordenacoesParaEscolher(UNIDADES, '').map((u) => u.id)).toEqual(['c1']);
    expect(coordenacoesParaEscolher(UNIDADES, 'c2').map((u) => u.id)).toEqual(['c1', 'c2']);
    expect(coordenacoesDaDiretoria(UNIDADES, 'd').map((u) => u.id)).toEqual(['c1']);
  });

  it('mostra a recusa do banco sem o código', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'INVALID_PAYLOAD: Escolha uma Coordenação ativa de Unidades Internas.' } });
    await expect(definirCoordenacaoDoDemandante('u', 'c2')).rejects.toThrow(/^Escolha uma Coordenação ativa/);
  });

  it('lê os vínculos no formato da tela', async () => {
    rpc.mockResolvedValue({ data: [{ user_id: 'u', nome: 'N', email: 'e', unidade_id: 'c1', papel: 'COORDENACAO', ativo: true }], error: null });
    expect(await listarVinculosDemandas()).toEqual([{ userId: 'u', nome: 'N', email: 'e', unidadeId: 'c1', papel: 'COORDENACAO', ativo: true }]);
  });
});
