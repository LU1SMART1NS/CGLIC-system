/**
 * Dados de apoio das telas do ciclo de pagamento (migration 87):
 * - empenhos do contrato com saldo (empenhado − liquidado no Tesouro) e natureza de despesa;
 * - faturas do Contratos.gov.br que o ciclo pode pagar (do contrato, não canceladas, não pagas);
 * - "Buscar faturas agora": lê as faturas do contrato no Contratos.gov.br e grava (mesma RPC do servidor).
 */
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';
import { fetchContratosGovFaturas } from './api';
import { gravarFaturasDoContrato, normalizarFatura, type FaturaParaGravar } from './faturasService';

/** Natureza de despesa dos bens a incorporar: equipamentos e material permanente (vão à COLOG). */
export const ND_BENS_A_INCORPORAR = '449052';

export function ehBemAIncorporar(naturezaDespesa?: string | null): boolean {
  return (naturezaDespesa ?? '').trim().startsWith(ND_BENS_A_INCORPORAR);
}

export interface EmpenhoParaPagamento {
  canonicalKey: string;
  numero: string;
  valorEmpenhado: number;
  /** Liquidado da nota no Tesouro (inclui o liquidado ainda não pago). */
  valorLiquidado: number;
  valorPago: number;
  /** Empenhado − liquidado: o que a nota ainda comporta. */
  saldo: number;
  naturezaDespesa: string | null;
  naturezaDescricao: string | null;
}

/**
 * `idsDoContrato`: as notas do contrato já lidas pela tela (Contrato 360); sem elas, lê contrato_empenhos.
 */
export async function fetchEmpenhosDoContratoParaPagamento(
  contractKey: string,
  opts: { idsDoContrato?: readonly string[] } = {}
): Promise<EmpenhoParaPagamento[]> {
  if (!isSupabaseConfigured || !supabase || !contractKey) return [];
  let idsLidos = opts.idsDoContrato;
  if (!idsLidos) {
    const vinculos = await supabase.from('contrato_empenhos').select('empenho_id').eq('contract_key', contractKey);
    if (vinculos.error) throw mapPostgresErrorToAppError(vinculos.error);
    idsLidos = (vinculos.data ?? []).map((v: any) => String(v.empenho_id));
  }
  const ids = [...new Set(idsLidos)];
  if (ids.length === 0) return [];

  // Saldo = empenhado − liquidado da nota no Tesouro (migration 324, cron a cada 6 h). O liquidado e ainda não pago já
  // ocupa o empenho. Antes, o saldo descontava só as faturas pagas que citavam o empenho (fatura_empenhos): a fatura
  // nova da consulta pública não cita empenho, e a nota sem o código do Contratos.gov.br ficava com o empenhado inteiro.
  const emp = await supabase
    .from('empenhos')
    .select('id, canonical_key, numero_oficial, valor_empenhado, valor_liquidado, valor_pago, natureza_despesa, natureza_despesa_descricao, data_emissao')
    .in('id', ids);
  if (emp.error) throw mapPostgresErrorToAppError(emp.error);
  const empenhos = (emp.data ?? []) as any[];
  const centavos = (v: number) => Math.round(v * 100) / 100;

  return empenhos
    .map((e) => {
      const valorEmpenhado = Number(e.valor_empenhado ?? 0);
      const valorLiquidado = centavos(Number(e.valor_liquidado ?? 0));
      return {
        canonicalKey: String(e.canonical_key),
        numero: String(e.numero_oficial ?? e.canonical_key),
        valorEmpenhado,
        valorLiquidado,
        valorPago: centavos(Number(e.valor_pago ?? 0)),
        saldo: Math.max(0, centavos(valorEmpenhado - valorLiquidado)),
        naturezaDespesa: e.natureza_despesa ?? null,
        naturezaDescricao: e.natureza_despesa_descricao ?? null,
        dataEmissao: e.data_emissao ?? ''
      };
    })
    .sort((a, b) => b.saldo - a.saldo || b.dataEmissao.localeCompare(a.dataEmissao))
    .map(({ dataEmissao: _d, ...e }) => e);
}

export interface FaturaParaCiclo {
  idFatura: number;
  numero: string | null;
  referencia: string | null;
  emissao: string | null;
  valorLiquido: number;
  situacao: string | null;
  empenhos: string | null;
  liquidada: boolean;
  paga: boolean;
  /** Ciclo que já paga esta fatura (null = livre). */
  cicloId: string | null;
}

/**
 * Faturas não canceladas do contrato, com o ciclo que já as tem (se algum). No envio, só as ainda não pagas; na
 * escolha depois do envio, também as pagas (a OB pode ter saído antes de a fatura ser ligada ao ciclo).
 */
export async function fetchFaturasParaCiclo(contractKey: string, opts: { incluirPagas?: boolean } = {}): Promise<FaturaParaCiclo[]> {
  if (!isSupabaseConfigured || !supabase || !contractKey) return [];
  let consulta = supabase
    .from('v_contrato_faturas')
    .select('id_fatura, numero, referencia, emissao, valor_liquido, situacao, empenhos, data_liquidacao, liquidada, cancelada, paga')
    .eq('contract_key', contractKey)
    .eq('cancelada', false);
  if (!opts.incluirPagas) consulta = consulta.eq('paga', false);
  const vf = await consulta.order('emissao', { ascending: false });
  if (vf.error) throw mapPostgresErrorToAppError(vf.error);
  const faturas = (vf.data ?? []) as any[];
  const ids = faturas.map((f) => Number(f.id_fatura));
  const ligadas = new Map<number, string>();
  if (ids.length > 0) {
    const cf = await supabase.from('contract_payment_cycle_faturas').select('id_fatura, cycle_id').in('id_fatura', ids);
    if (cf.error) throw mapPostgresErrorToAppError(cf.error);
    for (const l of (cf.data ?? []) as any[]) ligadas.set(Number(l.id_fatura), String(l.cycle_id));
  }
  return faturas.map((f) => ({
    idFatura: Number(f.id_fatura),
    numero: f.numero ?? null,
    referencia: f.referencia ?? null,
    emissao: f.emissao ?? null,
    valorLiquido: Number(f.valor_liquido ?? 0),
    situacao: f.situacao ?? null,
    empenhos: f.empenhos ?? null,
    liquidada: f.liquidada ?? Boolean(f.data_liquidacao),
    paga: Boolean(f.paga),
    cicloId: ligadas.get(Number(f.id_fatura)) ?? null
  }));
}

/** Lê agora as faturas do contrato no Contratos.gov.br e grava (substitui o conjunto, como o servidor). */
export async function buscarFaturasDoContratoAgora(contractKey: string, contratoIdGov: string | number): Promise<number> {
  const brutas = await fetchContratosGovFaturas(contratoIdGov);
  const lista = brutas.map((f) => normalizarFatura(f, contratoIdGov)).filter((f): f is FaturaParaGravar => f !== null);
  const r = await gravarFaturasDoContrato(contractKey, lista);
  return r?.gravadas ?? lista.length;
}
