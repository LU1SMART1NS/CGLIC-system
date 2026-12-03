import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  classificarDocumentoAta,
  fetchDocumentosDaAta,
  fetchDocumentosPendentes,
  informarPrecoAditivo,
  marcarEfeitoTratado,
  type DocumentoDaAta,
  type DocumentoPendente
} from '../services/ataDocumentosService';

export const DOCUMENTOS_DA_ATA_KEY = (numeroAta: string, uasg: string) => ['ata-documentos', numeroAta, uasg] as const;
export const DOCUMENTOS_PENDENTES_KEY = ['ata-documentos-pendentes'] as const;
export const ROTULO_DOCUMENTOS_ATA = 'aditivos das atas';

/** Documentos da ata no PNCP e o que cada um altera (migration 327). */
export function useDocumentosDaAta(numeroAta: string | undefined, uasg: string | undefined, opts: { enabled?: boolean } = {}) {
  const query = useQuery<DocumentoDaAta[], Error>({
    queryKey: DOCUMENTOS_DA_ATA_KEY(numeroAta ?? '', uasg ?? ''),
    queryFn: () => fetchDocumentosDaAta(numeroAta as string, uasg as string),
    enabled: Boolean(numeroAta && uasg) && opts.enabled !== false,
    staleTime: 2 * 60 * 1000
  });
  return { ...query, data: query.data ?? [], consulta: query };
}

export function useDocumentosPendentes(opts: { enabled?: boolean } = {}) {
  const query = useQuery<DocumentoPendente[], Error>({
    queryKey: DOCUMENTOS_PENDENTES_KEY,
    queryFn: fetchDocumentosPendentes,
    enabled: opts.enabled !== false,
    staleTime: 5 * 60 * 1000
  });
  return { ...query, data: query.data ?? [], consulta: query };
}

/** Gestor da ata ou coordenador: classificar o documento, informar o preço do aditivo e marcar efeitos como tratados. */
export function useAcoesDoAditivo(numeroAta: string, uasg: string) {
  const queryClient = useQueryClient();
  const aoTerminar = () => {
    queryClient.invalidateQueries({ queryKey: DOCUMENTOS_DA_ATA_KEY(numeroAta, uasg) });
    queryClient.invalidateQueries({ queryKey: DOCUMENTOS_PENDENTES_KEY });
    queryClient.invalidateQueries({ queryKey: ['management-dashboard'] });
  };
  const classificar = useMutation({ mutationFn: classificarDocumentoAta, retry: 0, onSettled: aoTerminar });
  const marcarTratado = useMutation({ mutationFn: marcarEfeitoTratado, retry: 0, onSettled: aoTerminar });
  const informarPreco = useMutation({
    mutationFn: informarPrecoAditivo,
    retry: 0,
    onSettled: () => {
      aoTerminar();
      // O preço da ata mudou: a Carteira, os saldos e as Emendas releem os preços.
      queryClient.invalidateQueries({ queryKey: ['emendas'] });
      queryClient.invalidateQueries({ queryKey: ['ata-detail-source'] });
    }
  });
  return { classificar, marcarTratado, informarPreco };
}
