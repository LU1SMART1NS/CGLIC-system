/**
 * Preço de referência do PCA para a Q10 (recurso 'pca_precos', UASG 000000, migration 348; plano do módulo, entrega 6c).
 *
 * Para cada classe dos itens com código das UASGs da CGLIC no PCA do ano corrente e do seguinte, o servidor lê nos dados
 * abertos (/modulo-pgc/2_consultarPgcDetalheCatalogo) os itens da mesma classe no PCA de todos os órgãos, tira as linhas
 * das UASGs da CGLIC e grava, por código do item, a mediana, o mínimo e o máximo do valor unitário e quantas UASGs.
 *
 * Medição de 14/12/2026 (PCA 2027 da 200331): 145 classes, de 2 a 11 s por consulta, cerca de 6 minutos ao todo, sem
 * 429. Cada execução lê o que cabe em 90 s, as classes nunca lidas ou lidas há mais de 7 dias primeiro
 * (classes_para_precos_pca); o agendamento roda a cada 2 horas, e o ciclo inteiro fecha em menos de um dia.
 */
import { supabase } from './supabaseClient';
import { UASGS_CGLIC } from '../config/unidadesGestoras';
import { executarComReserva, mensagemDeErro, UASG_TODAS, type ResultadoSincronizacao } from './sincronizacaoFontesService';
import { pedirJson } from './reajusteAtasSyncService';
import { anosDoPcaLidos } from './pcaPublicadoSyncService';

export const RECURSO_PCA_PRECOS = 'pca_precos' as const;
export const FONTE_PCA_PRECOS = 'Compras.gov.br (PCA de outros órgãos)';
export const ORCAMENTO_PCA_PRECOS_MS = 90_000;
const VALIDADE_PCA_PRECOS = '1 hour';
const URL_CATALOGO = '/api-arp/modulo-pgc/2_consultarPgcDetalheCatalogo';
const TAMANHO_PAGINA = 500;
/** Classe com mais de 10 páginas (5.000 linhas) fica com a mediana das primeiras e completo = false. */
const MAX_PAGINAS = 10;
const PAUSA_ENTRE_PEDIDOS_MS = 300;
/** Uma classe só começa com pelo menos isto de tempo (a mais lenta medida: 11 s por página). */
const TEMPO_MINIMO_POR_CLASSE_MS = 15_000;

export interface ClasseParaLer {
  ano_pca: number;
  classificacao: 'MATERIAL' | 'SERVICO';
  codigo_classe: number;
}
/** Classe na fila, com os códigos de item da CGLIC nela (só esses são gravados). */
export interface ClasseNaFila extends ClasseParaLer {
  codigos: string[];
}

/** Linha da fonte (só os campos usados). */
export interface LinhaDoCatalogo {
  codigoUasg?: string | null;
  codigoItemCatalogo?: string | number | null;
  valorUnitarioItem?: number | null;
}

interface PaginaDaFonte {
  resultado?: LinhaDoCatalogo[] | null;
  paginasRestantes?: number;
}

export interface PrecoDoItem {
  codigo_item: string;
  mediana: number;
  minimo: number;
  maximo: number;
  orgaos: number;
  registros: number;
}

export interface BancoDosPrecos {
  classes(anos: number[]): Promise<ClasseNaFila[]>;
  gravar(leitura: ClasseParaLer & { registros: number; completo: boolean; precos: PrecoDoItem[] }): Promise<number>;
}

export interface OpcoesPcaPrecos {
  forcar?: boolean;
  orcamentoMs?: number;
  fetcher?: typeof fetch;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
  banco?: BancoDosPrecos;
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Preços por código do item, sem as UASGs da CGLIC e sem valor zerado; com `codigos`, só esses itens. */
export function precosDaClasse(linhas: LinhaDoCatalogo[], codigos?: string[]): PrecoDoItem[] {
  const so = codigos ? new Set(codigos) : null;
  const porItem = new Map<string, { valores: number[]; uasgs: Set<string> }>();
  for (const l of linhas) {
    const uasg = String(l.codigoUasg ?? '').trim();
    const codigo = String(l.codigoItemCatalogo ?? '').trim();
    const valor = typeof l.valorUnitarioItem === 'number' && Number.isFinite(l.valorUnitarioItem) ? l.valorUnitarioItem : 0;
    if (!uasg || !codigo || valor <= 0 || UASGS_CGLIC.includes(uasg) || (so && !so.has(codigo))) continue;
    const p = porItem.get(codigo) ?? { valores: [], uasgs: new Set<string>() };
    p.valores.push(valor);
    p.uasgs.add(uasg);
    porItem.set(codigo, p);
  }
  return [...porItem.entries()]
    .map(([codigo_item, p]) => ({
      codigo_item,
      mediana: Math.round(mediana(p.valores) * 10_000) / 10_000,
      minimo: Math.min(...p.valores),
      maximo: Math.max(...p.valores),
      orgaos: p.uasgs.size,
      registros: p.valores.length
    }))
    .sort((a, b) => a.codigo_item.localeCompare(b.codigo_item));
}

export async function lerClasse(
  c: ClasseParaLer,
  ctx: { fetcher: typeof fetch; esperar: (ms: number) => Promise<void> }
): Promise<{ linhas: LinhaDoCatalogo[]; completo: boolean }> {
  const tipo = c.classificacao === 'MATERIAL' ? 'Material' : 'Servico';
  const linhas: LinhaDoCatalogo[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    if (pagina > 1) await ctx.esperar(PAUSA_ENTRE_PEDIDOS_MS);
    const url = `${URL_CATALOGO}?pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}&anoPcaProjetoCompra=${c.ano_pca}&tipo=${tipo}&codigo=${c.codigo_classe}`;
    const p = await pedirJson<PaginaDaFonte>(url, ctx.fetcher, ctx.esperar);
    if (Array.isArray(p?.resultado)) linhas.push(...p.resultado);
    if (!p || !(Number(p.paginasRestantes) > 0)) return { linhas, completo: true };
  }
  return { linhas, completo: false };
}

const bancoDeVerdade: BancoDosPrecos = {
  async classes(anos) {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { data, error } = await supabase.rpc('classes_para_precos_pca', { p_anos: anos, p_uasgs: [...UASGS_CGLIC] });
    if (error) throw new Error(mensagemDeErro(error));
    return ((data ?? []) as any[]).map((r) => ({
      ano_pca: Number(r.ano_pca), classificacao: r.classificacao, codigo_classe: Number(r.codigo_classe),
      codigos: Array.isArray(r.codigos) ? r.codigos.map(String) : []
    }));
  },
  async gravar(leitura) {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { data, error } = await supabase.rpc('gravar_pca_precos', { p_payload: leitura });
    if (error) throw new Error(mensagemDeErro(error));
    return Number(data) || 0;
  }
};

interface Execucao {
  lidas: number;
  itens: number;
  pendentes: number;
  incompletas: number;
  falhas: string[];
}

async function processar(opts: OpcoesPcaPrecos): Promise<Execucao> {
  const fetcher = opts.fetcher ?? fetch;
  const esperar = opts.esperar ?? dormir;
  const agora = opts.agora ?? (() => Date.now());
  const inicio = agora();
  const restaMs = () => (opts.orcamentoMs ?? ORCAMENTO_PCA_PRECOS_MS) - (agora() - inicio);
  const banco = opts.banco ?? bancoDeVerdade;
  const fila = await banco.classes(anosDoPcaLidos(inicio));
  const e: Execucao = { lidas: 0, itens: 0, pendentes: 0, incompletas: 0, falhas: [] };
  for (const c of fila) {
    if (restaMs() < TEMPO_MINIMO_POR_CLASSE_MS) {
      e.pendentes++;
      continue;
    }
    try {
      const lida = await lerClasse(c, { fetcher, esperar });
      const precos = precosDaClasse(lida.linhas, c.codigos);
      const { ano_pca, classificacao, codigo_classe } = c;
      e.itens += await banco.gravar({ ano_pca, classificacao, codigo_classe, registros: lida.linhas.length, completo: lida.completo, precos });
      e.lidas++;
      if (!lida.completo) e.incompletas++;
    } catch (err) {
      e.falhas.push(`${c.classificacao.toLowerCase()} ${c.codigo_classe} (PCA ${c.ano_pca}): ${mensagemDeErro(err)}`);
    }
  }
  return e;
}

export function mensagemDosPrecos(e: Execucao): string {
  return (
    (e.lidas || e.falhas.length || e.pendentes
      ? `${e.lidas} classe(s) lida(s), ${e.itens} itens com preço de outros órgãos`
      : 'nenhuma classe vencida (todas lidas há menos de 7 dias)') +
    (e.incompletas ? `; ${e.incompletas} com mais de 5.000 linhas (mediana das primeiras)` : '') +
    (e.pendentes ? `; ${e.pendentes} para as próximas execuções` : '') +
    (e.falhas.length ? `; falhas: ${e.falhas.slice(0, 5).join('; ')}${e.falhas.length > 5 ? ` e mais ${e.falhas.length - 5}` : ''}` : '')
  ).slice(0, 1000);
}

export async function sincronizarPcaPrecos(opts: OpcoesPcaPrecos = {}): Promise<ResultadoSincronizacao> {
  return executarComReserva(RECURSO_PCA_PRECOS, UASG_TODAS, { forcar: opts.forcar, validade: VALIDADE_PCA_PRECOS }, async () => {
    const e = await processar(opts);
    if (!e.lidas && e.falhas.length) return { status: 'ERRO' as const, erro: mensagemDosPrecos(e) };
    return {
      status: e.falhas.length || e.pendentes ? 'PARCIAL' : 'SUCESSO',
      total: e.itens,
      fontesComFalha: e.falhas.length ? [FONTE_PCA_PRECOS] : [],
      mensagem: mensagemDosPrecos(e)
    };
  });
}

/** Teste sem gravar (dry): lê a fila do banco e a fonte, conta, e não grava. */
export async function testarPcaPrecos(opts: OpcoesPcaPrecos = {}): Promise<Record<string, unknown>> {
  const base = opts.banco ?? bancoDeVerdade;
  const banco: BancoDosPrecos = { classes: (anos) => base.classes(anos), gravar: async (l) => l.precos.length };
  const e = await processar({ ...opts, banco });
  return { ...e };
}
