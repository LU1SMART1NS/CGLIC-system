import { useMemo } from 'react';
import { useAvisosResolvidos } from './useAvisosResolvidos';
import { usePcaAtasDosItens, usePcaDevolucoes, usePcaDfdsDaUasg, usePcaItensDoPca } from './usePca';
import type { DfdDoPca, ItemDoDfd } from '../services/pcaService';
import { detectarAchadosPca, situacaoDoDfd, type AchadoPca, type DevolucaoPca, type SituacaoDoDfd } from '../utils/pcaDetector';
import { hojeEmBrasilia } from '../utils/fiscalizacao';

export interface DfdNaTriagem extends SituacaoDoDfd {
  dfd: DfdDoPca;
  itens: ItemDoDfd[];
  /** Todos os achados do DFD, inclusive os aceitos com motivo. */
  achados: AchadoPca[];
  devolucoes: DevolucaoPca[];
}

/**
 * Triagem dos DFDs de um PCA (entrega 2, migration 336): junta os itens do PCA, as atas vigentes dos itens (Q8),
 * as devoluções registradas e os achados aceitos com motivo (avisos_resolvidos, tipo PCA), e calcula os achados e a
 * situação de cada DFD. O PCA é o mais recente carregado da UASG, salvo `anoPedido`.
 */
export function usePcaTriagem(uasg: string, anoPedido: number | null) {
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const anos = useMemo(() => [...new Set((dfdsQ.data ?? []).map((d) => d.anoPca))].sort((a, b) => b - a), [dfdsQ.data]);
  const ano = anoPedido && anos.includes(anoPedido) ? anoPedido : anos[0] ?? null;

  const itensQ = usePcaItensDoPca(uasg, ano);
  const atasQ = usePcaAtasDosItens(uasg, ano);
  const devQ = usePcaDevolucoes(uasg);
  const avisos = useAvisosResolvidos();
  const hoje = hojeEmBrasilia();

  const aceitos = useMemo(
    () => new Set([...avisos.porChave.keys()].filter((k) => k.startsWith('PCA::'))),
    [avisos.porChave]
  );

  const triagem = useMemo<DfdNaTriagem[]>(() => {
    if (!ano) return [];
    const itens = itensQ.data ?? [];
    const achados = detectarAchadosPca(itens, atasQ.data ?? []);
    const achadosPorDfd = new Map<string, AchadoPca[]>();
    for (const a of achados) achadosPorDfd.set(a.numeroDfd, [...(achadosPorDfd.get(a.numeroDfd) ?? []), a]);
    const itensPorDfd = new Map<string, ItemDoDfd[]>();
    for (const i of itens) itensPorDfd.set(i.numeroDfd, [...(itensPorDfd.get(i.numeroDfd) ?? []), i]);
    const devPorDfd = new Map<string, DevolucaoPca[]>();
    for (const d of devQ.data ?? []) devPorDfd.set(d.numeroDfd, [...(devPorDfd.get(d.numeroDfd) ?? []), d]);

    return (dfdsQ.data ?? [])
      .filter((d) => d.anoPca === ano)
      .map((dfd) => {
        const doDfd = achadosPorDfd.get(dfd.numeroDfd) ?? [];
        const devolucoes = devPorDfd.get(dfd.numeroDfd) ?? [];
        return {
          dfd,
          itens: itensPorDfd.get(dfd.numeroDfd) ?? [],
          achados: doDfd,
          devolucoes,
          ...situacaoDoDfd(doDfd, devolucoes, aceitos, hoje)
        };
      });
  }, [ano, itensQ.data, atasQ.data, devQ.data, dfdsQ.data, aceitos, hoje]);

  const carregando = dfdsQ.isLoading || itensQ.isLoading || devQ.isLoading || avisos.consulta.isLoading;
  const erro = dfdsQ.error ?? itensQ.error ?? devQ.error ?? avisos.consulta.error ?? null;

  return {
    ano,
    anos,
    triagem,
    aceitos,
    porChave: avisos.porChave,
    carregando,
    erro,
    /** A leitura das atas (Q8) falhou: a triagem segue sem a regra, com aviso na tela. */
    falhaAtas: atasQ.isError,
    atualizando: dfdsQ.isFetching || itensQ.isFetching || atasQ.isFetching || devQ.isFetching,
    atualizadoEm: itensQ.dataUpdatedAt || null,
    recarregar: () => Promise.all([dfdsQ.refetch(), itensQ.refetch(), atasQ.refetch(), devQ.refetch(), avisos.consulta.refetch()])
  };
}
