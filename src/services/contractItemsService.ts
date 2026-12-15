import { fetchContratoItensComprasGov } from './api';
import { parseMoneyValue } from './balanceService';
import type { ContractDashboardRecord } from '../types';

/** Um item de um contrato segundo a API oficial. */
export interface ContractItemDetail {
  /** Quantidade contratada; nula quando a API não informa. */
  quantidade: number | null;
  /** Preço unitário no contrato; nulo quando a API não informa. */
  valorUnitario: number | null;
}

/**
 * Itens de um contrato segundo a API oficial, por número do item da compra (o mesmo número do item da Ata).
 * Mapa vazio = a API não devolveu itens (contrato não sincronizado ou API fora do ar).
 */
export type ContractItemDetails = Map<number, ContractItemDetail>;

/** Quantidade por número de item (visão resumida de `ContractItemDetails`). */
export type ContractItemQuantities = Map<number, number | null>;

const toInt = (v: unknown): number => parseInt(String(v ?? ''), 10);
const toNumberOrNull = (v: unknown): number | null => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseMoneyValue(v as any);
  return Number.isFinite(n) ? n : null;
};

/** API de onde os itens do contrato foram lidos. */
export type FonteItensContrato = 'CONTRATOS_GOV' | 'COMPRAS_GOV';

/** Um item do contrato como a API oficial devolve, já normalizado. */
export interface ItemContratoLido {
  /** Número do item da compra (o mesmo número do item na ata); nulo quando a API não informa. */
  numeroItem: number | null;
  descricao: string | null;
  /** Material / Serviço, como a API informa. */
  tipo: string | null;
  /** Código CATMAT (material) ou CATSER (serviço). Só o Compras.gov.br informa; nulo quando não se leu de lá. */
  codigoItem: number | null;
  quantidade: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
}

/** Itens do contrato na ordem da API. Fonte nula = nenhuma API devolveu itens. */
export interface LeituraItensContrato {
  fonte: FonteItensContrato | null;
  itens: ItemContratoLido[];
}

const toIntOrNull = (v: unknown): number | null => {
  const n = toInt(v);
  return isNaN(n) ? null : n;
};
/** Código do catálogo: inteiro positivo, senão nulo. */
const codigoOuNulo = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};
/** "Serviço" / "SERVICO" / "servico" → "servico", para comparar o tipo entre as duas APIs. */
const tipoNormalizado = (v: unknown): string | null => {
  const t = typeof v === 'string' ? v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() : '';
  return t === '' ? null : t;
};
const textoOuNulo = (v: unknown): string | null => {
  const t = typeof v === 'string' ? v.trim() : '';
  return t === '' ? null : t;
};
const numeroOuNulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Itens do contrato no Contratos.gov.br. A rota aberta (`/api/contrato/{id}/itens`) saiu do ar em 09/12/2026 e a
 * página pública não traz o número do item da compra, sem o qual o item não se liga à ata: nada vem daqui até o
 * acesso à API v1 (docs/estudos/contratos-gov-fontes-publicas.md). Os itens vêm do Compras.gov.br.
 */
export type LeitorItensContratosGov = (contract: Pick<ContractDashboardRecord, 'uasg' | 'numero' | 'ano' | 'contratoId'>) => Promise<any[]>;
const semItensDoContratosGov: LeitorItensContratosGov = async () => [];

/**
 * Itens de um contrato nas APIs oficiais: Contratos.gov.br e, se ele não devolver nada, Compras.gov.br
 * (dados abertos) pelo número de controle do PNCP. É a leitura única dos itens de contrato do sistema: a
 * sincronização grava daqui (itens_contrato) e a quantidade dos vínculos com a ata também sai daqui.
 *
 * `comCodigo` (sincronização, migration 339): o Contratos.gov.br não traz o código CATMAT/CATSER; quando ele
 * responde, lê também o Compras.gov.br e junta o código pelo número do item e pelo tipo. Sem resposta de lá, o código
 * fica nulo e a gravação mantém o já gravado. As telas não pedem o código: não pagam a consulta a mais.
 */
export async function lerItensDoContrato(
  contract: Pick<ContractDashboardRecord, 'uasg' | 'numero' | 'ano' | 'numeroControlePncp' | 'contratoId'>,
  opts: { comCodigo?: boolean; itensContratosGov?: LeitorItensContratosGov } = {}
): Promise<LeituraItensContrato> {
  // 1. Contratos.gov.br (no formato da API: `numero_item_compra`, `descricao_complementar`...). Hoje nada vem daqui.
  const gov = await (opts.itensContratosGov ?? semItensDoContratosGov)(contract);
  if (gov.length > 0) {
    const itens: ItemContratoLido[] = gov.map((i) => ({
      numeroItem: toIntOrNull(i.numero_item_compra),
      descricao: textoOuNulo(i.descricao_complementar) ?? textoOuNulo(i.catmatseritem_id),
      tipo: textoOuNulo(i.tipo_id),
      codigoItem: null,
      quantidade: toNumberOrNull(i.quantidade),
      valorUnitario: toNumberOrNull(i.valorunitario),
      valorTotal: toNumberOrNull(i.valortotal)
    }));
    if (opts.comCodigo && contract.numeroControlePncp) {
      const codigos = new Map<number, { codigo: number; tipo: string | null }>();
      for (const c of await fetchContratoItensComprasGov(contract.numeroControlePncp)) {
        const n = toIntOrNull(c.numeroItem);
        const codigo = codigoOuNulo(c.codigoItem);
        if (n !== null && codigo !== null) codigos.set(n, { codigo, tipo: tipoNormalizado(c.tipoItem) });
      }
      for (const i of itens) {
        const c = i.numeroItem === null ? undefined : codigos.get(i.numeroItem);
        const tipo = tipoNormalizado(i.tipo);
        // CATMAT e CATSER repetem números: com os dois tipos informados, só junta se forem o mesmo.
        i.codigoItem = c && (!c.tipo || !tipo || c.tipo === tipo) ? c.codigo : null;
      }
    }
    return { fonte: 'CONTRATOS_GOV', itens };
  }

  // 2. Compras.gov.br (dados abertos) pelo número de controle do PNCP
  const compras = await fetchContratoItensComprasGov(contract.numeroControlePncp);
  if (compras.length > 0) {
    return {
      fonte: 'COMPRAS_GOV',
      itens: compras.map((i) => ({
        numeroItem: toIntOrNull(i.numeroItem),
        descricao: textoOuNulo(i.descricaoIitem),
        tipo: textoOuNulo(i.tipoItem),
        codigoItem: codigoOuNulo(i.codigoItem),
        quantidade: numeroOuNulo(i.quantidadeItem),
        valorUnitario: numeroOuNulo(i.valorUnitarioItem),
        valorTotal: numeroOuNulo(i.valorTotalItem)
      }))
    };
  }
  return { fonte: null, itens: [] };
}

export async function fetchContractItemDetails(
  contract: Pick<ContractDashboardRecord, 'uasg' | 'numero' | 'ano' | 'numeroControlePncp' | 'contratoId'>
): Promise<ContractItemDetails> {
  const result: ContractItemDetails = new Map();
  const { itens } = await lerItensDoContrato(contract);
  for (const i of itens) {
    if (i.numeroItem === null) continue;
    result.set(i.numeroItem, { quantidade: i.quantidade, valorUnitario: i.valorUnitario });
  }
  return result;
}

export async function fetchContractItemQuantities(
  contract: Pick<ContractDashboardRecord, 'uasg' | 'numero' | 'ano' | 'numeroControlePncp' | 'contratoId'>
): Promise<ContractItemQuantities> {
  const details = await fetchContractItemDetails(contract);
  return new Map(Array.from(details, ([n, d]) => [n, d.quantidade]));
}
