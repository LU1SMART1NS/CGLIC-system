/** Regras da renovação na prorrogação do contrato (migration 349), sem acesso ao banco. */

export const JUSTIFICATIVA_RENOVACAO_MIN = 15;
export const JUSTIFICATIVA_RENOVACAO_MAX = 500;

/** "1º termo aditivo". */
export const nomeDoTermo = (n: number) => `${n}º termo aditivo`;

/** Próximo número de termo: um depois do maior já registrado. */
export const proximoTermo = (numeros: number[]) => (numeros.length ? Math.max(...numeros) : 0) + 1;

/** "2025-12-31" → "31/12/2025". */
export const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso);

/**
 * Renovado de cada unidade interna no item (D5): a renovação de cada contrato segue a divisão dele entre as unidades.
 * Uma unidade fica com tudo; várias, na proporção da divisão, arredondada pelo maior resto para fechar inteiro. O que
 * o contrato não dividiu (parte sem unidade) não vai a nenhuma unidade, como o contratado.
 */
export function renovadoPorUnidade(
  contratos: Array<{ renovado: number; quantidadeUsada: number; unidades: Array<{ unidade: string; quantidade: number }> }>
): Map<string, number> {
  const total = new Map<string, number>();
  for (const c of contratos) {
    const partes = c.unidades.filter((u) => u.quantidade > 0);
    if (c.renovado <= 0 || c.quantidadeUsada <= 0 || partes.length === 0) continue;
    const dividido = partes.reduce((s, u) => s + u.quantidade, 0);
    // Só a fração do contrato que está dividida entre as unidades.
    const alvo = (c.renovado * Math.min(dividido, c.quantidadeUsada)) / c.quantidadeUsada;
    const inteiro = Number.isInteger(c.renovado);
    const brutos = partes.map((u) => ({ unidade: u.unidade, valor: (alvo * u.quantidade) / dividido }));
    let quotas = brutos.map((b) => ({ ...b, final: inteiro ? Math.floor(b.valor + 1e-9) : b.valor }));
    if (inteiro) {
      let sobra = Math.round(alvo) - quotas.reduce((s, q) => s + q.final, 0);
      quotas = quotas
        .map((q, i) => ({ ...q, i, resto: q.valor - q.final }))
        .sort((a, b) => b.resto - a.resto)
        .map((q) => (sobra-- > 0 ? { ...q, final: q.final + 1 } : q));
    }
    for (const q of quotas) {
      const chave = q.unidade.trim().toLowerCase();
      total.set(chave, (total.get(chave) ?? 0) + q.final);
    }
  }
  return total;
}
