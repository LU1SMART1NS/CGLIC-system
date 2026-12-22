import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPrecoDoItem, informarPrecoDoItem, PRECO_DO_ITEM_VAZIO } from '../services/precoDoTermoService';

export const ROTULO_PRECO_DO_ITEM = 'preço do item pelos termos da ata';

/** De onde vem o preço do item nas atas de outros órgãos (migration 359). */
export function usePrecoDoItem(numeroAta: string, uasg: string, numeroItem: string, opts: { enabled: boolean }) {
  const query = useQuery({
    queryKey: ['preco-do-item', uasg, numeroAta, numeroItem],
    queryFn: () => fetchPrecoDoItem(numeroAta, uasg, numeroItem),
    enabled: opts.enabled,
    staleTime: 5 * 60 * 1000
  });
  return { preco: query.data ?? PRECO_DO_ITEM_VAZIO, consulta: query };
}

export function useInformarPrecoDoItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: informarPrecoDoItem,
    retry: 0,
    // O preço da ata entra na Carteira, na Ata 360, no Início e nas Emendas.
    onSettled: () =>
      Promise.all(
        [['preco-do-item'], ['ata-detail-source'], ['ata-item-saldos'], ['management-dashboard'], ['emendas']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey })
        )
      )
  });
}
