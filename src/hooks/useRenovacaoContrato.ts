import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchEmpenhadoAcimaDoContrato, type EmpenhadoAcima } from '../services/empenhadoAcimaService';
import {
  desfazerRenovacao,
  fetchRenovacoesDoContrato,
  fetchRenovadoDoItem,
  registrarRenovacao,
  type RegistrarRenovacaoInput,
  type RenovacaoDoContrato,
  type RenovadoNoItem
} from '../services/renovacaoContratoService';

export const RENOVACOES_DO_CONTRATO_KEY = (contractKey: string) => ['renovacoes-do-contrato', contractKey] as const;
const RENOVADO_DO_ITEM_KEY = (contractKeys: string[], numeroItem: number) => ['renovado-do-item', numeroItem, ...contractKeys] as const;

/** Renovações ativas do contrato (Contrato 360 › Itens). */
export function useRenovacoesDoContrato(contractKey: string | undefined) {
  const query = useQuery<RenovacaoDoContrato[], Error>({
    queryKey: RENOVACOES_DO_CONTRATO_KEY(contractKey ?? ''),
    queryFn: () => fetchRenovacoesDoContrato(contractKey ?? ''),
    enabled: Boolean(contractKey),
    staleTime: 60 * 1000
  });
  return { ...query, data: query.data ?? [] };
}

const VAZIO = new Map<string, RenovadoNoItem>();

/** Item 360: o renovado no item em cada contrato vinculado. */
export function useRenovadoDoItem(contractKeys: string[], numeroItem: number) {
  const chaves = [...new Set(contractKeys.filter(Boolean))].sort();
  const query = useQuery<Map<string, RenovadoNoItem>, Error>({
    queryKey: RENOVADO_DO_ITEM_KEY(chaves, numeroItem),
    queryFn: () => fetchRenovadoDoItem(chaves, numeroItem),
    enabled: chaves.length > 0 && Number.isFinite(numeroItem),
    staleTime: 60 * 1000
  });
  return { ...query, data: query.data ?? VAZIO };
}

/** Registrar e desfazer: relê as renovações, o renovado nos itens e os avisos de empenhado acima. */
export function useAcoesRenovacao(contractKey: string) {
  const queryClient = useQueryClient();
  const aoTerminar = () => {
    queryClient.invalidateQueries({ queryKey: RENOVACOES_DO_CONTRATO_KEY(contractKey) });
    queryClient.invalidateQueries({ queryKey: ['renovado-do-item'] });
    queryClient.invalidateQueries({ queryKey: ['empenhado-acima'] });
    queryClient.invalidateQueries({ queryKey: ['management-dashboard'] });
  };
  const registrar = useMutation({
    mutationFn: (p: Omit<RegistrarRenovacaoInput, 'contractKey'>) => registrarRenovacao({ ...p, contractKey }),
    retry: 0,
    onSettled: aoTerminar
  });
  const desfazer = useMutation({
    mutationFn: (p: { id: string; motivo: string }) => desfazerRenovacao(p.id, p.motivo),
    retry: 0,
    onSettled: aoTerminar
  });
  return { registrar, desfazer };
}

/** Itens do contrato com o empenhado acima do total do contrato (aviso no Contrato 360 › Itens). */
export function useEmpenhadoAcimaDoContrato(contractKey: string | undefined) {
  const query = useQuery<EmpenhadoAcima[], Error>({
    queryKey: ['empenhado-acima', contractKey ?? ''],
    queryFn: () => fetchEmpenhadoAcimaDoContrato(contractKey ?? ''),
    enabled: Boolean(contractKey),
    staleTime: 60 * 1000
  });
  return { ...query, data: query.data ?? [] };
}
