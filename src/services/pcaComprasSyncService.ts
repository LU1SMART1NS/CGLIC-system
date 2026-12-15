/**
 * Compras da UASG para a Q11 (recurso 'pca_compras', UASG 000000, migration 347; plano do módulo, entrega 6b).
 *
 * Uma vez por dia (e pelo botão da gestora de PCA), o servidor lê nos dados abertos do Compras.gov.br
 * (/modulo-contratacoes/1_consultarContratacoes_PNCP_14133) as compras publicadas no PNCP pelas UASGs da CGLIC no ano
 * corrente e no anterior. A fonte não traz campo que ligue a compra ao PCA (lacuna 7): a gestora liga cada compra a
 * uma contratação do PCA, ou a marca como fora do PCA, em Execução.
 *
 * A consulta exige a modalidade (sem ela, 404): são lidas as 14, cada uma em menos de 1 s (medição de 14/12/2026).
 * Em 2025 a 200331 publicou 31 pregões, 6 dispensas e 6 inexigibilidades; em 2026, 14 compras. A fonte responde 429
 * depois de umas 28 consultas seguidas: há uma pausa de 2 s entre as consultas, e a leitura de um ano custa 28 (cerca
 * de 1 minuto).
 * Um ano e UASG só é gravado com as 14 modalidades lidas (nada pela metade).
 */
import { supabase } from './supabaseClient';
import { UASGS_CGLIC } from '../config/unidadesGestoras';
import { executarComReserva, mensagemDeErro, UASG_TODAS, type ResultadoSincronizacao } from './sincronizacaoFontesService';
import { pedirJson } from './reajusteAtasSyncService';

export const RECURSO_PCA_COMPRAS = 'pca_compras' as const;
export const FONTE_PCA_COMPRAS = 'Compras.gov.br (compras da Lei 14.133)';
/** Tempo máximo lendo a fonte numa execução (a Edge Function tem 150 s). */
export const ORCAMENTO_PCA_COMPRAS_MS = 90_000;
/** Agendamento diário (migration 347); a trava do banco aceita no mínimo 1 hora. */
const VALIDADE_PCA_COMPRAS = '1 hour';
const URL_COMPRAS = '/api-arp/modulo-contratacoes/1_consultarContratacoes_PNCP_14133';
const TAMANHO_PAGINA = 500;
const MAX_PAGINAS = 20;
const PAUSA_ENTRE_PEDIDOS_MS = 2_000;
/** Códigos de modalidade da consulta (1 a 14; a fonte não lista os válidos). */
export const MODALIDADES = Array.from({ length: 14 }, (_, i) => i + 1);
/** Um ano e UASG só começa com pelo menos isto de tempo (14 consultas com a pausa). */
const TEMPO_MINIMO_POR_LEITURA_MS = 32_000;
/** Até este mês (março) a leitura inclui o ano anterior. */
const ULTIMO_MES_COM_ANO_ANTERIOR = 3;

/** Compra como vem da fonte (só os campos usados). */
export interface CompraDaFonte {
  idCompra?: string | null;
  numeroControlePNCP?: string | null;
  anoCompraPncp?: number | null;
  numeroCompra?: string | null;
  codigoModalidade?: number | null;
  modalidadeNome?: string | null;
  amparoLegalNome?: string | null;
  processo?: string | null;
  objetoCompra?: string | null;
  srp?: boolean | null;
  valorTotalEstimado?: number | null;
  valorTotalHomologado?: number | null;
  existeResultado?: boolean | null;
  situacaoCompraNomePncp?: string | null;
  dataPublicacaoPncp?: string | null;
  contratacaoExcluida?: boolean | null;
}

interface PaginaDaFonte {
  resultado?: CompraDaFonte[] | null;
  paginasRestantes?: number;
}

/** Compra como vai para gravar_pca_compras. */
export interface CompraParaGravar {
  id_compra: string;
  numero_compra: string | null;
  ano_compra: number | null;
  modalidade_codigo: number | null;
  modalidade: string | null;
  amparo_legal: string | null;
  processo: string | null;
  objeto: string | null;
  srp: boolean | null;
  valor_estimado: number | null;
  valor_homologado: number | null;
  existe_resultado: boolean | null;
  situacao: string | null;
  numero_controle_pncp: string | null;
  publicada_em: string | null;
  excluida: boolean;
}

export interface ResumoDasCompras {
  compras: number;
  novas: number;
}

export interface BancoDasCompras {
  gravar(leitura: { uasg: string; ano: number; compras: CompraParaGravar[] }): Promise<ResumoDasCompras>;
}

export interface OpcoesPcaCompras {
  forcar?: boolean;
  orcamentoMs?: number;
  fetcher?: typeof fetch;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
  banco?: BancoDasCompras;
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const logico = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

/** Ano corrente em Brasília, primeiro; de janeiro a março, também o anterior. */
export function anosDasCompras(agoraMs: number): number[] {
  const brasilia = new Date(agoraMs - 3 * 3600_000);
  const ano = brasilia.getUTCFullYear();
  return brasilia.getUTCMonth() + 1 <= ULTIMO_MES_COM_ANO_ANTERIOR ? [ano, ano - 1] : [ano];
}

/**
 * Ordem das leituras de UASG e ano. Uma execução só cabe duas leituras (cerca de 35 s cada no orçamento de 90 s): com
 * o ano anterior (janeiro a março) são quatro, e a ordem fixa deixaria o ano anterior pendente todos os dias. A ordem
 * começa duas posições adiante a cada dia, então o agendamento diário cobre todas em dois dias.
 */
export function leiturasDoDia(agoraMs: number): { ano: number; uasg: string }[] {
  const todas = anosDasCompras(agoraMs).flatMap((ano) => UASGS_CGLIC.map((uasg) => ({ ano, uasg })));
  const dia = Math.floor((agoraMs - 3 * 3600_000) / 86_400_000);
  const inicio = (dia * 2) % todas.length;
  return [...todas.slice(inicio), ...todas.slice(0, inicio)];
}

export function compraParaGravar(c: CompraDaFonte): CompraParaGravar | null {
  const id = texto(c.idCompra);
  if (!id) return null;
  const publicada = texto(c.dataPublicacaoPncp);
  return {
    id_compra: id,
    numero_compra: texto(c.numeroCompra),
    ano_compra: numero(c.anoCompraPncp),
    modalidade_codigo: numero(c.codigoModalidade),
    modalidade: texto(c.modalidadeNome),
    amparo_legal: texto(c.amparoLegalNome),
    processo: texto(c.processo),
    objeto: texto(c.objetoCompra),
    srp: logico(c.srp),
    valor_estimado: numero(c.valorTotalEstimado),
    valor_homologado: numero(c.valorTotalHomologado),
    existe_resultado: logico(c.existeResultado),
    situacao: texto(c.situacaoCompraNomePncp),
    numero_controle_pncp: texto(c.numeroControlePNCP),
    publicada_em: publicada && /^\d{4}-\d{2}-\d{2}/.test(publicada) ? publicada.slice(0, 10) : null,
    excluida: c.contratacaoExcluida === true
  };
}

/** Lê as 14 modalidades de uma UASG e ano. Lança erro se alguma não terminar (nada é gravado pela metade). */
export async function lerCompras(
  uasg: string,
  ano: number,
  ctx: { fetcher: typeof fetch; esperar: (ms: number) => Promise<void> }
): Promise<CompraParaGravar[]> {
  const porId = new Map<string, CompraParaGravar>();
  let consultas = 0;
  for (const modalidade of MODALIDADES) {
    for (let pagina = 1; ; pagina++) {
      if (pagina > MAX_PAGINAS) throw new Error(`Compras de ${ano} da UASG ${uasg} (modalidade ${modalidade}) passaram de ${MAX_PAGINAS} páginas.`);
      if (consultas++ > 0) await ctx.esperar(PAUSA_ENTRE_PEDIDOS_MS);
      const url = `${URL_COMPRAS}?pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}&unidadeOrgaoCodigoUnidade=${uasg}` +
        `&dataPublicacaoPncpInicial=${ano}-01-01&dataPublicacaoPncpFinal=${ano}-12-31&codigoModalidade=${modalidade}`;
      const p = await pedirJson<PaginaDaFonte>(url, ctx.fetcher, ctx.esperar);
      for (const r of Array.isArray(p?.resultado) ? p.resultado : []) {
        const c = compraParaGravar(r);
        if (c) porId.set(c.id_compra, c);
      }
      if (!p || !(Number(p.paginasRestantes) > 0)) break;
    }
  }
  return [...porId.values()].sort((a, b) => a.id_compra.localeCompare(b.id_compra));
}

const bancoDeVerdade: BancoDasCompras = {
  async gravar(leitura) {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { data, error } = await supabase.rpc('gravar_pca_compras', { p_payload: leitura });
    if (error) throw new Error(mensagemDeErro(error));
    const r = (data ?? {}) as Partial<ResumoDasCompras>;
    return { compras: Number(r.compras) || 0, novas: Number(r.novas) || 0 };
  }
};

interface LeituraFeita extends ResumoDasCompras {
  uasg: string;
  ano: number;
}

async function processar(opts: OpcoesPcaCompras): Promise<{ feitas: LeituraFeita[]; pendentes: number; falhas: string[] }> {
  const fetcher = opts.fetcher ?? fetch;
  const esperar = opts.esperar ?? dormir;
  const agora = opts.agora ?? (() => Date.now());
  const inicio = agora();
  const restaMs = () => (opts.orcamentoMs ?? ORCAMENTO_PCA_COMPRAS_MS) - (agora() - inicio);
  const banco = opts.banco ?? bancoDeVerdade;
  const c = { feitas: [] as LeituraFeita[], pendentes: 0, falhas: [] as string[] };
  for (const { ano, uasg } of leiturasDoDia(inicio)) {
    if (restaMs() < TEMPO_MINIMO_POR_LEITURA_MS) {
      c.pendentes++;
      continue;
    }
    try {
      const compras = await lerCompras(uasg, ano, { fetcher, esperar });
      const r = await banco.gravar({ uasg, ano, compras });
      c.feitas.push({ uasg, ano, ...r });
    } catch (err) {
      c.falhas.push(`${ano} ${uasg}: ${mensagemDeErro(err)}`);
    }
  }
  return c;
}

export function mensagemDasCompras(c: { feitas: LeituraFeita[]; pendentes: number; falhas: string[] }): string {
  const partes = c.feitas.map((f) => `${f.uasg} ${f.ano}: ${f.compras} compras${f.novas ? ` (${f.novas} novas)` : ''}`);
  return (
    `${c.feitas.length} leitura(s); ` + (partes.length ? partes.join('; ') : 'nenhuma compra lida') +
    (c.pendentes ? `; ${c.pendentes} para a próxima execução` : '') +
    (c.falhas.length ? `; falhas: ${c.falhas.join('; ')}` : '')
  ).slice(0, 1000);
}

export async function sincronizarPcaCompras(opts: OpcoesPcaCompras = {}): Promise<ResultadoSincronizacao> {
  return executarComReserva(RECURSO_PCA_COMPRAS, UASG_TODAS, { forcar: opts.forcar, validade: VALIDADE_PCA_COMPRAS }, async () => {
    const c = await processar(opts);
    if (!c.feitas.length && c.falhas.length) {
      return { status: 'ERRO' as const, erro: mensagemDasCompras(c) };
    }
    return {
      status: c.falhas.length || c.pendentes ? 'PARCIAL' : 'SUCESSO',
      total: c.feitas.reduce((s, f) => s + f.compras, 0),
      fontesComFalha: c.falhas.length ? [FONTE_PCA_COMPRAS] : [],
      mensagem: mensagemDasCompras(c)
    };
  });
}

/** Teste sem gravar (dry): lê a fonte e conta, sem chamar o banco. */
export async function testarPcaCompras(opts: OpcoesPcaCompras = {}): Promise<Record<string, unknown>> {
  const banco: BancoDasCompras = { gravar: async (l) => ({ compras: l.compras.length, novas: 0 }) };
  const c = await processar({ ...opts, banco });
  return { leituras: c.feitas.map((f) => ({ uasg: f.uasg, ano: f.ano, compras: f.compras })), pendentes: c.pendentes, falhas: c.falhas };
}
