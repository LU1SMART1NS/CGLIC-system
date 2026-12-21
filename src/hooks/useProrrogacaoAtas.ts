import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  desfazerRespostaProrrogacaoRpc,
  fetchProrrogacaoDasAtas,
  mapaDaProrrogacao,
  responderProrrogacaoRpc,
  type ProrrogacaoDaAta,
  type ResponderProrrogacaoInput
} from '../services/prorrogacaoAtaService';

export const PRORROGACAO_ATAS_QUERY_KEY = ['prorrogacao-atas'] as const;
const VAZIO: ProrrogacaoDaAta[] = [];

/** Pergunta "Vai prorrogar?" de todas as atas gerenciadas vigentes (migration 357), com as ações. */
export function useProrrogacaoAtas() {
  const queryClient = useQueryClient();
  const consulta = useQuery<ProrrogacaoDaAta[], Error>({
    queryKey: PRORROGACAO_ATAS_QUERY_KEY,
    queryFn: fetchProrrogacaoDasAtas,
    staleTime: 5 * 60 * 1000
  });
  const lista = consulta.data ?? VAZIO;
  // Ata 360: a ata aberta pela 200330 acha a linha da 200331 (mesma ata nas duas UASGs da CGLIC).
  const porChave = useMemo(() => mapaDaProrrogacao(lista, true), [lista]);

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: PRORROGACAO_ATAS_QUERY_KEY });
    // "Sim" põe (e desfazer tira) o módulo Prorrogação e reajuste no plano da ata.
    void queryClient.invalidateQueries({ queryKey: ['ata-task-plan'] });
    void queryClient.invalidateQueries({ queryKey: ['management-dashboard'] });
  };

  const responder = useMutation<unknown, Error, ResponderProrrogacaoInput>({
    mutationFn: responderProrrogacaoRpc,
    retry: 0,
    onSuccess: invalidar
  });
  const desfazer = useMutation<unknown, Error, { ataKey: string }>({
    mutationFn: ({ ataKey }) => desfazerRespostaProrrogacaoRpc(ataKey),
    retry: 0,
    onSuccess: invalidar
  });

  return { lista, porChave, consulta, responder, desfazer };
}
