import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aplicarMudanca, type MudancaNosItens, type TabelaDeFinalidades } from '../components/pca/demandas/finalidades';
import { buscarNoCatalogo, codigosDoPdm, type CodigosDoPdm, type ResultadoDoCatalogo } from '../services/catalogoComprasService';
import { lerFinalidades, mudarItens } from '../services/finalidadesService';

export const FINALIDADES_QUERY_KEY = ['demandas-finalidades'] as const;
const MUDANDO = ['demandas-finalidades-itens'] as const;

export function useFinalidades() {
  return useQuery<TabelaDeFinalidades, Error>({ queryKey: FINALIDADES_QUERY_KEY, queryFn: lerFinalidades, staleTime: 30 * 1000 });
}

export function useAcaoDaTabela<P, R>(acao: (p: P) => Promise<R>) {
  const cliente = useQueryClient();
  return useMutation<R, Error, P>({ mutationFn: acao, onSettled: () => cliente.invalidateQueries({ queryKey: FINALIDADES_QUERY_KEY }) });
}

/** Marcações nos itens: a tela muda na hora, as gravações vão uma de cada vez e a releitura espera a última. */
export function useMudarItens(aoFalhar: (e: Error) => void) {
  const cliente = useQueryClient();
  return useMutation<void, Error, MudancaNosItens>({
    mutationKey: MUDANDO,
    mutationFn: mudarItens,
    scope: { id: MUDANDO[0] },
    onMutate: (m) => {
      // Sem esperar: a leitura em curso é descartada na hora, e a caixa marcada não pisca.
      void cliente.cancelQueries({ queryKey: FINALIDADES_QUERY_KEY });
      cliente.setQueryData<TabelaDeFinalidades>(FINALIDADES_QUERY_KEY, (t) => t && aplicarMudanca(t, m));
    },
    onError: aoFalhar,
    onSettled: () => (cliente.isMutating({ mutationKey: MUDANDO }) <= 1 ? cliente.invalidateQueries({ queryKey: FINALIDADES_QUERY_KEY }) : undefined)
  });
}

/** Busca no catálogo do Compras.gov, meio segundo depois de a pessoa parar de escrever. */
export function useBuscaNoCatalogo(texto: string) {
  const [parado, setParado] = useState(texto);
  useEffect(() => {
    const id = setTimeout(() => setParado(texto), 500);
    return () => clearTimeout(id);
  }, [texto]);
  const q = parado.trim();
  const busca = useQuery<ResultadoDoCatalogo[], Error>({ queryKey: ['catalogo-compras', 'busca', q.toLowerCase()], queryFn: () => buscarNoCatalogo(q), enabled: q.length >= 3, staleTime: 60 * 60 * 1000, retry: 1 });
  const valendo = q.length >= 3 && q === texto.trim();
  return { resultados: valendo ? busca.data ?? [] : [], buscando: texto.trim().length >= 3 && (!valendo || busca.isFetching), erro: valendo ? busca.error : null, tentarDeNovo: busca.refetch };
}

export function useCodigosDoPdm(pdm: number | null) {
  return useQuery<CodigosDoPdm, Error>({ queryKey: ['catalogo-compras', 'pdm', pdm], queryFn: () => codigosDoPdm(pdm!), enabled: pdm !== null, staleTime: 60 * 60 * 1000, retry: 1 });
}
