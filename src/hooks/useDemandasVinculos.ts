import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { definirUnidadeNaColeta, listarMeusVinculos, listarVinculosDemandas, type MeuVinculo, type VinculoDaColeta } from '../services/demandasVinculosService';

export const VINCULOS_QUERY_KEY = ['demandas-vinculos'] as const;

export function useVinculosDemandas() {
  return useQuery<VinculoDaColeta[], Error>({ queryKey: VINCULOS_QUERY_KEY, queryFn: listarVinculosDemandas, staleTime: 5 * 60 * 1000 });
}

export function useMeusVinculos() {
  return useQuery<MeuVinculo[], Error>({ queryKey: [...VINCULOS_QUERY_KEY, 'meus'], queryFn: listarMeusVinculos, staleTime: 5 * 60 * 1000 });
}

export function useDefinirUnidadeNaColeta() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: definirUnidadeNaColeta,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: VINCULOS_QUERY_KEY })
  });
}
