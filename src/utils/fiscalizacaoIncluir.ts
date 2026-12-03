/**
 * Incluir itens que não são de emenda (migration 327): o que o contrato tem de cada item da ata e ainda não está na
 * Fiscalização, e a conta da janela. A mesma trava do banco: a soma não passa do que falta.
 */
import type { EntregaFiscalizacao, ItemDaAtaDoContrato } from '../services/fiscalizacaoService';

export interface FaltaNoContrato {
  itemKey: string;
  nome: string;
  contratado: number;
  acompanhados: number;
  faltam: number;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');

/** Por item da ata do contrato: contratado menos o que a Fiscalização já acompanha (a lista já vem sem os encerrados). */
export function faltamNoContrato(itens: ItemDaAtaDoContrato[], entregas: Pick<EntregaFiscalizacao, 'itemKey' | 'quantidade'>[]): FaltaNoContrato[] {
  return itens
    .filter((i) => (i.contratado ?? 0) > 0)
    .map((i) => {
      const acompanhados = entregas.filter((e) => e.itemKey === i.itemKey).reduce((t, e) => t + e.quantidade, 0);
      const contratado = i.contratado as number;
      return { itemKey: i.itemKey, nome: i.nome || i.descricao || `item ${i.numero} da Ata ${i.ata}`, contratado, acompanhados, faltam: Math.max(contratado - acompanhados, 0) };
    });
}

/** Unidades do contrato que ainda não estão na Fiscalização (todos os itens). */
export const totalQueFalta = (faltas: FaltaNoContrato[]) => faltas.reduce((t, f) => t + f.faltam, 0);

export interface ParteDaInclusao { beneficiarioId: string; qtd: string }

export function resumoDaInclusao<P extends ParteDaInclusao>(partes: P[], faltam: number) {
  const num = (p: P) => Number(p.qtd || 0);
  const comQtd = partes.filter((p) => num(p) > 0);
  const soma = comQtd.reduce((s, p) => s + num(p), 0);
  const passa = soma > faltam;
  return {
    soma,
    passa,
    comQtd: comQtd.length,
    texto: passa
      ? `${fmt(soma)} un · passa ${fmt(soma - faltam)} do que falta (${fmt(faltam)})`
      : `${fmt(soma)} de ${fmt(faltam)} un que faltam${soma > 0 && soma < faltam ? ` · ficam ${fmt(faltam - soma)} sem beneficiário` : ''}`,
    paraGravar: comQtd.map((p) => ({ beneficiarioId: p.beneficiarioId, quantidade: num(p) }))
  };
}
