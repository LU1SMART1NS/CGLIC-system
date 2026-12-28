/**
 * Conferência do ofício (protótipo aprovado em 28/10/2026, migration 234): a CAEP confere se o ofício pede os itens do
 * pedido, ajusta o pedido ao ofício (quantidade, item tirado ou acrescentado) e confere a emenda no SIOP. Desde
 * 29/10/2026 (migration 246) o ofício tem de ser igual ao pedido pelo preço de hoje, centavo a centavo, chegar no prazo
 * da minuta e com o preço que a minuta levou; senão, nova minuta com o preço do dia. O pedido também tem de caber no que
 * sobra da emenda.
 */
import type { ItemCaep, ItemDoKit, LinhaPedido, LinhaParaSalvar, PedidoEmenda } from '../services/emendasService';
import type { PrecoDoItem } from '../services/emendasQuadroService';
import { itensDaLinha, jaEmpenhado, linhasAtivas, precoParaEmenda, valorDaLinha, valorDoPedidoNaEtapa } from './emendasPedidos';

/** O que se confere no SIOP. Na compra direta o beneficiário no SIOP é o próprio MJ e não há objeto. */
export const PONTOS_SIOP: ReadonlyArray<{
  chave: string;
  rotulo: string;
  dica?: string;
}> = [
  { chave: 'numero_emenda', rotulo: 'Nº da emenda' },
  { chave: 'autor', rotulo: 'Parlamentar' },
  { chave: 'valor', rotulo: 'Valor' },
  { chave: 'gnd', rotulo: 'GND' },
  {
    chave: 'compra_direta',
    rotulo: 'Compra direta pelo MJ',
    dica: 'modalidade 90 · beneficiário MJ · ação 21BM'
  },
  {
    chave: 'uf',
    rotulo: 'UF da emenda',
    dica: 'o localizador é a UF dos órgãos do ofício'
  }
];

/** Uma linha do pedido na conferência: a quantidade ajustada ao ofício e se a pessoa já marcou que confere. */
export interface LinhaConferida {
  /** O id da linha gravada, ou "nova-N" para a acrescentada na conferência. */
  chave: string;
  id: string | null;
  tipo: 'ITEM' | 'KIT';
  itemKey: string | null;
  kitId: string | null;
  kitNome: string | null;
  kitComposicao: ItemDoKit[] | null;
  beneficiarioId: string | null;
  /** O beneficiário gravado antes da conferência (null na linha acrescentada ou "a informar"). */
  beneficiarioOriginal?: string | null;
  quantidade: number;
  /** A quantidade no pedido antes da conferência; 0 na linha acrescentada. */
  original: number;
  retirada: boolean;
  confere: boolean;
}

const centavos = (v: number): number => Math.round(v * 100) / 100;
export const mesmoValor = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

export function linhasParaConferir(p: PedidoEmenda): LinhaConferida[] {
  return linhasAtivas(p).map((l) => ({
    chave: l.id,
    id: l.id,
    tipo: l.tipo,
    itemKey: l.itemKey,
    kitId: l.kitId,
    kitNome: l.kitNome,
    kitComposicao: l.kitComposicao,
    beneficiarioId: l.beneficiarioId,
    beneficiarioOriginal: l.beneficiarioId,
    quantidade: l.quantidade,
    original: l.quantidade,
    retirada: false,
    confere: false
  }));
}

type ComoLinha = Pick<LinhaPedido, 'tipo' | 'itemKey' | 'kitComposicao'>;

/** Preço de uma unidade da linha (um item, ou um kit inteiro) pelo preço de hoje. */
export function precoUnitarioDeHoje(l: ComoLinha, itens: Map<string, ItemCaep>, precos?: Map<string, PrecoDoItem>): number {
  return centavos(itensDaLinha({ ...l, quantidade: 1 }).reduce((s, x) => s + x.quantidade * precoParaEmenda(x.itemKey, itens, precos).valor, 0));
}

/** Valor do pedido ajustado: o preço de hoje das linhas que ficam (o que o ofício tem de pedir). */
export function valorDosItens(linhas: LinhaConferida[], itens: Map<string, ItemCaep>, precos?: Map<string, PrecoDoItem>): number {
  return centavos(linhas.filter((l) => !l.retirada).reduce((s, l) => s + centavos(l.quantidade * precoUnitarioDeHoje(l, itens, precos)), 0));
}

/**
 * O que sobra da emenda para este pedido (decisão de 28/10/2026): o valor da emenda no SIOP menos os outros pedidos da
 * mesma emenda (pelo valor do ofício, ou pelo dos itens quando o ofício ainda não foi informado). O pedido confere quando
 * cabe aqui.
 */
export function sobraDaEmendaParaOPedido(
  valorDaEmenda: number,
  outros: PedidoEmenda[],
  itens: Map<string, ItemCaep>,
  precos?: Map<string, PrecoDoItem>
): { outros: number; sobra: number } {
  const usado = centavos(outros.reduce((s, o) => s + valorDoPedidoNaEtapa(o, itens, precos).valor, 0));
  return { outros: usado, sobra: centavos(valorDaEmenda - usado) };
}

/** O pedido cabe no que sobra da emenda (menor ou igual, ao centavo). */
export const cabeNaEmenda = (previsto: number, sobra: number): boolean => previsto <= sobra + 0.004;

/** Os preços unitários que a minuta guardou para cada item: os que o quadro mostra hoje (vão no registro da minuta). */
export function precosDaMinuta(p: PedidoEmenda, itens: Map<string, ItemCaep>, precos?: Map<string, PrecoDoItem>): Record<string, number> {
  const r: Record<string, number> = {};
  for (const l of linhasAtivas(p)) for (const x of itensDaLinha(l)) r[x.itemKey] = precoParaEmenda(x.itemKey, itens, precos).valor;
  return r;
}

export interface PrecoQueMudou {
  itemKey: string;
  numeroAta: string | null;
  naMinuta: number;
  hoje: number;
}

/** Itens cujo preço mudou depois da minuta: o ofício saiu com o preço antigo e o pedido volta para nova minuta. */
export function precosQueMudaram(
  linhas: LinhaConferida[],
  p: Pick<PedidoEmenda, 'minutaPrecos'>,
  itens: Map<string, ItemCaep>,
  precos?: Map<string, PrecoDoItem>
): PrecoQueMudou[] {
  if (!p.minutaPrecos) return [];
  const vistos = new Map<string, PrecoQueMudou>();
  for (const l of linhas) {
    if (l.retirada || l.original === 0) continue;
    for (const x of itensDaLinha({ ...l, quantidade: 1 })) {
      const naMinuta = p.minutaPrecos[x.itemKey];
      if (typeof naMinuta !== 'number' || vistos.has(x.itemKey)) continue;
      const hoje = precoParaEmenda(x.itemKey, itens, precos).valor;
      if (!mesmoValor(naMinuta, hoje))
        vistos.set(x.itemKey, {
          itemKey: x.itemKey,
          numeroAta: itens.get(x.itemKey)?.numeroAta ?? null,
          naMinuta,
          hoje
        });
    }
  }
  return [...vistos.values()];
}

/** O beneficiário da linha mudou na conferência (informado no item "a informar" ou trocado). */
export const trocouBeneficiario = (l: LinhaConferida): boolean =>
  l.original > 0 && !l.retirada && l.beneficiarioOriginal !== undefined && (l.beneficiarioOriginal ?? null) !== (l.beneficiarioId ?? null);

/**
 * Os ajustes em texto, para o histórico: "Acrescentado: 10 × Rádio → PMX", "Viatura → PMX: 3 → 2" e, com `sigla`, a
 * troca do beneficiário: "Viatura: PMX → PMY" ou "Viatura: beneficiário informado → PMY".
 */
export function ajustesFeitos(linhas: LinhaConferida[], nome: (l: LinhaConferida) => string, sigla?: (id: string | null) => string): string[] {
  const r: string[] = [];
  for (const l of linhas) {
    if (l.original === 0 && !l.retirada) r.push(`Acrescentado: ${l.quantidade} × ${nome(l)}`);
    else if (l.original > 0 && l.retirada) r.push(`Retirado: ${l.original} × ${nome(l)}`);
    else if (l.original > 0 && l.quantidade !== l.original) r.push(`${nome(l)}: ${l.original} → ${l.quantidade}`);
    if (sigla && trocouBeneficiario(l)) {
      const item = nome({ ...l, beneficiarioId: null }).split(' → ')[0];
      r.push(`${item}: ${l.beneficiarioOriginal ? sigla(l.beneficiarioOriginal) : 'beneficiário informado'} → ${sigla(l.beneficiarioId)}`);
    }
  }
  return r;
}

/** As linhas que vão para o banco, ou null quando nada mudou (a conferência só registra a etapa). */
export function linhasParaSalvar(linhas: LinhaConferida[]): LinhaParaSalvar[] | null {
  const mudou = linhas.some((l) => (l.original === 0 ? !l.retirada : l.retirada || l.quantidade !== l.original || trocouBeneficiario(l)));
  if (!mudou) return null;
  return linhas
    .filter((l) => !l.retirada)
    .map((l) => ({
      id: l.id ?? undefined,
      tipo: l.tipo,
      itemKey: l.itemKey,
      kitId: l.kitId,
      quantidade: l.quantidade,
      beneficiarioId: l.beneficiarioId
    }));
}

/** Saldo livre da CAEP de cada item com as linhas da conferência: alocado − reservado em outros pedidos − este pedido. */
export function livrePorItem(linhas: LinhaConferida[], itens: Map<string, ItemCaep>, reservadoFora: Map<string, number>): (itemKey: string) => number {
  const consumo = new Map<string, number>();
  for (const l of linhas) if (!l.retirada) for (const x of itensDaLinha(l)) consumo.set(x.itemKey, (consumo.get(x.itemKey) ?? 0) + x.quantidade);
  return (k) => (itens.get(k)?.alocado ?? 0) - (reservadoFora.get(k) ?? 0) - (consumo.get(k) ?? 0);
}

/** A linha passa do saldo livre da CAEP (só conta quando a quantidade subiu ou a linha é nova: o gravado já cabia). */
export function passaDoSaldo(l: LinhaConferida, livre: (itemKey: string) => number): boolean {
  if (l.retirada || l.quantidade <= l.original) return false;
  return itensDaLinha(l).some((x) => livre(x.itemKey) < 0);
}

/** O ofício chegou depois do prazo gravado na minuta (minuta_valida_ate, migration 246)? */
export const oficioForaDoPrazo = (p: Pick<PedidoEmenda, 'oficioEm' | 'minutaValidaAte'>): boolean =>
  Boolean(p.minutaValidaAte && p.oficioEm && p.oficioEm.slice(0, 10) > p.minutaValidaAte);

/*
 * Preço do que já foi empenhado (migration 336, protótipo aprovado em 10/12/2026). O preço de hoje só vale para o que
 * ainda vai ser empenhado; o que já foi empenhado vale pelo preço do empenho (D1), nesta ordem:
 *   1) NOTA: o preço unitário do item na nota ligada à linha, lido no Portal (v_emenda_linha_preco_nota);
 *   2) MINUTA: o preço que a minuta guardou (o ofício bate com ela ao centavo);
 *   3) INFORMADO: a CAEP digita o preço da nota, com o SEI do documento (nota ainda não lida).
 * Pedido antigo lançado com o sistema já no preço novo cai em 1 ou 3, nunca no preço de hoje.
 */
export type FontePrecoEmpenhado = 'NOTA' | 'MINUTA' | 'INFORMADO' | 'INFORMAR';

export interface PrecoEmpenhado {
  unitario: number | null;
  fonte: FontePrecoEmpenhado;
  /** A nota ("2026NE000412") ou o SEI do preço informado. */
  detalhe: string | null;
}

export interface PrecoDaNota {
  nota: string | null;
  unitario: number;
}

export interface PistasDoPrecoEmpenhado {
  /** Preço unitário do item na nota ligada a cada linha (id da linha). */
  notaDaLinha?: Map<string, PrecoDaNota>;
  /** Preço digitado pela CAEP na tela, por linha. */
  informadoDaLinha?: Map<string, { unitario: number; sei: string }>;
}

/** Preço de uma unidade da linha empenhada. Kit: pela minuta (a nota não diz o preço do kit). */
export function precoUnitarioEmpenhado(
  l: ComoLinha & { id: string | null },
  p: Pick<PedidoEmenda, 'minutaPrecos'>,
  pistas: PistasDoPrecoEmpenhado
): PrecoEmpenhado {
  const nota = l.id && l.tipo === 'ITEM' ? pistas.notaDaLinha?.get(l.id) : undefined;
  if (nota) return { unitario: nota.unitario, fonte: 'NOTA', detalhe: nota.nota };
  const itens = itensDaLinha({ ...l, quantidade: 1 });
  const daMinuta = itens.map((x) => ({ x, preco: p.minutaPrecos?.[x.itemKey] }));
  if (itens.length && daMinuta.every((m) => typeof m.preco === 'number' && m.preco > 0)) {
    return { unitario: centavos(daMinuta.reduce((s, m) => s + m.x.quantidade * (m.preco as number), 0)), fonte: 'MINUTA', detalhe: null };
  }
  const informado = l.id ? pistas.informadoDaLinha?.get(l.id) : undefined;
  if (informado) return { unitario: informado.unitario, fonte: 'INFORMADO', detalhe: informado.sei };
  return { unitario: null, fonte: 'INFORMAR', detalhe: null };
}

/*
 * Item ainda sem empenho num pedido empenhado (21/12/2026, pedido 1/2026 da GM Londrina): a nota da ata existe, mas não
 * traz o item (FORA_DA_NOTA, a nota é do mesmo fornecedor e não tem o preço dele), ou o item é complementar do
 * retificador e ainda não tem nota. Esse item não aparece como "empenhado", vale pelo preço de hoje e o retificador pode
 * retirá-lo (migration 356). Ata inteira sem nota achada (SEM_CONTRATO, VARIAS) continua como empenhada: a nota existe
 * e o sistema não a ligou.
 */
export function linhaSemEmpenho(
  l: Pick<LinhaPedido, 'complementar'>,
  nota: { nota: string | null; empenhoId: string | null; motivo: string | null } | undefined
): boolean {
  if (nota?.nota || nota?.empenhoId) return false;
  return nota?.motivo === 'FORA_DA_NOTA' || Boolean(l.complementar);
}

/*
 * Troca do beneficiário de item empenhado (migration 358). A nota de empenho é do MJ com o fornecedor e não
 * cita o órgão, então o beneficiário pode mudar sem anular a nota. O que trava é a entrega: depois de entregue ao órgão,
 * a troca não vale mais; com a Ordem de Fornecimento já enviada, o fornecedor precisa saber do novo endereço.
 */
export interface TravaDoBeneficiario {
  /** Por que não troca (já entregue); null = pode trocar. */
  trava: string | null;
  /** A Ordem de Fornecimento já saiu com o órgão de antes. */
  ordemEnviada: boolean;
  /** A entrega na Fiscalização acompanha a troca. */
  temEntrega: boolean;
}

const ORDEM_DAS_ETAPAS: Record<string, number> = {
  INFO_PEDIDA: 0, INFO_ENVIADA: 1, ORDEM: 2, PRODUCAO: 3, CONTROLADO: 4, TRANSITO: 5, RETIRADA: 6,
  ENTREGUE: 7, TRP: 8, TRD: 9, PAGAMENTO: 10, SAL: 11, FINALIZADO: 12
};
const NOME_DA_ETAPA: Record<string, string> = { ENTREGUE: 'entregue', TRP: 'recebimento provisório', TRD: 'recebimento definitivo', PAGAMENTO: 'enviado para pagamento', SAL: 'ofício à SAL', FINALIZADO: 'finalizado' };

export function travaDoBeneficiario(entregas: ReadonlyArray<{ etapa: string }> | undefined): TravaDoBeneficiario {
  const es = entregas ?? [];
  const entregue = es.find((e) => (ORDEM_DAS_ETAPAS[e.etapa] ?? 0) >= ORDEM_DAS_ETAPAS.ENTREGUE);
  return {
    trava: entregue ? `já ${NOME_DA_ETAPA[entregue.etapa] ?? 'entregue'} na Fiscalização: o órgão não muda mais` : null,
    ordemEnviada: es.some((e) => (ORDEM_DAS_ETAPAS[e.etapa] ?? 0) >= ORDEM_DAS_ETAPAS.ORDEM),
    temEntrega: es.length > 0
  };
}

export interface ValorDaLinhaNoPedido {
  /** null só enquanto os preços das notas ainda estão carregando (não mostra o preço de hoje por engano). */
  valor: number | null;
  /** Preço unitário usado (item avulso ou um kit inteiro). */
  unitario: number | null;
  /** HOJE = ainda não empenhado; HOJE_SEM_NOTA = empenhado, mas sem o preço da nota: o valor não é o empenhado. */
  fonte: 'NOTA' | 'MINUTA' | 'HOJE' | 'HOJE_SEM_NOTA';
  nota: string | null;
}

/**
 * Valor de uma linha nas telas do pedido (28/12/2026, miras do Diego Garcia: empenhadas a R$ 686,90 e mostradas a
 * R$ 751,19 depois do reajuste da ata). O que já foi empenhado vale pelo preço da nota (precoUnitarioEmpenhado); o preço
 * de hoje fica para o que ainda não foi. A linha com nota ligada conta como empenhada mesmo antes de o pedido chegar lá.
 */
export function valorDaLinhaNoPedido(
  l: LinhaPedido,
  p: Pick<PedidoEmenda, 'etapa' | 'minutaPrecos'>,
  nota: { nota: string | null; empenhoId: string | null; motivo: string | null } | undefined,
  itens: Map<string, ItemCaep>,
  precos?: Map<string, PrecoDoItem>,
  daNota?: { precos?: Map<string, PrecoDaNota>; carregando?: boolean }
): ValorDaLinhaNoPedido {
  const hoje = { valor: valorDaLinha(l, itens, precos), unitario: precoUnitarioDeHoje(l, itens, precos), nota: null };
  const empenhada = Boolean(nota?.nota) || (jaEmpenhado(p.etapa) && !linhaSemEmpenho(l, nota));
  if (!empenhada) return { ...hoje, fonte: 'HOJE' };
  if (daNota?.carregando) return { valor: null, unitario: null, fonte: 'NOTA', nota: nota?.nota ?? null };
  const e = precoUnitarioEmpenhado(l, p, { notaDaLinha: daNota?.precos });
  if (e.unitario == null) return { ...hoje, fonte: 'HOJE_SEM_NOTA' };
  return { valor: centavos(l.quantidade * e.unitario), unitario: e.unitario, fonte: e.fonte === 'NOTA' ? 'NOTA' : 'MINUTA', nota: e.fonte === 'NOTA' ? e.detalhe : null };
}
