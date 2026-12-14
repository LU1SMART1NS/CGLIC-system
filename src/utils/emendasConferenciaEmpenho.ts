/*
 * Conferência do empenho por ata (protótipo aprovado em 14/12/2026, migration 345).
 *
 * Cada ata é de um fornecedor e recebe a sua nota (medição de 10/12/2026: nenhuma nota mistura atas; 395 de 399 atas
 * com uma nota só). Para cada item da ata, a quantidade que o pedido pede (soma das linhas) contra a da nota lida no
 * Portal, e o preço do ofício (o da minuta; sem minuta, o de hoje) contra o preço unitário da nota. A CAEP registra
 * cada ata quando a nota dela chega; o pedido passa a "Empenhado" na primeira ata registrada (D4), com "empenho
 * parcial: X de Y atas" até a última.
 */
import type { ItemCaep, LinhaPedido, NotaDaLinha, PedidoEmenda } from '../services/emendasService';
import { ataDoItem, itensDoEmpenho } from './emendasPedidos';
export { autorizacaoDaAta, progressoDoEmpenho, type ProgressoDoEmpenho } from './emendasPedidos';
import { curto } from './emendasKits';

export type SituacaoDoEmpenho = 'CONFERE' | 'QUANTIDADE' | 'PRECO' | 'QUANTIDADE_E_PRECO' | 'SEM_NOTA';

export interface LinhaParaConferirEmpenho {
  linhaId: string;
  itemKey: string;
  nome: string;
  /** Chave da ata (numero_ata-uasg). */
  ata: string;
  fornecedor: string;
  beneficiario: string;
  quantidade: number;
  precoDoOficio: number;
  nota: string | null;
  emitidaEm: string | null;
  notaQuantidade: number | null;
  notaUnitario: number | null;
}

export interface ConferenciaDoItem {
  chave: string;
  nota: string | null;
  itemKey: string;
  nome: string;
  beneficiarios: string[];
  qtdPedido: number;
  qtdNota: number | null;
  precoDoOficio: number;
  precoNota: number | null;
  valorPedido: number;
  valorNota: number | null;
  situacao: SituacaoDoEmpenho;
}

const c = (v: number) => Math.round(v * 100) / 100;

/** Um grupo por nota × item: as linhas do mesmo item (beneficiários diferentes) somam a quantidade do pedido. */
export function conferirItens(linhas: LinhaParaConferirEmpenho[]): ConferenciaDoItem[] {
  const grupos = new Map<string, ConferenciaDoItem>();
  for (const l of linhas) {
    const chave = `${l.nota ?? 'SEM'}|${l.itemKey}`;
    const g: ConferenciaDoItem = grupos.get(chave) ?? {
      chave,
      nota: l.nota,
      itemKey: l.itemKey,
      nome: l.nome,
      beneficiarios: [],
      qtdPedido: 0,
      qtdNota: l.notaQuantidade,
      precoDoOficio: l.precoDoOficio,
      precoNota: l.notaUnitario,
      valorPedido: 0,
      valorNota: null,
      situacao: 'CONFERE'
    };
    g.qtdPedido += l.quantidade;
    if (!g.beneficiarios.includes(l.beneficiario)) g.beneficiarios.push(l.beneficiario);
    grupos.set(chave, g);
  }
  for (const g of grupos.values()) {
    g.valorPedido = c(g.qtdPedido * g.precoDoOficio);
    if (!g.nota || g.qtdNota == null || g.precoNota == null) {
      g.situacao = 'SEM_NOTA';
      continue;
    }
    g.valorNota = c(g.qtdNota * g.precoNota);
    const qtd = Math.abs(g.qtdNota - g.qtdPedido) > 0.0001;
    const preco = Math.abs(g.precoNota - g.precoDoOficio) > 0.004;
    g.situacao = qtd && preco ? 'QUANTIDADE_E_PRECO' : qtd ? 'QUANTIDADE' : preco ? 'PRECO' : 'CONFERE';
  }
  const ordem: SituacaoDoEmpenho[] = ['QUANTIDADE_E_PRECO', 'QUANTIDADE', 'PRECO', 'SEM_NOTA', 'CONFERE'];
  return [...grupos.values()].sort((a, b) => ordem.indexOf(a.situacao) - ordem.indexOf(b.situacao) || a.itemKey.localeCompare(b.itemKey));
}

export const ROTULO_DA_SITUACAO: Record<SituacaoDoEmpenho, string> = {
  CONFERE: 'Confere',
  QUANTIDADE: 'Quantidade diferente',
  PRECO: 'Preço diferente',
  QUANTIDADE_E_PRECO: 'Quantidade e preço',
  SEM_NOTA: 'Nota ainda não lida'
};

/**
 * CONFERE: nota lida e tudo igual. DIFERENCA: quantidade ou preço diferente (registra com justificativa). PARCIAL: parte
 * dos itens sem nota lida. SEM_ITENS: a nota está ligada, mas o Portal ainda não trouxe os itens dela. SEM_NOTA: o
 * Portal ainda não trouxe a nota.
 */
export type SituacaoDaAta = 'CONFERE' | 'DIFERENCA' | 'PARCIAL' | 'SEM_ITENS' | 'SEM_NOTA';

export interface AtaDoEmpenho {
  ata: string;
  numeroAta: string;
  fornecedor: string;
  notas: string[];
  emitidaEm: string | null;
  itens: ConferenciaDoItem[];
  valorPedido: number;
  valorNotas: number;
  diferencas: number;
  semNota: number;
  situacao: SituacaoDaAta;
}

export function conferirPorAta(linhas: LinhaParaConferirEmpenho[]): AtaDoEmpenho[] {
  const porAta = new Map<string, LinhaParaConferirEmpenho[]>();
  for (const l of linhas) porAta.set(l.ata, [...(porAta.get(l.ata) ?? []), l]);
  const atas = [...porAta.entries()].map(([ata, ls]): AtaDoEmpenho => {
    const itens = conferirItens(ls);
    const notas = [...new Set(ls.map((l) => l.nota).filter((n): n is string => Boolean(n)))].sort();
    const datas = ls.map((l) => (l.nota ? l.emitidaEm : null)).filter((d): d is string => Boolean(d)).sort();
    const diferencas = itens.filter((i) => i.situacao !== 'CONFERE' && i.situacao !== 'SEM_NOTA').length;
    const semNota = itens.filter((i) => i.situacao === 'SEM_NOTA').length;
    const situacao: SituacaoDaAta =
      semNota === itens.length ? (notas.length ? 'SEM_ITENS' : 'SEM_NOTA') : diferencas ? 'DIFERENCA' : semNota ? 'PARCIAL' : 'CONFERE';
    return {
      ata,
      numeroAta: ata.split('-')[0],
      fornecedor: ls[0].fornecedor,
      notas,
      emitidaEm: datas[0] ?? null,
      itens,
      valorPedido: c(itens.reduce((s, i) => s + i.valorPedido, 0)),
      valorNotas: c(itens.reduce((s, i) => s + (i.valorNota ?? 0), 0)),
      diferencas,
      semNota,
      situacao
    };
  });
  const ordem: SituacaoDaAta[] = ['DIFERENCA', 'PARCIAL', 'SEM_ITENS', 'CONFERE', 'SEM_NOTA'];
  return atas.sort((a, b) => ordem.indexOf(a.situacao) - ordem.indexOf(b.situacao) || a.numeroAta.localeCompare(b.numeroAta));
}

export const ROTULO_DA_ATA: Record<SituacaoDaAta, string> = {
  CONFERE: 'Confere',
  DIFERENCA: 'Com diferença',
  PARCIAL: 'Parte sem nota',
  SEM_ITENS: 'Nota sem itens lidos',
  SEM_NOTA: 'Aguardando nota'
};

/**
 * As linhas do pedido prontas para a conferência: a nota ligada a cada linha (emenda_linha_notas), a quantidade e o
 * preço do item nessa nota (Portal), e o preço do ofício (minuta; sem ela, o de hoje).
 */
export function linhasParaConferirEmpenho(
  p: PedidoEmenda,
  itens: Map<string, ItemCaep>,
  notas: Map<string, NotaDaLinha>,
  quantidades: Map<string, { nota: string | null; quantidade: number }>,
  precos: Map<string, { nota: string | null; unitario: number }>,
  nomeDoBeneficiario: (id: string | null) => string
): LinhaParaConferirEmpenho[] {
  return itensDoEmpenho(p).map((l) => {
    const itemKey = l.itemKey as string;
    const item = itens.get(itemKey);
    const n = notas.get(l.id);
    const nota = n?.nota ?? null;
    const q = quantidades.get(l.id);
    const pr = precos.get(l.id);
    return {
      linhaId: l.id,
      itemKey,
      nome: item ? item.nomeCurto?.trim() || curto(item.descricao) : itemKey,
      ata: ataDoItem(itemKey),
      fornecedor: item?.fornecedor?.trim() || '—',
      beneficiario: nomeDoBeneficiario(l.beneficiarioId) || l.beneficiarioNome || '—',
      quantidade: l.quantidade,
      precoDoOficio: p.minutaPrecos?.[itemKey] ?? item?.valorUnitario ?? 0,
      nota,
      emitidaEm: nota ? n?.emitidaEm ?? null : null,
      notaQuantidade: nota && q && (!q.nota || q.nota === nota) ? q.quantidade : null,
      notaUnitario: nota && pr && (!pr.nota || pr.nota === nota) ? pr.unitario : null
    };
  });
}

/** O empenho registrado de uma ata: o SEI da nota, o dia, a justificativa e quem registrou (dos itens da ata). */
export interface RegistroDaAta {
  sei: string;
  data: string | null;
  justificativa: string | null;
  semNotaLida: boolean;
  porNome: string | null;
  /** Registrado nesta tela (migration 345): pode ser desfeito. O SEI que veio da planilha antiga não. */
  porAta: boolean;
}

/** A ata está registrada quando todos os seus itens ativos têm o SEI do empenho. */
export function registrosDasAtas(p: PedidoEmenda): Map<string, RegistroDaAta> {
  const porAta = new Map<string, LinhaPedido[]>();
  for (const l of itensDoEmpenho(p)) {
    const ata = ataDoItem(l.itemKey as string);
    porAta.set(ata, [...(porAta.get(ata) ?? []), l]);
  }
  const r = new Map<string, RegistroDaAta>();
  for (const [ata, ls] of porAta) {
    if (!ls.every((l) => l.empenhoDocumentoSei)) continue;
    const comData = ls.find((l) => l.empenhoEm) ?? ls[0];
    r.set(ata, {
      sei: comData.empenhoDocumentoSei as string,
      data: comData.empenhoEm ?? null,
      justificativa: ls.map((l) => l.empenhoJustificativa).find(Boolean) ?? null,
      semNotaLida: ls.some((l) => l.empenhoSemNotaLida),
      porNome: comData.empenhoPorNome ?? null,
      porAta: ls.some((l) => l.empenhoEm)
    });
  }
  return r;
}

/** O SEI de cada nota, quando o sistema leu o documento da nota no processo (etapa EMPENHO com o número da nota). */
export function seiDasNotas(p: PedidoEmenda): Map<string, string> {
  const m = new Map<string, string>();
  for (const d of p.documentos) if (d.etapa === 'EMPENHO' && d.nota && !m.has(d.nota)) m.set(d.nota, d.numero);
  return m;
}
