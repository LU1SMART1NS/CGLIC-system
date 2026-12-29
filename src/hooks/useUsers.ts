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
import { definirUnidadeNaColeta } from '../services/demandasVinculosService';
import { VINCULOS_QUERY_KEY } from './useDemandasVinculos';
import type { SystemUser, UserRole } from '../types/user';

export const USERS_QUERY_KEY = ['system-users'] as const;

/** O convite saiu, mas a unidade não foi gravada: não se convida de novo, completa-se em Editar. */
export class UnidadeNaoGravadaError extends Error {}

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
    mutationFn: async (params: { email: string; nome: string; perfil: UserRole; scope?: AllocationScopeInput; unidadeColetaId?: string }) => {
      const { unidadeColetaId, ...convite } = params;
      const criado = await inviteSystemUser(convite);
      if (unidadeColetaId) {
        await definirUnidadeNaColeta({ userId: criado.id, unidadeId: unidadeColetaId }).catch((e: Error) => {
          throw new UnidadeNaoGravadaError(`O convite foi enviado, mas a unidade não foi gravada: ${e.message} Abra Editar e escolha a unidade.`);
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
      unidadeColetaId?: string;
    }) => {
      const salvo = await saveSystemUserAsync(input.user, input.scope);
      if (input.unidadeColetaId) await definirUnidadeNaColeta({ userId: input.user.id, unidadeId: input.unidadeColetaId });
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

