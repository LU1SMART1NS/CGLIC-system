import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchSystemUsersAsync,
  saveSystemUserAsync,
  deleteSystemUserAsync,
  deactivateSystemUser,
  reactivateSystemUser,
  inviteSystemUser,
  reinviteSystemUser,
  type AllocationScopeInput
} from '../services/userService';
import { definirCoordenacaoDoDemandante } from '../services/demandasVinculosService';
import { VINCULOS_QUERY_KEY } from './useDemandasVinculos';
import type { SystemUser, UserRole } from '../types/user';

export const USERS_QUERY_KEY = ['system-users'] as const;

/** O convite saiu, mas a Coordenação não foi gravada: não se convida de novo, completa-se em Editar. */
export class CoordenacaoNaoGravadaError extends Error {}

export function useUsers(ativo = true) {
  return useQuery<SystemUser[], Error>({
    queryKey: USERS_QUERY_KEY,
    enabled: ativo,
    queryFn: async () => fetchSystemUsersAsync(),
    staleTime: 5 * 60 * 1000
  });
}

export function useInviteUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { email: string; nome: string; perfil: UserRole; scope?: AllocationScopeInput; coordenacaoId?: string }) => {
      const { coordenacaoId, ...convite } = params;
      const criado = await inviteSystemUser(convite);
      if (coordenacaoId) {
        await definirCoordenacaoDoDemandante(criado.id, coordenacaoId).catch((e: Error) => {
          throw new CoordenacaoNaoGravadaError(`O convite foi enviado, mas a Coordenação não foi gravada: ${e.message} Abra Editar e escolha a Coordenação.`);
        });
      }
      return criado;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: VINCULOS_QUERY_KEY });
    }
  });
}

export function useReinviteUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { email: string; nome: string; perfil: UserRole }) => {
      return reinviteSystemUser(params);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    }
  });
}

export function useSaveUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      user: Partial<SystemUser> & { id: string; nome: string; email: string; perfil: UserRole };
      scope?: AllocationScopeInput;
      coordenacaoId?: string;
    }) => {
      const salvo = await saveSystemUserAsync(input.user, input.scope);
      if (input.coordenacaoId) await definirCoordenacaoDoDemandante(input.user.id, input.coordenacaoId);
      return salvo;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: VINCULOS_QUERY_KEY });
    }
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (user: SystemUser) => {
      return deleteSystemUserAsync(user);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    }
  });
}

export function useDeactivateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (user: SystemUser) => {
      return deactivateSystemUser(user);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    }
  });
}

export function useReactivateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (user: SystemUser) => {
      return reactivateSystemUser(user);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    }
  });
}

