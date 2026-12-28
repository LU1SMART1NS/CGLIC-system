import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import type { AppRole } from '../types/rbac';
import { excluirEpc, lerCronogramaDeReferencia, listarEpcs, retirarEtapa, salvarEpc, salvarEtapa, salvarModelo, type CronogramaDeReferencia } from '../services/licitacaoService';
import type { Epc } from '../utils/licitacao';

/** Licitação (migration 360): por enquanto só o coordenador vê e grava; o módulo abre para as EPCs na entrega 3. */
export const podeVerLicitacao = (role: AppRole | null | undefined) => role === 'admin';

export const LICITACAO_KEY = ['licitacao'] as const;

/** Atividades, modelos de cronograma e etapas: base das duas telas de Ajustes. */
export function useCronogramaDeReferencia() {
  const { role } = useAuth();
  return useQuery<CronogramaDeReferencia, Error>({ queryKey: [...LICITACAO_KEY, 'cronograma'], queryFn: lerCronogramaDeReferencia, enabled: podeVerLicitacao(role), staleTime: 60 * 1000 });
}

export function useEpcs() {
  const { role } = useAuth();
  return useQuery<Epc[], Error>({ queryKey: [...LICITACAO_KEY, 'epcs'], queryFn: listarEpcs, enabled: podeVerLicitacao(role), staleTime: 60 * 1000 });
}

/** Grava e espera a releitura, para a janela só fechar com a lista já atualizada. */
function useGravar<I, O>(gravar: (i: I) => Promise<O>, chave: 'cronograma' | 'epcs') {
  const qc = useQueryClient();
  return useMutation<O, Error, I>({ mutationFn: gravar, onSuccess: () => qc.invalidateQueries({ queryKey: [...LICITACAO_KEY, chave] }) });
}

export const useSalvarModelo = () => useGravar(salvarModelo, 'cronograma');
export const useSalvarEtapa = () => useGravar(salvarEtapa, 'cronograma');
export const useRetirarEtapa = () => useGravar(retirarEtapa, 'cronograma');
export const useSalvarEpc = () => useGravar(salvarEpc, 'epcs');
export const useExcluirEpc = () => useGravar(excluirEpc, 'epcs');
