import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lerBeneficiarios, lerBeneficiariosPedidos, lerColeta, lerHistorico, type BeneficiarioDaColeta, type BeneficiarioPedido, type Coleta, type EventoDaDemanda } from '../services/demandasColetaService';

export const COLETA_QUERY_KEY = ['demandas-coleta'] as const;

export function useColeta(ano: number) {
  return useQuery<Coleta, Error>({ queryKey: [...COLETA_QUERY_KEY, ano], queryFn: () => lerColeta(ano), staleTime: 30 * 1000 });
}

export function useHistoricoDaDemanda(id: string) {
  return useQuery<EventoDaDemanda[], Error>({ queryKey: [...COLETA_QUERY_KEY, 'historico', id], queryFn: () => lerHistorico(id) });
}

export function useBeneficiariosDaColeta() {
  return useQuery<BeneficiarioDaColeta[], Error>({ queryKey: ['demandas-beneficiarios'], queryFn: lerBeneficiarios, staleTime: 10 * 60 * 1000 });
}

/** Para a equipe de Emendas: os beneficiários que a coleta pediu e o cadastro não tem. */
export function useBeneficiariosPedidos(enabled: boolean) {
  return useQuery<BeneficiarioPedido[], Error>({ queryKey: [...COLETA_QUERY_KEY, 'beneficiarios-pedidos'], queryFn: lerBeneficiariosPedidos, enabled });
}

/** Qualquer gravação da coleta. Relê também quando falha: a recusa costuma ser porque outra pessoa mudou antes. */
export function useAcaoDaColeta<P, R>(acao: (p: P) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, P>({ mutationFn: acao, onSettled: () => queryClient.invalidateQueries({ queryKey: COLETA_QUERY_KEY }) });
}
