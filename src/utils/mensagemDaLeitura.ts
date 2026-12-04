import { ehErroDeTempoEsgotado } from '../services/filaDoBanco';

/** Texto da tela quando o banco cancela a leitura por tempo esgotado (57014). */
export const TEXTO_TEMPO_ESGOTADO = 'A leitura demorou demais e não carregou. Tente de novo em instantes.';

/**
 * Mensagem de uma leitura que falhou, em português simples. O tempo esgotado do banco ("canceling statement due to
 * statement timeout") vira a frase acima e a mensagem técnica fica só no console; as outras passam como vieram.
 */
export function mensagemDaLeitura(erro: unknown, padrao?: string): string | undefined {
  if (erro == null) return padrao;
  if (ehErroDeTempoEsgotado(erro)) {
    console.warn('[leitura] tempo esgotado no banco:', erro);
    return TEXTO_TEMPO_ESGOTADO;
  }
  const texto = erro instanceof Error ? erro.message : typeof erro === 'object' ? String((erro as { message?: unknown }).message ?? '') : String(erro);
  return texto || padrao;
}
