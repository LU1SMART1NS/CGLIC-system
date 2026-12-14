import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { PCA_KEY, podeVerPca, usePcaDevolucoes, usePcaDfdsDaUasg } from './usePca';
import { useAvisosResolvidos } from './useAvisosResolvidos';
import { listarItensDoPca, type ItemDoDfd } from '../services/pcaService';
import { qualidadePorArea } from '../utils/pcaQualidadeAreas';

// Uma lista só, estável enquanto nenhum PCA mudar: fora do hook, para o React Query guardar a referência do resultado.
function juntarItens(rs: Array<{ data?: ItemDoDfd[]; isLoading: boolean; error: Error | null }>) {
  return {
    itens: rs.every((r) => r.data) ? rs.flatMap((r) => r.data ?? []) : null,
    carregando: rs.some((r) => r.isLoading),
    erro: rs.find((r) => r.error)?.error ?? null
  };
}

/**
 * Qualidade por área em todos os PCAs carregados da UASG (entrega 6a): os itens de cada PCA (mesma leitura e mesma
 * chave de Itens e Contratações), as devoluções e os achados aceitos com motivo.
 */
export function usePcaQualidadeAreas(uasg: string, ativo = true) {
  const { role } = useAuth();
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const anos = useMemo(() => [...new Set((dfdsQ.data ?? []).map((d) => d.anoPca))].sort((a, b) => a - b), [dfdsQ.data]);
  const itensQs = useQueries({
    queries: anos.map((ano) => ({
      queryKey: [...PCA_KEY, 'itens-do-pca', uasg, ano],
      queryFn: () => listarItensDoPca(uasg, ano),
      enabled: ativo && podeVerPca(role),
      staleTime: 60 * 1000
    })),
    combine: juntarItens
  });
  const devQ = usePcaDevolucoes(uasg);
  const avisos = useAvisosResolvidos();

  const resultado = useMemo(
    () => (itensQs.itens
      ? qualidadePorArea(itensQs.itens, devQ.data ?? [], [...avisos.porChave.keys()].filter((c) => c.startsWith('PCA::')))
      : { areas: [], anos: [] }),
    [itensQs.itens, devQ.data, avisos.porChave]
  );

  return {
    ...resultado,
    carregando: dfdsQ.isLoading || itensQs.carregando,
    erro: dfdsQ.error ?? itensQs.erro,
    /** Devoluções ou aceitos não lidos: as colunas deles ficam vazias, com aviso. */
    falhaComplementos: devQ.isError || avisos.consulta.isError
  };
}
