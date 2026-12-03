/** Variação do preço novo sobre o atual, em % (ex.: "+71,8%"); vazio sem preço atual. */
export const variacaoDoPreco = (novo: number, atual: number): string | null => {
  if (!(atual > 0)) return null;
  const v = ((novo - atual) / atual) * 100;
  return `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
};

/** Variação da quantidade nova sobre a atual, em unidades (ex.: "+1.883"); vazio sem quantidade atual. */
export const variacaoDaQuantidade = (nova: number, atual: number | null): string | null => {
  if (atual == null) return null;
  const d = nova - atual;
  return `${d > 0 ? '+' : ''}${d.toLocaleString('pt-BR')}`;
};

/** Só dígitos: a quantidade registrada é um número inteiro. */
export const soDigitos = (texto: string): string => texto.replace(/\D/g, '');
