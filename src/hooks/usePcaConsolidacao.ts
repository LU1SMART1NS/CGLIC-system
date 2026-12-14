import { useMemo } from 'react';
import { usePcaAtasDosItens, usePcaContratacoes, usePcaDfdsDaUasg, usePcaItensDoPca, usePcaPlanejamento } from './usePca';
import { limiteArt75II } from '../config/limitesLei14133';
import { agruparItens, consolidar, porMes } from '../utils/pcaConsolidacao';

/**
 * Consolidação de um PCA (entrega 3, migration 340): contratações do PGC com o resumo dos itens, o planejamento
 * gravado (complexidade e prazo de ETP+TR), as sugestões e os avisos; a contagem por mês; e os itens agrupados com as
 * atas vigentes (só quando `comItens`). O PCA é o mais recente carregado da UASG, salvo `anoPedido`.
 */
export function usePcaConsolidacao(uasg: string, anoPedido: number | null, opcoes: { comItens?: boolean } = {}) {
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const anos = useMemo(() => [...new Set((dfdsQ.data ?? []).map((d) => d.anoPca))].sort((a, b) => b - a), [dfdsQ.data]);
  const ano = anoPedido && anos.includes(anoPedido) ? anoPedido : anos[0] ?? null;

  const itensQ = usePcaItensDoPca(uasg, ano);
  const contrQ = usePcaContratacoes(uasg, ano);
  const planQ = usePcaPlanejamento(uasg);
  const atasQ = usePcaAtasDosItens(uasg, opcoes.comItens ? ano : null);

  // Limite do art. 75, II no ano do PCA: até ele, a sugestão é baixa complexidade.
  const limite = ano ? limiteArt75II(`${ano}-01-01`) : null;

  const linhas = useMemo(
    () => (ano && limite ? consolidar(contrQ.data ?? [], itensQ.data ?? [], planQ.data ?? [], limite.valor) : []),
    [ano, limite?.valor, contrQ.data, itensQ.data, planQ.data] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const meses = useMemo(() => (ano ? porMes(ano, linhas, itensQ.data ?? []) : []), [ano, linhas, itensQ.data]);
  const grupos = useMemo(
    () => (opcoes.comItens ? agruparItens(itensQ.data ?? [], atasQ.data ?? []) : []),
    [opcoes.comItens, itensQ.data, atasQ.data]
  );

  return {
    ano,
    anos,
    linhas,
    meses,
    grupos,
    limite,
    carregando: dfdsQ.isLoading || itensQ.isLoading || contrQ.isLoading || planQ.isLoading,
    erro: dfdsQ.error ?? itensQ.error ?? contrQ.error ?? planQ.error ?? null,
    /** A leitura das atas falhou: os itens aparecem sem a coluna de atas, com aviso. */
    falhaAtas: Boolean(opcoes.comItens) && atasQ.isError,
    atualizando: dfdsQ.isFetching || itensQ.isFetching || contrQ.isFetching || planQ.isFetching || atasQ.isFetching,
    atualizadoEm: contrQ.dataUpdatedAt || null,
    recarregar: () => Promise.all([dfdsQ.refetch(), itensQ.refetch(), contrQ.refetch(), planQ.refetch(), ...(opcoes.comItens ? [atasQ.refetch()] : [])])
  };
}
