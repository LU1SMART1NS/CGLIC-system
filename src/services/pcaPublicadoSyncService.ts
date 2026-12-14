/**
 * PCA publicado (recurso 'pca_publicado', UASG 000000, migration 341; plano do módulo, seção 7.2).
 *
 * Uma vez por dia (e pelo botão da gestora de PCA), o servidor lê nos dados abertos do Compras.gov.br
 * (/modulo-pgc/1_consultarPgcDetalhe) o PCA publicado das UASGs da CGLIC, no ano corrente e no seguinte, pelos dois
 * CNPJs: o do Ministério e o da própria SENASP. Medição de 14/12/2026: o PCA 2027 da UASG 200331 só sai pelo CNPJ da
 * SENASP; o PCA 2026 saiu pelos dois.
 *
 * A fonte repete cada item (1.363 linhas para 680 itens no PCA 2027), às vezes com datas de atualização diferentes:
 * fica a versão mais recente de cada numeroItemPncp. A gravação (gravar_pca_publicado) registra os itens incluídos e
 * alterados desde a leitura anterior e marca os que sumiram, sem apagar.
 *
 * O endpoint 3 (agregação) não é usado como gatilho: a data dele não acompanhou itens atualizados um mês depois.
 * A leitura inteira custa cerca de 15 consultas.
 */
import { supabase } from './supabaseClient';
import { UASGS_CGLIC } from '../config/unidadesGestoras';
import { executarComReserva, mensagemDeErro, UASG_TODAS, type ResultadoSincronizacao } from './sincronizacaoFontesService';
import { pedirJson } from './reajusteAtasSyncService';

export const RECURSO_PCA_PUBLICADO = 'pca_publicado' as const;
export const FONTE_PCA_PUBLICADO = 'Compras.gov.br (PCA publicado)';
/** Tempo máximo lendo a fonte numa execução (a Edge Function tem 150 s). */
export const ORCAMENTO_PCA_PUBLICADO_MS = 90_000;
/** Agendamento diário (migration 341); a trava do banco aceita no mínimo 1 hora. */
const VALIDADE_PCA_PUBLICADO = '1 hour';
const URL_DETALHE = '/api-arp/modulo-pgc/1_consultarPgcDetalhe';
const TAMANHO_PAGINA = 500;
const MAX_PAGINAS = 60;
const PAUSA_ENTRE_PEDIDOS_MS = 300;
/** Uma leitura (órgão, ano e UASG) só começa com pelo menos isto de tempo. */
const TEMPO_MINIMO_POR_LEITURA_MS = 10_000;

/** CNPJs pelos quais o PCA da SENASP é publicado. */
export const CNPJS_DO_PCA = [
  { cnpj: '00394494000136', nome: 'Ministério' },
  { cnpj: '00394494000560', nome: 'SENASP' }
] as const;

/** Item como vem da fonte (só os campos usados). */
export interface ItemDaFontePca {
  numeroItemPncp: number | null;
  numeroArtefato: number | null;
  anoArtefato: number | null;
  tituloProjetoCompra?: string | null;
  codigoCategoriaArtefato?: number | null;
  ordemDfd?: number | null;
  descricaoObjetoDfd?: string | null;
  nivelPrioridadeDfd?: number | null;
  codigoAreaDfd?: string | null;
  dataPrevistaFormalizacaoDemanda?: string | null;
  tipoItem?: string | null;
  codigoItemCatalogo?: string | null;
  codigoPdmMaterial?: number | null;
  nomePdmMaterial?: string | null;
  codigoClasseMaterial?: number | null;
  nomeClasseMaterial?: string | null;
  codigoClasseServico?: number | null;
  nomeClasseServico?: string | null;
  descricaoItemCatalogo?: string | null;
  nomeUnidadeFornecimento?: string | null;
  siglaUnidadeFornecimento?: string | null;
  quantidadeItem?: number | null;
  valorUnitarioItem?: number | null;
  valorTotalItem?: number | null;
  dataInicioProcessoCompra?: string | null;
  dataFimProcessoCompra?: string | null;
  statusContratacaoExecucao?: number | null;
  dataHoraPublicacaoPncp?: string | null;
  dataHoraAtualizacaoItem?: string | null;
  dataHoraAtualizacaoDfd?: string | null;
  dataHoraAtualizacaoProjetoCompra?: string | null;
}

interface PaginaDaFonte {
  resultado?: ItemDaFontePca[] | null;
  totalRegistros?: number;
  paginasRestantes?: number;
}

/** Item como vai para gravar_pca_publicado. */
export interface ItemPublicadoParaGravar {
  numero_item_pncp: number;
  numero_contratacao: string;
  titulo_contratacao: string | null;
  categoria: number | null;
  ordem_dfd: number | null;
  objeto_dfd: string | null;
  prioridade_dfd: number | null;
  area_codigo: string | null;
  data_formalizacao: string | null;
  tipo_item: string | null;
  codigo_item: string | null;
  codigo_pdm: number | null;
  nome_pdm: string | null;
  codigo_classe: number | null;
  nome_classe: string | null;
  descricao_item: string | null;
  unidade: string | null;
  quantidade: number | null;
  valor_unitario: number | null;
  valor_total: number | null;
  data_inicio: string | null;
  data_fim: string | null;
  situacao_execucao: number | null;
  publicado_em: string | null;
  atualizado_item_em: string | null;
  atualizado_dfd_em: string | null;
  atualizado_contratacao_em: string | null;
}

export interface LeituraDoPublicado {
  orgao: string;
  ano_pca: number;
  uasg: string;
  itens: ItemPublicadoParaGravar[];
}

export interface ResumoDaGravacao {
  itens: number;
  incluidos: number;
  alterados: number;
  ausentes: number;
}

export interface BancoDoPcaPublicado {
  gravar(leitura: LeituraDoPublicado): Promise<ResumoDaGravacao>;
}

export interface OpcoesPcaPublicado {
  forcar?: boolean;
  orcamentoMs?: number;
  fetcher?: typeof fetch;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
  /** Teste (dry): o banco simulado no lugar do de verdade. */
  banco?: BancoDoPcaPublicado;
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** "2026-11-13T00:00:00" → "2026-11-13". */
const dia = (v: unknown): string | null => {
  const t = texto(v);
  return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
};
/** A fonte manda a hora de Brasília sem fuso. */
const hora = (v: unknown): string | null => {
  const t = texto(v);
  if (!t || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) return null;
  return /([zZ]|[+-]\d{2}:\d{2})$/.test(t) ? t : `${t}-03:00`;
};

/** Ano corrente em Brasília e o seguinte. */
export function anosDoPcaLidos(agoraMs: number): number[] {
  const ano = new Date(agoraMs - 3 * 3600_000).getUTCFullYear();
  return [ano, ano + 1];
}

export function itemParaGravar(i: ItemDaFontePca): ItemPublicadoParaGravar | null {
  const n = numero(i.numeroItemPncp);
  const nc = numero(i.numeroArtefato);
  const ac = numero(i.anoArtefato);
  if (n === null || nc === null || ac === null) return null;
  const tipo = texto(i.tipoItem);
  return {
    numero_item_pncp: n,
    numero_contratacao: `${nc}/${ac}`,
    titulo_contratacao: texto(i.tituloProjetoCompra),
    categoria: numero(i.codigoCategoriaArtefato),
    ordem_dfd: numero(i.ordemDfd),
    objeto_dfd: texto(i.descricaoObjetoDfd),
    prioridade_dfd: numero(i.nivelPrioridadeDfd),
    area_codigo: texto(i.codigoAreaDfd),
    data_formalizacao: dia(i.dataPrevistaFormalizacaoDemanda),
    tipo_item: tipo === 'M' || tipo === 'S' ? tipo : null,
    codigo_item: texto(i.codigoItemCatalogo),
    codigo_pdm: numero(i.codigoPdmMaterial),
    nome_pdm: texto(i.nomePdmMaterial),
    codigo_classe: numero(i.codigoClasseMaterial) ?? numero(i.codigoClasseServico),
    nome_classe: texto(i.nomeClasseMaterial) ?? texto(i.nomeClasseServico),
    descricao_item: texto(i.descricaoItemCatalogo),
    unidade: texto(i.siglaUnidadeFornecimento) ?? texto(i.nomeUnidadeFornecimento),
    quantidade: numero(i.quantidadeItem),
    valor_unitario: numero(i.valorUnitarioItem),
    valor_total: numero(i.valorTotalItem),
    data_inicio: dia(i.dataInicioProcessoCompra),
    data_fim: dia(i.dataFimProcessoCompra),
    situacao_execucao: numero(i.statusContratacaoExecucao),
    publicado_em: hora(i.dataHoraPublicacaoPncp),
    atualizado_item_em: hora(i.dataHoraAtualizacaoItem),
    atualizado_dfd_em: hora(i.dataHoraAtualizacaoDfd),
    atualizado_contratacao_em: hora(i.dataHoraAtualizacaoProjetoCompra)
  };
}

/** A fonte repete itens: fica a versão de atualização mais recente de cada numeroItemPncp (empate: a última). */
export function deduplicar(itens: ItemPublicadoParaGravar[]): ItemPublicadoParaGravar[] {
  const porNumero = new Map<number, ItemPublicadoParaGravar>();
  for (const i of itens) {
    const atual = porNumero.get(i.numero_item_pncp);
    if (!atual || (i.atualizado_item_em ?? '') >= (atual.atualizado_item_em ?? '')) porNumero.set(i.numero_item_pncp, i);
  }
  return [...porNumero.values()].sort((a, b) => a.numero_item_pncp - b.numero_item_pncp);
}

/** Lê todas as páginas de um órgão, ano e UASG. Lança erro se a leitura não terminar (nada é gravado pela metade). */
export async function lerPublicado(
  cnpj: string,
  ano: number,
  uasg: string,
  ctx: { fetcher: typeof fetch; esperar: (ms: number) => Promise<void> }
): Promise<{ linhas: number; itens: ItemPublicadoParaGravar[] }> {
  const lidos: ItemPublicadoParaGravar[] = [];
  let linhas = 0;
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    if (pagina > 1) await ctx.esperar(PAUSA_ENTRE_PEDIDOS_MS);
    const url = `${URL_DETALHE}?pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}&orgao=${cnpj}&anoPcaProjetoCompra=${ano}&codigoUasg=${uasg}`;
    const p = await pedirJson<PaginaDaFonte>(url, ctx.fetcher, ctx.esperar);
    const resultado = Array.isArray(p?.resultado) ? p.resultado : [];
    linhas += resultado.length;
    for (const r of resultado) {
      const item = itemParaGravar(r);
      if (item) lidos.push(item);
    }
    if (!p || !(Number(p.paginasRestantes) > 0)) return { linhas, itens: deduplicar(lidos) };
  }
  throw new Error(`PCA ${ano} da UASG ${uasg} passou de ${MAX_PAGINAS} páginas.`);
}

const bancoDeVerdade: BancoDoPcaPublicado = {
  async gravar(leitura) {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { data, error } = await supabase.rpc('gravar_pca_publicado', { p_payload: leitura });
    if (error) throw new Error(mensagemDeErro(error));
    const r = (data ?? {}) as Partial<ResumoDaGravacao>;
    return { itens: Number(r.itens) || 0, incluidos: Number(r.incluidos) || 0, alterados: Number(r.alterados) || 0, ausentes: Number(r.ausentes) || 0 };
  }
};

interface LeituraFeita extends ResumoDaGravacao {
  orgao: string;
  ano: number;
  uasg: string;
  linhas: number;
}

async function processar(opts: OpcoesPcaPublicado): Promise<{ feitas: LeituraFeita[]; pendentes: number; falhas: string[] }> {
  const fetcher = opts.fetcher ?? fetch;
  const esperar = opts.esperar ?? dormir;
  const agora = opts.agora ?? (() => Date.now());
  const inicio = agora();
  const restaMs = () => (opts.orcamentoMs ?? ORCAMENTO_PCA_PUBLICADO_MS) - (agora() - inicio);
  const banco = opts.banco ?? bancoDeVerdade;
  const c = { feitas: [] as LeituraFeita[], pendentes: 0, falhas: [] as string[] };
  for (const { cnpj, nome } of CNPJS_DO_PCA) {
    for (const ano of anosDoPcaLidos(inicio)) {
      for (const uasg of UASGS_CGLIC) {
        if (restaMs() < TEMPO_MINIMO_POR_LEITURA_MS) {
          c.pendentes++;
          continue;
        }
        try {
          const lida = await lerPublicado(cnpj, ano, uasg, { fetcher, esperar });
          const r = await banco.gravar({ orgao: cnpj, ano_pca: ano, uasg, itens: lida.itens });
          c.feitas.push({ orgao: cnpj, ano, uasg, linhas: lida.linhas, ...r });
        } catch (err) {
          c.falhas.push(`${nome} ${ano} ${uasg}: ${mensagemDeErro(err)}`);
        }
      }
    }
  }
  return c;
}

const nomeDoCnpj = (cnpj: string) => CNPJS_DO_PCA.find((c) => c.cnpj === cnpj)?.nome ?? cnpj;

export function mensagemDoPublicado(c: { feitas: LeituraFeita[]; pendentes: number; falhas: string[] }): string {
  const comItens = c.feitas.filter((f) => f.itens > 0);
  const partes = comItens.map((f) =>
    `PCA ${f.ano} ${f.uasg} (${nomeDoCnpj(f.orgao)}): ${f.itens} itens` +
    (f.incluidos || f.alterados || f.ausentes ? ` (${f.incluidos} incluídos, ${f.alterados} alterados, ${f.ausentes} sumiram)` : '')
  );
  return (
    `${c.feitas.length} leitura(s); ` + (partes.length ? partes.join('; ') : 'nenhum item publicado') +
    (c.pendentes ? `; ${c.pendentes} para a próxima execução` : '') +
    (c.falhas.length ? `; falhas: ${c.falhas.join('; ')}` : '')
  ).slice(0, 1000);
}

export async function sincronizarPcaPublicado(opts: OpcoesPcaPublicado = {}): Promise<ResultadoSincronizacao> {
  return executarComReserva(RECURSO_PCA_PUBLICADO, UASG_TODAS, { forcar: opts.forcar, validade: VALIDADE_PCA_PUBLICADO }, async () => {
    const c = await processar(opts);
    if (!c.feitas.length && c.falhas.length) {
      return { status: 'ERRO' as const, erro: mensagemDoPublicado(c) };
    }
    return {
      status: c.falhas.length || c.pendentes ? 'PARCIAL' : 'SUCESSO',
      total: c.feitas.reduce((s, f) => s + f.itens, 0),
      fontesComFalha: c.falhas.length ? [FONTE_PCA_PUBLICADO] : [],
      mensagem: mensagemDoPublicado(c)
    };
  });
}

/** Teste sem gravar (dry): lê a fonte e conta, sem chamar o banco. */
export async function testarPcaPublicado(opts: OpcoesPcaPublicado = {}): Promise<Record<string, unknown>> {
  const banco: BancoDoPcaPublicado = { gravar: async (l) => ({ itens: l.itens.length, incluidos: 0, alterados: 0, ausentes: 0 }) };
  const c = await processar({ ...opts, banco });
  return {
    leituras: c.feitas.map((f) => ({ orgao: f.orgao, ano: f.ano, uasg: f.uasg, linhas: f.linhas, itens: f.itens })),
    pendentes: c.pendentes,
    falhas: c.falhas
  };
}
