import { useMemo } from 'react';
import { useAvisosResolvidos } from './useAvisosResolvidos';
import { usePcaAtasDosItens, usePcaContratosDosItens, usePcaDevolucoes, usePcaDfdsDaUasg, usePcaItensDoPca, usePcaPrecosDeReferencia } from './usePca';
import type { DfdDoPca, ItemDoDfd } from '../services/pcaService';
import { chavePrecoDoItem, detectarAchadosPca, situacaoDoDfd, type AchadoPca, type DevolucaoPca, type PrecoDeReferencia, type SituacaoDoDfd } from '../utils/pcaDetector';
import { hojeEmBrasilia } from '../utils/fiscalizacao';
import { instrumentosPorDfd, instrumentosPorItem, type InstrumentoPca } from '../utils/pcaInstrumentos';

export interface DfdNaTriagem extends SituacaoDoDfd {
  dfd: DfdDoPca;
  itens: ItemDoDfd[];
  /** Todos os achados do DFD, inclusive os aceitos com motivo. */
  achados: AchadoPca[];
  devolucoes: DevolucaoPca[];
  /** Atas e contratos vigentes no ano do PCA ligados aos itens do DFD (entrega 2b). */
  instrumentos: InstrumentoPca[];
}

/**
 * Triagem dos DFDs de um PCA (entrega 2, migration 338; 2b, migration 339): junta os itens do PCA, as atas e os
 * contratos vigentes no ano do PCA (Q8 e Atas e contratos), as devoluções registradas e os achados aceitos com motivo
 * (avisos_resolvidos, tipo PCA), e calcula os achados e a situação de cada DFD. O PCA é o mais recente carregado da
 * UASG, salvo `anoPedido`.
 */
export function usePcaTriagem(uasg: string, anoPedido: number | null) {
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const anos = useMemo(() => [...new Set((dfdsQ.data ?? []).map((d) => d.anoPca))].sort((a, b) => b - a), [dfdsQ.data]);
  const ano = anoPedido && anos.includes(anoPedido) ? anoPedido : anos[0] ?? null;

  const itensQ = usePcaItensDoPca(uasg, ano);
  const atasQ = usePcaAtasDosItens(uasg, ano);
  const contratosQ = usePcaContratosDosItens(uasg, ano);
  const precosQ = usePcaPrecosDeReferencia(ano);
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
    const achados = detectarAchadosPca(itens, atasQ.data ?? [], precosQ.data ?? []);
    const achadosPorDfd = new Map<string, AchadoPca[]>();
    for (const a of achados) achadosPorDfd.set(a.numeroDfd, [...(achadosPorDfd.get(a.numeroDfd) ?? []), a]);
    const itensPorDfd = new Map<string, ItemDoDfd[]>();
    for (const i of itens) itensPorDfd.set(i.numeroDfd, [...(itensPorDfd.get(i.numeroDfd) ?? []), i]);
    const instrumentos = instrumentosPorDfd(atasQ.data ?? [], contratosQ.data ?? []);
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
          instrumentos: instrumentos.get(dfd.numeroDfd) ?? [],
          ...situacaoDoDfd(doDfd, devolucoes, aceitos, hoje)
        };
      });
  }, [ano, itensQ.data, atasQ.data, contratosQ.data, precosQ.data, devQ.data, dfdsQ.data, aceitos, hoje]);

  const porItem = useMemo(() => instrumentosPorItem(atasQ.data ?? [], contratosQ.data ?? []), [atasQ.data, contratosQ.data]);
  const precos = useMemo(
    () => new Map<string, PrecoDeReferencia>((precosQ.data ?? []).map((p) => [chavePrecoDoItem(p.classificacao, p.codigoItem), p])),
    [precosQ.data]
  );

  // Atas, contratos e preços entram nos achados (Q8, Q10): sem esperar por eles, o DFD apareceria "Apto" e o despacho
  // sairia sem essas regras enquanto carregam. A falha deles não segura a tela: vira aviso (falhaAtas, falhaPrecos).
  const carregando = dfdsQ.isLoading || itensQ.isLoading || devQ.isLoading || avisos.consulta.isLoading
    || atasQ.isLoading || contratosQ.isLoading || precosQ.isLoading;
  const erro = dfdsQ.error ?? itensQ.error ?? devQ.error ?? avisos.consulta.error ?? null;

  return {
    ano,
    anos,
    triagem,
    /** Atas e contratos por item (chaveDoItemPca). */
    instrumentosPorItem: porItem,
    /** Preço do mesmo item no PCA de outros órgãos (chavePrecoDoItem; entrega 6c). */
    precos,
    /** A leitura dos preços falhou: sem Q10 e sem referência. */
    falhaPrecos: precosQ.isError,
    aceitos,
    porChave: avisos.porChave,
    carregando,
    erro,
    /** A leitura das atas (Q8) falhou: a triagem segue sem a regra, com aviso na tela. */
    falhaAtas: atasQ.isError,
    /** A leitura dos contratos falhou: Atas e contratos segue sem eles, com aviso na tela. */
    falhaContratos: contratosQ.isError,
    atualizando: dfdsQ.isFetching || itensQ.isFetching || atasQ.isFetching || contratosQ.isFetching || precosQ.isFetching || devQ.isFetching,
    atualizadoEm: itensQ.dataUpdatedAt || null,
    recarregar: () => Promise.all([dfdsQ.refetch(), itensQ.refetch(), atasQ.refetch(), contratosQ.refetch(), precosQ.refetch(), devQ.refetch(), avisos.consulta.refetch()])
  };
}
