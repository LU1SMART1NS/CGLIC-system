import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Entregas da Fiscalização numa leitura só (migration 328), com a leitura em páginas enquanto ela não estiver no banco. */
const banco = vi.hoisted(() => ({ chamadas: [] as string[], json: { data: null as unknown, error: null as unknown } }));

vi.mock('../supabaseClient', () => {
  const pagina = (de: number) => ({ data: de === 0 ? [{ id: 'b', contract_key: 'c1' }, { id: 'a', contract_key: 'c1' }] : [], error: null });
  return {
    isSupabaseConfigured: true,
    supabase: {
      rpc: (nome: string) => {
        banco.chamadas.push(nome);
        if (nome === 'fisc_entregas_lista_json') return Promise.resolve(banco.json);
        return { order: () => ({ range: (de: number) => Promise.resolve(pagina(de)) }) };
      }
    }
  };
});

import { fetchEntregasFiscalizacao } from '../fiscalizacaoService';

describe('fetchEntregasFiscalizacao', () => {
  beforeEach(() => {
    banco.chamadas = [];
  });

  it('lê tudo numa chamada só pela função nova', async () => {
    banco.json = { data: [{ id: 'a', contract_key: 'c1' }, { id: 'b', contract_key: 'c2' }], error: null };
    const entregas = await fetchEntregasFiscalizacao();
    expect(entregas.map((e) => e.id)).toEqual(['a', 'b']);
    expect(banco.chamadas).toEqual(['fisc_entregas_lista_json']);
  });

  it('sem a migration no banco, lê em páginas pela função antiga', async () => {
    banco.json = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.fisc_entregas_lista_json' } };
    const entregas = await fetchEntregasFiscalizacao();
    expect(entregas).toHaveLength(2);
    expect(banco.chamadas[0]).toBe('fisc_entregas_lista_json');
    expect(banco.chamadas.slice(1).every((n) => n === 'fisc_entregas_lista')).toBe(true);
  });

  it('outra falha não cai para as páginas: vira erro na tela', async () => {
    banco.json = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
    await expect(fetchEntregasFiscalizacao()).rejects.toBeTruthy();
    expect(banco.chamadas).toEqual(['fisc_entregas_lista_json']);
  });
});
