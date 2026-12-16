/**
 * Pagamento das faturas sem NP pelo Portal da Transparência (migration 350; etapa 6 de
 * docs/estudos/contratos-gov-fontes-publicas.md).
 *
 * Desde 15/12/2026 as faturas vêm da busca pública do Contratos.gov.br, sem NP, e a OB que as pagou não é mais
 * achada pela NP no Tesouro. Aqui, para cada empenho dos contratos com fatura sem NP e sem pagamento:
 *   1. documentos ligados ao empenho no Portal (/despesas/documentos-relacionados, fase 1): os pagamentos (OB);
 *   2. documento de cada OB ainda não guardada (/despesas/documentos/{código}): data, valor, favorecido e observação;
 *   3. grava tudo em ordens_bancarias_portal (gravar_pagamentos_do_empenho_portal).
 * Quem liga a OB à fatura é o banco (recalcular_pagamento_faturas, migration 350): OB de empenho do contrato, emitida
 * até um ano depois da fatura, cuja observação cita o número da fatura.
 *
 * Fatos medidos em 15/12/2026:
 * - documentos-relacionados ignora o parâmetro de página e devolve a lista toda;
 * - o documento da OB não traz a NP, por isso a tabela é separada da de OBs do Tesouro;
 * - a situação da fatura no Contratos.gov.br não serve de filtro: faturas "Pendente" já tinham OB.
 *
 * Cada empenho é relido no máximo a cada RECONSULTA_EMPENHO_HORAS. Falha num empenho não grava nada dele: ele volta
 * na próxima execução. Chave recusada interrompe a execução.
 */
import { supabase } from './supabaseClient';
import { lerTodasAsPaginas } from './lerTodasAsPaginas';
import { ChaveRecusadaError, criarConsultorDoPortal, numeroBR, type ConsultorDoPortal } from './itensNotasSiafiSyncService';
import { mensagemDeErro } from './sincronizacaoFontesService';

export const FONTE_PAGAMENTO_PORTAL = 'Pagamentos das faturas (Portal da Transparência)';
export const RECONSULTA_EMPENHO_HORAS = 6;
/** A fatura é procurada por até um ano depois da emissão; a OB também tem de sair nesse prazo. */
export const JANELA_DA_FATURA_DIAS = 365;
/** Restos a pagar: a fatura de 2026 pode ser paga por empenho de 2024 (contrato 00079/2024). */
export const ANOS_DE_RESTOS_A_PAGAR = 2;
const GESTAO = '00001';
const FORMATO_NE = /^\d{4}NE\d{6}$/;
const FORMATO_UG = /^\d{6}$/;
const FORMATO_DOCUMENTO_OB = /^(\d{6})(\d{5})(\d{4}OB\d{6})$/;
/** Margem para gravar e recalcular depois do último empenho. */
const RESERVA_MS = 5_000;

export interface FaturaSemNp {
  id_fatura: number;
  contract_key: string;
  emissao: string;
}

export interface NotaDoContrato {
  contract_key: string;
  ug: string;
  numero: string;
}

export interface EmpenhoNaFila {
  ug: string;
  numero: string;
  /** Menor emissão das faturas que dependem deste empenho: OB anterior não interessa. */
  desde: string;
}

export interface PagamentoNoEmpenho {
  /** Código completo: UG + gestão + número (200331000012026OB160756). */
  codigo: string;
  data: string;
}

export interface OrdemDoPortal {
  ug: string;
  gestao: string;
  numero: string;
  emissao: string;
  valor: number;
  observacao: string | null;
  favorecido_documento: string | null;
  favorecido_nome: string | null;
  processo: string | null;
}

/** "09/11/2026" → "2026-11-09"; fora do formato → null. */
export function dataDoPortal(valor: unknown): string | null {
  const m = typeof valor === 'string' ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor.trim()) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Pagamentos (OB) entre os documentos ligados ao empenho. Liquidações, DF, DAR etc. ficam de fora. */
export function pagamentosDoEmpenho(lista: unknown): PagamentoNoEmpenho[] {
  if (!Array.isArray(lista)) throw new Error('O Portal não devolveu a lista de documentos do empenho.');
  const vistos = new Map<string, PagamentoNoEmpenho>();
  for (const d of lista as Array<Record<string, unknown>>) {
    if (d?.fase !== 'Pagamento') continue;
    const codigo = texto(d.documento);
    const data = dataDoPortal(d.data);
    if (!codigo || !data || !FORMATO_DOCUMENTO_OB.test(codigo)) continue;
    vistos.set(codigo, { codigo, data });
  }
  return [...vistos.values()];
}

/** Documento da OB no Portal → linha de ordens_bancarias_portal; null se faltar o essencial. */
export function ordemBancariaDoPortal(doc: unknown): OrdemDoPortal | null {
  if (!doc || typeof doc !== 'object') return null;
  const d = doc as Record<string, unknown>;
  const m = FORMATO_DOCUMENTO_OB.exec(texto(d.documento) ?? '');
  const emissao = dataDoPortal(d.data);
  const valor = numeroBR(d.valor);
  if (!m || !emissao || valor === null) return null;
  return {
    ug: m[1],
    gestao: m[2],
    numero: m[3],
    emissao,
    valor,
    observacao: texto(d.observacao),
    favorecido_documento: texto(d.codigoFavorecido),
    favorecido_nome: texto(d.nomeFavorecido),
    processo: texto(d.numeroProcesso)
  };
}

const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/**
 * Empenhos a consultar: os dos contratos com fatura sem NP e sem pagamento, de até ANOS_DE_RESTOS_A_PAGAR anos antes
 * da fatura mais antiga do contrato. Nunca consultados primeiro, depois do mais antigo; sem forçar, tira os lidos há
 * menos de RECONSULTA_EMPENHO_HORAS.
 */
export function filaDeEmpenhos(
  faturas: FaturaSemNp[],
  notas: NotaDoContrato[],
  consultas: Map<string, string>,
  ctx: { agora: number; forcar?: boolean }
): EmpenhoNaFila[] {
  const desdePorContrato = new Map<string, string>();
  for (const f of faturas) {
    const atual = desdePorContrato.get(f.contract_key);
    if (!atual || f.emissao < atual) desdePorContrato.set(f.contract_key, f.emissao);
  }
  const fila = new Map<string, EmpenhoNaFila>();
  for (const n of notas) {
    const desde = desdePorContrato.get(n.contract_key);
    if (!desde || !FORMATO_UG.test(n.ug) || !FORMATO_NE.test(n.numero)) continue;
    if (Number(n.numero.slice(0, 4)) < Number(desde.slice(0, 4)) - ANOS_DE_RESTOS_A_PAGAR) continue;
    const chave = `${n.ug}|${n.numero}`;
    const ja = fila.get(chave);
    if (!ja || desde < ja.desde) fila.set(chave, { ug: n.ug, numero: n.numero, desde });
  }
  const limite = ctx.agora - RECONSULTA_EMPENHO_HORAS * 3600_000;
  const quando = (e: EmpenhoNaFila) => {
    const t = consultas.get(`${e.ug}|${e.numero}`);
    return t ? Date.parse(t) : -Infinity;
  };
  return [...fila.values()]
    .filter((e) => ctx.forcar || quando(e) < limite)
    .sort((a, b) => quando(a) - quando(b) || b.numero.localeCompare(a.numero) || a.ug.localeCompare(b.ug));
}

// -----------------------------------------------------------------------------------------------------
// Banco
// -----------------------------------------------------------------------------------------------------

export interface DadosDoPagamentoPeloPortal {
  faturasSemNp(uasg: string, desde: string): Promise<FaturaSemNp[]>;
  notasDosContratos(contratos: string[]): Promise<NotaDoContrato[]>;
  consultas(): Promise<Map<string, string>>;
  obsConhecidas(codigos: string[]): Promise<Set<string>>;
  gravar(ug: string, numero: string, novas: OrdemDoPortal[], conhecidas: string[]): Promise<number>;
}

const EM_LOTES = 200;
const lotes = <T>(itens: T[]) => Array.from({ length: Math.ceil(itens.length / EM_LOTES) }, (_, i) => itens.slice(i * EM_LOTES, (i + 1) * EM_LOTES));

export const dadosDoBanco: DadosDoPagamentoPeloPortal = {
  async faturasSemNp(uasg, desde) {
    const linhas = await lerTodasAsPaginas<any>((de, ate) =>
      supabase!
        .from('v_contrato_faturas')
        .select('id_fatura, contract_key, emissao')
        .like('contract_key', `${uasg}-%`)
        .is('np', null)
        .eq('cancelada', false)
        .is('ordens_bancarias', null)
        .not('numero', 'is', null)
        .gte('emissao', desde)
        .order('id_fatura')
        .range(de, ate)
    );
    return linhas.filter((l) => l.emissao).map((l) => ({ id_fatura: Number(l.id_fatura), contract_key: String(l.contract_key), emissao: String(l.emissao) }));
  },
  async notasDosContratos(contratos) {
    const notas: NotaDoContrato[] = [];
    for (const lote of lotes(contratos)) {
      const { data, error } = await supabase!
        .from('contrato_empenhos')
        .select('contract_key, empenhos!inner(numero_oficial, uasg_emitente)')
        .in('contract_key', lote);
      if (error) throw error;
      for (const l of (data ?? []) as any[]) {
        const e = Array.isArray(l.empenhos) ? l.empenhos[0] : l.empenhos;
        if (e) notas.push({ contract_key: String(l.contract_key), ug: String(e.uasg_emitente ?? ''), numero: String(e.numero_oficial ?? '') });
      }
    }
    return notas;
  },
  async consultas() {
    const linhas = await lerTodasAsPaginas<any>((de, ate) =>
      supabase!.from('empenho_portal_consultas').select('ug, empenho, consultado_em').order('ug').order('empenho').range(de, ate)
    );
    return new Map(linhas.map((l) => [`${l.ug}|${l.empenho}`, String(l.consultado_em)]));
  },
  async obsConhecidas(codigos) {
    const conhecidas = new Set<string>();
    const porNumero = new Map<string, string[]>();
    for (const c of codigos) {
      const m = FORMATO_DOCUMENTO_OB.exec(c);
      if (m) porNumero.set(m[3], [...(porNumero.get(m[3]) ?? []), c]);
    }
    for (const lote of lotes([...porNumero.keys()])) {
      const { data, error } = await supabase!.from('ordens_bancarias_portal').select('ug, gestao, numero').in('numero', lote);
      if (error) throw error;
      for (const o of (data ?? []) as any[]) conhecidas.add(`${o.ug}${o.gestao}${o.numero}`);
    }
    return conhecidas;
  },
  async gravar(ug, numero, novas, conhecidas) {
    const { data, error } = await supabase!.rpc('gravar_pagamentos_do_empenho_portal', {
      p_ug: ug,
      p_empenho: numero,
      p_obs: novas,
      p_conhecidas: conhecidas
    });
    if (error) throw error;
    return Number(data ?? 0);
  }
};

/** Modo de teste (dry): quantas faturas esperam pagamento e quantos empenhos estão na fila, sem consultar o Portal. */
export async function contarPagamentoPeloPortal(
  uasg: string,
  opts: { agora?: number; dados?: DadosDoPagamentoPeloPortal } = {}
): Promise<{ faturasSemNp: number; contratos: number; empenhosNaFila: number }> {
  const agora = opts.agora ?? Date.now();
  const dados = opts.dados ?? dadosDoBanco;
  const faturas = await dados.faturasSemNp(uasg, somarDias(new Date(agora).toISOString().slice(0, 10), -JANELA_DA_FATURA_DIAS));
  const contratos = [...new Set(faturas.map((f) => f.contract_key))];
  if (contratos.length === 0) return { faturasSemNp: 0, contratos: 0, empenhosNaFila: 0 };
  const [notas, consultas] = await Promise.all([dados.notasDosContratos(contratos), dados.consultas()]);
  return { faturasSemNp: faturas.length, contratos: contratos.length, empenhosNaFila: filaDeEmpenhos(faturas, notas, consultas, { agora }).length };
}

// -----------------------------------------------------------------------------------------------------
// Execução
// -----------------------------------------------------------------------------------------------------

export interface OpcoesPagamentoPeloPortal {
  chave?: string;
  orcamentoMs?: number;
  forcar?: boolean;
  agora?: () => number;
  consultor?: ConsultorDoPortal;
  dados?: DadosDoPagamentoPeloPortal;
}

export interface ResultadoPagamentoPeloPortal {
  partes: string[];
  erros: string[];
  adiados: number;
  /** Empenhos lidos no Portal nesta execução. */
  lidos: number;
}

/**
 * Lê no Portal os pagamentos dos empenhos dos contratos da UG que têm fatura sem NP e sem pagamento. Não liga a OB à
 * fatura: isso fica com recalcular_pagamento_faturas, chamado por quem executa esta busca.
 */
export async function buscarPagamentosPeloPortal(uasg: string, opts: OpcoesPagamentoPeloPortal = {}): Promise<ResultadoPagamentoPeloPortal> {
  const agora = opts.agora ?? (() => Date.now());
  const inicio = agora();
  const dados = opts.dados ?? dadosDoBanco;
  if (!opts.chave && !opts.consultor) {
    return { partes: ['pagamento das faturas sem NP não consultado (falta a chave do Portal da Transparência)'], erros: [], adiados: 0, lidos: 0 };
  }
  const consultar = opts.consultor ?? criarConsultorDoPortal({ chave: opts.chave! });

  const hoje = new Date(inicio).toISOString().slice(0, 10);
  const faturas = await dados.faturasSemNp(uasg, somarDias(hoje, -JANELA_DA_FATURA_DIAS));
  if (faturas.length === 0) return { partes: ['nenhuma fatura sem NP à espera de pagamento'], erros: [], adiados: 0, lidos: 0 };
  const contratos = [...new Set(faturas.map((f) => f.contract_key))];
  const [notas, consultas] = await Promise.all([dados.notasDosContratos(contratos), dados.consultas()]);
  const fila = filaDeEmpenhos(faturas, notas, consultas, { agora: inicio, forcar: opts.forcar });

  let lidos = 0;
  let obsNovas = 0;
  const obsSemDados: string[] = [];
  const erros: string[] = [];
  for (const empenho of fila) {
    if (opts.orcamentoMs !== undefined && agora() - inicio > opts.orcamentoMs - RESERVA_MS) break;
    try {
      const pagamentos = pagamentosDoEmpenho(
        await consultar(`/documentos-relacionados?codigoDocumento=${empenho.ug}${GESTAO}${empenho.numero}&fase=1`)
      ).filter((p) => p.data >= empenho.desde);
      const conhecidas = pagamentos.length ? await dados.obsConhecidas(pagamentos.map((p) => p.codigo)) : new Set<string>();
      const novas: OrdemDoPortal[] = [];
      for (const p of pagamentos) {
        if (conhecidas.has(p.codigo)) continue;
        const ob = ordemBancariaDoPortal(await consultar(`/documentos/${p.codigo}`));
        // OB que o Portal devolve sem data ou valor (vista em 16/12/2026: 2026OB141431) fica de fora; o empenho
        // não trava por causa dela e ela é tentada de novo na próxima leitura do empenho.
        if (!ob) {
          obsSemDados.push(p.codigo.slice(11));
          continue;
        }
        novas.push(ob);
      }
      obsNovas += await dados.gravar(empenho.ug, empenho.numero, novas, [...conhecidas]);
      lidos++;
    } catch (err) {
      if (err instanceof ChaveRecusadaError) {
        erros.push(err.message);
        break;
      }
      erros.push(`${empenho.numero}: ${mensagemDeErro(err)}`);
    }
  }

  const tentados = lidos + erros.length;
  const adiados = Math.max(0, fila.length - tentados);
  const partes = [
    `${faturas.length} fatura(s) sem NP à espera de pagamento`,
    `${lidos} de ${fila.length} empenho(s) lidos no Portal`,
    `${obsNovas} OB(s) do Portal gravada(s)`
  ];
  if (obsSemDados.length) partes.push(`${obsSemDados.length} OB(s) sem data ou valor no Portal (ex.: ${obsSemDados[0]})`);
  return { partes, erros, adiados, lidos };
}
