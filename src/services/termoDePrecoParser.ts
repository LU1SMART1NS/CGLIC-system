/**
 * Preço novo nos termos das atas de outros órgãos (SENASP participante ou adesão), migration 359. Só funções puras
 * sobre o texto do PDF; o download fica com termosDePrecoSyncService.
 *
 * Nas atas da CGLIC o preço novo vem do ciclo de reajuste (reajusteFontesParser). Nas de outros órgãos não há ciclo a
 * calcular: vale o preço que a gerenciadora publicou. Formas vistas nas atas da UASG 200342 (22/12/2026):
 *   Reequilíbrio: "tem por objeto a recomposição do equilíbrio econômico-financeiro ... O preço registrado unitário
 *     passa a ser de R$ 7.312,82 (sete mil ...) para o item 1 e R$ 7.506,16 (...) para o item 4. ... produzirá
 *     efeitos a partir da data de sua assinatura."
 *   Reajuste: "Reajustar os valores constantes na Ata ... a partir de 24/07/2026, considerando a alíquota de 3,91% do
 *     ICTI acumulado no período de agosto/2025 a julho/2026", com a tabela "R$ 1.210,00 R$ 1.257,31".
 */
import { lerReajustesDoDocumento, lerSeiDoDocumento, lerValoresEmReais, normalizarTexto } from './reajusteFontesParser';

export type TipoTermoDePreco = 'REEQUILIBRIO' | 'REAJUSTE';

export interface TermoDePreco {
  tipo: TipoTermoDePreco;
  /** Percentual do reajuste por índice; nulo no reequilíbrio (cada item tem o seu). */
  percentual: number | null;
  indice: string | null;
  /** Início dos efeitos escrito no termo; sem ele, a data da assinatura eletrônica. */
  efeitoInicio: string | null;
  /** SEI do próprio termo (rodapé). */
  sei: string | null;
  /** "passa a ser de R$ X para o item N": número do item → preço novo. */
  precosPorItem: Map<number, number>;
  /** Todos os valores em reais do termo, para conferir o preço antigo e o novo. */
  valores: number[];
}

export interface PrecoDoTermo {
  numeroItem: string;
  precoAntes: number;
  preco: number;
}

const MOEDA = String.raw`R\s*\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)`;

const emReais = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

function dataBr(d: string, m: string, a: string): string | null {
  const x = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
  if (x.getUTCMonth() !== Number(m) - 1 || x.getUTCDate() !== Number(d)) return null;
  return x.toISOString().slice(0, 10);
}

/** A assinatura que completa o termo: a mais recente das assinaturas eletrônicas. */
function ultimaAssinatura(texto: string): string | null {
  const datas = [...texto.matchAll(/assinado eletronicamente por .{3,200}? em (\d{2})\/(\d{2})\/(\d{4})/gi)]
    .map((m) => dataBr(m[1], m[2], m[3]))
    .filter((d): d is string => d !== null)
    .sort();
  return datas.at(-1) ?? null;
}

/** Junta os pedaços que a extração do PDF separa dentro do número: "7.312, 82" e "R$ 7. 312,82". */
const juntarNumeros = (texto: string) => texto.replace(/(\d[.,])\s+(?=\d)/g, '$1').replace(/(\d)\s+(?=[.,]\d)/g, '$1');

/** Preços da frase "passa a ser de R$ X (por extenso) para o item N e R$ Y (...) para o item M". */
function precosDaFrase(texto: string): Map<number, number> {
  const precos = new Map<number, number>();
  const ambiguos = new Set<number>();
  for (const frase of texto.matchAll(/passa(?:m|r[áa]|r[ãa]o)?\s+a\s+ser(?:em)?\b.{0,600}/gi)) {
    const par = new RegExp(String.raw`${MOEDA}\s*(?:\([^)]{0,200}\)\s*)?para\s+o\s+item\s+(?:n[º°o.]*\s*)?0*(\d{1,4})(?!\d)`, 'gi');
    for (const m of frase[0].matchAll(par)) {
      const item = Number(m[2]);
      const valor = emReais(m[1]);
      if (precos.has(item) && precos.get(item) !== valor) ambiguos.add(item);
      precos.set(item, valor);
    }
  }
  for (const i of ambiguos) precos.delete(i);
  return precos;
}

/** Lê um documento da ata; nulo quando ele não muda preço (ex.: só prorroga a vigência). */
export function lerTermoDePreco(textoBruto: string): TermoDePreco | null {
  const texto = juntarNumeros(normalizarTexto(textoBruto));
  const comum = { sei: lerSeiDoDocumento(textoBruto), valores: lerValoresEmReais(textoBruto) };

  // O objeto do termo, não a cláusula que só cita o direito ao reequilíbrio.
  const reequilibra =
    /(?:por objeto|finalidade)[^.]{0,120}?(?:recomposi[çc][ãa]o|reequil[íi]brio|revis[ãa]o)[^.]{0,80}?(?:equil[íi]brio|econ[ôo]mic|pre[çc]os)/i.test(texto);
  if (reequilibra) {
    const dia = /efeitos\s+(?:financeiros\s+)?a\s+partir\s+d[eo]\s*(?:dia\s*)?(\d{2})\/(\d{2})\/(\d{4})/i.exec(texto);
    return {
      ...comum,
      tipo: 'REEQUILIBRIO',
      percentual: null,
      indice: null,
      efeitoInicio: (dia && dataBr(dia[1], dia[2], dia[3])) ?? ultimaAssinatura(texto),
      precosPorItem: precosDaFrase(texto)
    };
  }

  const aliquota =
    /reajustar\s+os\s+valores.{0,200}?a\s+partir\s+de\s+(\d{2})\/(\d{2})\/(\d{4}).{0,80}?al[íi]quota\s+de\s+(\d{1,2}(?:,\d{1,6})?)\s*%\s*d[oe]\s+(IPCA|ICTI|INPC|IST|IGP-?M|INCC)/i.exec(texto);
  if (aliquota) {
    return {
      ...comum,
      tipo: 'REAJUSTE',
      percentual: Number(aliquota[4].replace(',', '.')),
      indice: aliquota[5].toUpperCase().replace('-', ''),
      efeitoInicio: dataBr(aliquota[1], aliquota[2], aliquota[3]),
      precosPorItem: precosDaFrase(texto)
    };
  }

  // As mesmas formas dos termos da CGLIC. Sem a data no texto, valem os efeitos da assinatura.
  const r = lerReajustesDoDocumento(textoBruto).reajustes.find((x) => x.percentual !== null);
  if (r) {
    return {
      ...comum,
      tipo: 'REAJUSTE',
      percentual: r.percentual,
      indice: r.indice,
      efeitoInicio: r.efeitoInicio ?? (r.noNovoCiclo ? null : ultimaAssinatura(texto)),
      precosPorItem: precosDaFrase(texto)
    };
  }
  return null;
}

const mesmoValor = (a: number, b: number) => Math.abs(a - b) <= 0.005;

/**
 * Preço novo de cada item da ata, só com leitura segura (nada é calculado):
 *   - o preço de hoje do item tem de estar escrito no termo (coluna do valor antigo). Se a fonte já trouxe o novo ou
 *     o termo fala de outro item, ele fica de fora;
 *   - o novo vem da frase "para o item N" ou, no reajuste por índice, de UM só valor do termo a até 0,5% da conta.
 */
export function precosDoTermo(termo: TermoDePreco, itens: Array<{ numeroItem: string; precoAtual: number }>): PrecoDoTermo[] {
  const precos: PrecoDoTermo[] = [];
  for (const it of itens) {
    const antes = it.precoAtual;
    if (!(antes > 0) || !termo.valores.some((v) => mesmoValor(v, antes))) continue;
    let novo = termo.precosPorItem.get(Number(it.numeroItem)) ?? null;
    if (novo === null && termo.percentual !== null) {
      const conta = antes * (1 + termo.percentual / 100);
      const perto = termo.valores.filter((v) => Math.abs(v - conta) <= conta * 0.005 && !mesmoValor(v, antes));
      if (perto.length === 1) novo = perto[0];
    }
    if (novo === null || mesmoValor(novo, antes)) continue;
    precos.push({ numeroItem: it.numeroItem, precoAntes: antes, preco: novo });
  }
  return precos;
}
