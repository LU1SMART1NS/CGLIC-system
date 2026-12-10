import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import type { AppRole } from '../types/rbac';
import {
  buscarItensDoDfd,
  importarCargaPca,
  listarCargasPca,
  listarDfdsDaUasg,
  type CargaRegistrada,
  type DfdDoPca,
  type ItemDoDfd
} from '../services/pcaService';

/** PCA (migration 331): o gestor de PCA e o coordenador importam; a consulta lê. */
export function podeVerPca(role: AppRole | null | undefined): boolean {
  return role === 'admin' || role === 'gestor_pca' || role === 'leitor';
}

export function podeImportarPca(role: AppRole | null | undefined): boolean {
  return role === 'admin' || role === 'gestor_pca';
}

export const PCA_KEY = ['pca'] as const;

export function usePcaDfdsDaUasg(uasg: string) {
  const { role } = useAuth();
  return useQuery<DfdDoPca[], Error>({
    queryKey: [...PCA_KEY, 'dfds', uasg],
    queryFn: () => listarDfdsDaUasg(uasg),
    enabled: podeVerPca(role) && Boolean(uasg),
    staleTime: 60 * 1000
  });
}

export function usePcaItensDoDfd(uasg: string, numeroDfd: string | null) {
  const { role } = useAuth();
  return useQuery<ItemDoDfd[], Error>({
    queryKey: [...PCA_KEY, 'itens', uasg, numeroDfd],
    queryFn: () => buscarItensDoDfd(uasg, numeroDfd as string),
    enabled: podeVerPca(role) && Boolean(uasg && numeroDfd),
    staleTime: 60 * 1000
  });
}

export function usePcaCargas() {
  const { role } = useAuth();
  return useQuery<CargaRegistrada[], Error>({
    queryKey: [...PCA_KEY, 'cargas'],
    queryFn: () => listarCargasPca(),
    enabled: podeVerPca(role),
    staleTime: 60 * 1000
  });
}

/** Prévia e gravação usam a mesma RPC; só a gravação limpa as leituras do PCA. */
export function useImportarCargaPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: importarCargaPca,
    onSuccess: (_r, input) => (input.aplicar ? qc.invalidateQueries({ queryKey: PCA_KEY }) : undefined)
  });
}
