/**
 * Liquidação e busca no Portal das faturas, nas telas (aba Pagamentos do contrato, Financeiro, ciclo de pagamento).
 *
 * Desde 15/12/2026 as faturas vêm da busca pública do Contratos.gov.br, que não informa NP nem data de liquidação.
 * O banco diz se a fatura está liquidada pela data, pela situação (Siafi Apropriado, Pago, Pronto para Pagamento) ou
 * pela OB que a pagou: coluna `liquidada` de v_contrato_faturas (migration 353). A data só aparece quando a fonte a
 * informa.
 */

/** Dias depois da emissão em que o pagamento da fatura sem NP é procurado no Portal (migration 350). */
export const JANELA_DO_PORTAL_DIAS = 365;

interface FaturaComLiquidacao {
  dataLiquidacao: string | null;
  /** v_contrato_faturas.liquidada; sem ela (dado antigo), vale a data. */
  liquidada?: boolean;
}

/** A fatura está liquidada (com ou sem a data informada pela fonte). */
export function estaLiquidada(f: FaturaComLiquidacao): boolean {
  return f.liquidada ?? Boolean(f.dataLiquidacao);
}

/** Liquidada, mas a fonte não informa a data. */
export function liquidadaSemData(f: FaturaComLiquidacao): boolean {
  return estaLiquidada(f) && !f.dataLiquidacao;
}

/**
 * Fatura sem NP cujo pagamento ainda é procurado no Portal da Transparência: não cancelada, não paga e emitida há
 * até um ano.
 */
export function procuradaNoPortal(
  f: { cancelada: boolean; paga: boolean; np: string | null; emissao: string | null },
  hoje: string = new Date().toISOString().slice(0, 10)
): boolean {
  if (f.cancelada || f.paga || f.np || !f.emissao) return false;
  const limite = new Date(Date.parse(`${hoje}T00:00:00Z`) - JANELA_DO_PORTAL_DIAS * 86_400_000).toISOString().slice(0, 10);
  return f.emissao.slice(0, 10) >= limite;
}
