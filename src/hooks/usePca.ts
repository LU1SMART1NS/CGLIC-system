import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import type { AppRole } from '../types/rbac';
import {
  buscarItensDoDfd,
  definirAreaPca,
  listarAreasPca,
  type AreaDoPca,
  importarCargaPca,
  listarCargasPca,
  listarDfdsDaUasg,
  type CargaRegistrada,
  type DfdDoPca,
  type ItemDoDfd
} from '../services/pcaService';

/** PCA (migration 333): o gestor de PCA e o coordenador importam; a consulta lê. */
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

export function usePcaAreas() {
  const { role } = useAuth();
  return useQuery<AreaDoPca[], Error>({
    queryKey: [...PCA_KEY, 'areas'],
    queryFn: listarAreasPca,
    enabled: podeVerPca(role),
    staleTime: 60 * 1000
  });
}

/** Ligar a área muda a sigla nos DFDs e itens: limpa todas as leituras do PCA e o "em uso" das unidades internas. */
export function useDefinirAreaPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: definirAreaPca,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PCA_KEY });
      void qc.invalidateQueries({ queryKey: ['internal-departments'] });
    }
  });
}
