/**
 * Dados do contrato no formato da API antiga do Contratos.gov.br, montados a partir das consultas públicas
 * (contratosGovTransparenciaService). Assim a normalização, a junção e a gravação continuam as mesmas: só muda
 * de onde vem a leitura (docs/estudos/contratos-gov-fontes-publicas.md, caminho 1).
 *
 * O que a página não traz:
 * - data de emissão e credor da nota: vêm do que o banco já tem e, para nota nova, do Tesouro (STA). Nota que
 *   nenhum dos dois conhece ainda fica de fora desta leitura (não é inventada): ela entra quando o Tesouro a ler.
 *   Como é nova, não há vínculo dela a desfazer.
 * - id do empenho no Contratos.gov.br, portaria e datas dos responsáveis: ficam vazios; a gravação mantém o que já
 *   havia (COALESCE na gravação dos empenhos).
 */
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { fetchComTempoLimite, TEMPO_LIMITE_EMPENHOS_MS } from './fetchComTempoLimite';
import {
  buscarIdsDoContrato,
  contratoNoFormatoDaApi,
  lerPaginaDoContrato,
  numeroParaBusca,
  type EmpenhoDaPagina,
  type PaginaDoContrato
} from './contratosGovTransparenciaService';
import type { ContratosGovEmpenhoRecord } from '../types';
import type { ContratosGovHistoricoRecord } from '../types/contractHistorico';
import type { ContratosGovGarantiaRecord, ContratosGovResponsavelRecord } from '../types/contractResponsaveis';

/** Número em reais no texto brasileiro que a API antiga mandava ("1.270.002,00"). */
export function reaisComoTexto(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  const [inteiro, centavos] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '-' : ''}${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${centavos}`;
}

export interface EmissaoECredor {
  data_emissao: string;
  credor_nome: string | null;
  credor_cnpj_cpf: string | null;
}

export interface FontesDaNota {
  /** Notas já gravadas, por "UG|NÚMERO". */
  doBanco: (notas: Array<{ ug: string; numero: string }>) => Promise<Map<string, EmissaoECredor>>;
  /** Nota no Tesouro; null quando ele não a tem. Lança se o Tesouro falhar. */
  doTesouro: (ug: string, numero: string) => Promise<EmissaoECredor | null>;
}

const chaveDaNota = (ug: string, numero: string) => `${ug}|${numero.toUpperCase()}`;

async function notasDoBanco(notas: Array<{ ug: string; numero: string }>): Promise<Map<string, EmissaoECredor>> {
  const r = new Map<string, EmissaoECredor>();
  if (!isSupabaseConfigured || !supabase || notas.length === 0) return r;
  const numeros = [...new Set(notas.map((n) => n.numero.toUpperCase()))];
  const { data, error } = await supabase
    .from('empenhos')
    .select('uasg_emitente, numero_oficial, data_emissao, credor_nome, credor_cnpj_cpf')
    .in('numero_oficial', numeros);
  if (error) throw new Error(`As notas do contrato não puderam ser lidas no banco: ${error.message}`);
  for (const e of data ?? []) {
    if (!e?.data_emissao) continue;
    r.set(chaveDaNota(String(e.uasg_emitente), String(e.numero_oficial)), {
      data_emissao: String(e.data_emissao).slice(0, 10),
      credor_nome: e.credor_nome ?? null,
      credor_cnpj_cpf: e.credor_cnpj_cpf ?? null
    });
  }
  return r;
}

async function notaDoTesouro(ug: string, numero: string): Promise<EmissaoECredor | null> {
  const res = await fetchComTempoLimite(`/api-sta/api/empenho/${ug}00001${numero.toUpperCase()}`, TEMPO_LIMITE_EMPENHOS_MS, 'Tesouro (STA)');
  if (!res.ok) throw new Error(`Tesouro (STA) respondeu ${res.status} ao consultar a nota ${numero} da UG ${ug}.`);
  const d: any = await res.json().catch(() => undefined);
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`Tesouro (STA) devolveu um formato inesperado para a nota ${numero}.`);
  const emissao = String(d.emissao ?? '').slice(0, 10);
  if (String(d.numero ?? '').toUpperCase() !== numero.toUpperCase() || !/^\d{4}-\d{2}-\d{2}$/.test(emissao)) return null;
  const texto = (v: unknown) => String(v ?? '').trim() || null;
  return { data_emissao: emissao, credor_nome: texto(d.nome), credor_cnpj_cpf: texto(d.cpfcnpjugidgener) };
}

export const FONTES_DA_NOTA: FontesDaNota = { doBanco: notasDoBanco, doTesouro: notaDoTesouro };

/** Empenho da página no formato da API antiga. */
export function empenhoNoFormatoDaApi(e: EmpenhoDaPagina, nota: EmissaoECredor): ContratosGovEmpenhoRecord {
  return {
    id: 0, // a página não mostra o id do empenho no Contratos.gov.br; 0 = "não informado" (a gravação mantém o já gravado)
    unidade_gestora: e.ug,
    gestao: '00001',
    numero: e.numero,
    data_emissao: nota.data_emissao,
    credor: nota.credor_nome ?? undefined,
    credor_obj: nota.credor_nome || nota.credor_cnpj_cpf
      ? { nome: nota.credor_nome ?? undefined, cnpj_cpf_idgener: nota.credor_cnpj_cpf ?? undefined }
      : undefined,
    planointerno: e.planoInterno ?? undefined,
    naturezadespesa: e.naturezaDespesa ?? undefined,
    empenhado: e.empenhado,
    aliquidar: e.aLiquidar,
    liquidado: e.liquidado,
    pago: e.pago,
    rpinscrito: e.rpInscrito,
    rpaliquidar: e.rpALiquidar,
    rpliquidado: e.rpLiquidado,
    rppago: e.rpPago,
    sistema_origem: 'transparencia'
  };
}

/**
 * Empenhos do contrato pela página pública. Lança se a página ou o banco falharem. Nota que nem o banco nem o
 * Tesouro conhecem fica de fora e é contada em `aguardandoTesouro`; falha do Tesouro numa nota também a deixa
 * de fora (entra na próxima rodada).
 */
export async function empenhosPelaPagina(
  contratoId: string | number,
  fontes: FontesDaNota = FONTES_DA_NOTA
): Promise<{ empenhos: ContratosGovEmpenhoRecord[]; aguardandoTesouro: string[] }> {
  const pagina = await lerPaginaDoContrato(contratoId);
  const conhecidas = await fontes.doBanco(pagina.empenhos.map((e) => ({ ug: e.ug, numero: e.numero })));
  const empenhos: ContratosGovEmpenhoRecord[] = [];
  const aguardandoTesouro: string[] = [];
  for (const e of pagina.empenhos) {
    let nota = conhecidas.get(chaveDaNota(e.ug, e.numero)) ?? null;
    if (!nota) {
      try {
        nota = await fontes.doTesouro(e.ug, e.numero);
      } catch (err) {
        console.warn(`[contratosGovPelaTransparencia] Tesouro não respondeu para ${e.ug} ${e.numero}:`, err);
        nota = null;
      }
    }
    if (!nota) {
      aguardandoTesouro.push(`${e.ug} ${e.numero}`);
      continue;
    }
    empenhos.push(empenhoNoFormatoDaApi(e, nota));
  }
  return { empenhos, aguardandoTesouro };
}

/** Histórico (termos) pela página, no formato da API antiga. */
export function historicoDaPagina(p: PaginaDoContrato): ContratosGovHistoricoRecord[] {
  return p.historico.map((t, i) => ({
    id: `${p.id}-${i + 1}`,
    contrato_id: p.id,
    tipo: t.tipo ?? undefined,
    numero: t.numero ?? undefined,
    observacao: t.observacao,
    data_assinatura: t.dataAssinatura,
    vigencia_inicio: t.vigenciaInicio,
    vigencia_fim: t.vigenciaFim,
    valor_global: reaisComoTexto(t.valorGlobal),
    novo_valor_global: null,
    data_inicio_novo_valor: null
  }));
}

/** Responsáveis pela página: o CPF já vem mascarado, como na API antiga. A página lista só os atuais. */
export function responsaveisDaPagina(p: PaginaDoContrato): ContratosGovResponsavelRecord[] {
  return p.responsaveis.map((r, i) => ({
    id: `${p.id}-${i + 1}`,
    contrato_id: p.id,
    usuario: r.nome ? `${r.cpfMascarado ?? ''} - ${r.nome}`.replace(/^ - /, '') : null,
    funcao_id: r.tipo,
    portaria: null,
    situacao: 'Ativo',
    data_inicio: null,
    data_fim: null
  }));
}

export function garantiasDaPagina(p: PaginaDoContrato): ContratosGovGarantiaRecord[] {
  return p.garantias.map((g, i) => ({
    id: `${p.id}-${i + 1}`,
    contrato_id: p.id,
    tipo: g.tipo,
    valor: reaisComoTexto(g.valor),
    vencimento: g.vencimento
  }));
}

/**
 * Contrato pelo número, nas unidades candidatas (a de origem primeiro). Null se não acha ou se há mais de um
 * com o mesmo número (não adivinha). Lança se a fonte falhar.
 */
export async function contratoPeloNumero(numero: string, ano: string | number | null | undefined, unidades: string[]): Promise<Record<string, unknown> | null> {
  const numeroBusca = numeroParaBusca(numero, ano);
  if (!numeroBusca) return null;
  for (const unidade of unidades) {
    const ids = await buscarIdsDoContrato(unidade, numeroBusca);
    if (ids.length > 1) return null;
    if (ids.length === 1) return contratoNoFormatoDaApi(await lerPaginaDoContrato(ids[0]));
  }
  return null;
}
