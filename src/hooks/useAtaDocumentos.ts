import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  classificarDocumentoAta,
  encerrarAjusteAditivo,
  fetchAjustesComAviso,
  fetchAjustesDaAta,
  fetchDocumentosDaAta,
  fetchDocumentosPendentes,
  informarDescricaoAditivo,
  informarPrecoAditivo,
  informarQuantidadeAditivo,
  marcarEfeitoTratado,
  type AjusteDoAditivo,
  type DocumentoDaAta,
  type DocumentoPendente
} from '../services/ataDocumentosService';

export const DOCUMENTOS_DA_ATA_KEY = (numeroAta: string, uasg: string) => ['ata-documentos', numeroAta, uasg] as const;
export const DOCUMENTOS_PENDENTES_KEY = ['ata-documentos-pendentes'] as const;
export const AJUSTES_DA_ATA_KEY = (numeroAta: string, uasg: string) => ['ata-ajustes-aditivo', numeroAta, uasg] as const;
export const AJUSTES_COM_AVISO_KEY = ['ata-ajustes-aditivo-aviso'] as const;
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

/** Preço, quantidade e descrição informados por aditivo e a situação de cada um (migration 328). */
export function useAjustesDaAta(numeroAta: string | undefined, uasg: string | undefined, opts: { enabled?: boolean } = {}) {
  const query = useQuery<AjusteDoAditivo[], Error>({
    queryKey: AJUSTES_DA_ATA_KEY(numeroAta ?? '', uasg ?? ''),
    queryFn: () => fetchAjustesDaAta(numeroAta as string, uasg as string),
    enabled: Boolean(numeroAta && uasg) && opts.enabled !== false,
    staleTime: 2 * 60 * 1000
  });
  return { ...query, data: query.data ?? [], consulta: query };
}

export function useAjustesComAviso(opts: { enabled?: boolean } = {}) {
  const query = useQuery<AjusteDoAditivo[], Error>({
    queryKey: AJUSTES_COM_AVISO_KEY,
    queryFn: fetchAjustesComAviso,
    enabled: opts.enabled !== false,
    staleTime: 5 * 60 * 1000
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

/** Gestor da ata ou coordenador: classificar o documento, informar preço, quantidade e descrição do aditivo, marcar efeitos como tratados e encerrar um ajuste. */
export function useAcoesDoAditivo(numeroAta: string, uasg: string) {
  const queryClient = useQueryClient();
  const aoTerminar = () => {
    queryClient.invalidateQueries({ queryKey: DOCUMENTOS_DA_ATA_KEY(numeroAta, uasg) });
    queryClient.invalidateQueries({ queryKey: DOCUMENTOS_PENDENTES_KEY });
    queryClient.invalidateQueries({ queryKey: AJUSTES_DA_ATA_KEY(numeroAta, uasg) });
    queryClient.invalidateQueries({ queryKey: AJUSTES_COM_AVISO_KEY });
    queryClient.invalidateQueries({ queryKey: ['management-dashboard'] });
  };
  // O valor da ata mudou (preço, quantidade ou descrição): a Carteira, os saldos, os nomes dos itens e as Emendas releem.
  const aoMudarValores = () => {
    aoTerminar();
    queryClient.invalidateQueries({ queryKey: ['emendas'] });
    queryClient.invalidateQueries({ queryKey: ['ata-detail-source'] });
    queryClient.invalidateQueries({ queryKey: ['itens-nomes-curtos'] });
  };
  const classificar = useMutation({ mutationFn: classificarDocumentoAta, retry: 0, onSettled: aoTerminar });
  const marcarTratado = useMutation({ mutationFn: marcarEfeitoTratado, retry: 0, onSettled: aoTerminar });
  const informarPreco = useMutation({ mutationFn: informarPrecoAditivo, retry: 0, onSettled: aoMudarValores });
  const informarQuantidade = useMutation({ mutationFn: informarQuantidadeAditivo, retry: 0, onSettled: aoMudarValores });
  const informarDescricao = useMutation({ mutationFn: informarDescricaoAditivo, retry: 0, onSettled: aoMudarValores });
  const encerrarAjuste = useMutation({ mutationFn: encerrarAjusteAditivo, retry: 0, onSettled: aoMudarValores });
  return { classificar, marcarTratado, informarPreco, informarQuantidade, informarDescricao, encerrarAjuste };
}
