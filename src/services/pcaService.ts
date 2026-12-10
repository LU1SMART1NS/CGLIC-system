import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';
import { lerTodasAsPaginas } from './lerTodasAsPaginas';
import type { CargaPca, ClassificacaoDoItem, NivelDoItem } from '../utils/pcaCsv';

/**
 * PCA (migration 333): carga do CSV exportado do PGC e Consulta DFD. O PCA nasce no PGC; aqui só se lê.
 */

function cliente() {
  if (!isSupabaseConfigured || !supabase) throw new Error('NETWORK_OR_CONFIG_ERROR: Supabase não está configurado');
  return supabase;
}

export interface ResultadoDaCargaPca {
  /** Só vem quando a carga foi gravada (na prévia é null). */
  cargaId: string | null;
  itens: number;
  dfds: number;
  contratacoes: number;
  incluidos: number;
  alterados: number;
  excluidos: number;
  /** DFDs com alguma mudança (no máximo 500). */
  dfdsAlterados: string[];
  /** Primeira carga deste PCA (ano e UASG): tudo entra como incluído. */
  primeiraCarga: boolean;
}

export interface ItemDoDfd {
  uasg: string;
  numeroDfd: string;
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
  anoPca: number;
  area: string;
  /** Unidade interna ligada à área do PGC (PCA › Áreas); null enquanto não ligada. */
  siglaArea: string | null;
  prioridade: string | null;
  dataConclusaoDfd: string | null;
  numeroContratacao: string | null;
  tituloContratacao: string | null;
  statusContratacao: string | null;
  situacaoExecucao: string | null;
  codigoClasse: string | null;
  nomeClasse: string | null;
  codigoPdm: string | null;
  nomePdm: string | null;
  codigoItem: string | null;
  descricao: string | null;
  unidade: string | null;
  valorUnitario: number | null;
  quantidade: number | null;
  valorTotal: number | null;
  nivel: NivelDoItem;
  carregadoEm: string;
}

export interface DfdDoPca {
  uasg: string;
  numeroDfd: string;
  dfdNumero: number;
  dfdAno: number;
  anoPca: number;
  area: string;
  siglaArea: string | null;
  prioridade: string | null;
  itens: number;
  itensGenericos: number;
  itensSemContratacao: number;
  contratacoes: number;
  valorTotal: number | null;
}

/** Área requisitante como vem do PGC, com a unidade interna ligada (pca_areas) ou sem ela. */
export interface AreaDoPca {
  areaPgc: string;
  sigla: string | null;
  definidoPorNome: string | null;
  definidoEm: string | null;
  dfds: number;
  itens: number;
  ultimoAnoPca: number;
}

export interface CargaRegistrada {
  id: string;
  anoPca: number;
  uasg: string;
  arquivo: string | null;
  itens: number;
  dfds: number;
  contratacoes: number;
  incluidos: number;
  alterados: number;
  excluidos: number;
  importadoPorNome: string | null;
  importadoEm: string;
}

/** Carga lida do CSV no formato da RPC importar_carga_pca. */
export function paraCargaDaRpc(carga: CargaPca, arquivo: string | null) {
  return {
    ano_pca: carga.anoPca,
    uasg: carga.uasg,
    arquivo,
    contratacoes: carga.contratacoes.map((c) => ({
      numero: c.numero,
      titulo: c.titulo,
      status: c.status,
      situacao_execucao: c.situacaoExecucao,
      categoria: c.categoria,
      inicio: c.inicio,
      conclusao: c.conclusao,
      prazo_dias: c.prazoDias
    })),
    itens: carga.itens.map((i) => ({
      numero_dfd: i.numeroDfd,
      classificacao: i.classificacao,
      numero_item: i.numeroItem,
      area: i.area,
      prioridade: i.prioridade,
      data_conclusao_dfd: i.dataConclusaoDfd,
      numero_contratacao: i.numeroContratacao,
      codigo_classe: i.codigoClasse,
      nome_classe: i.nomeClasse,
      codigo_pdm: i.codigoPdm,
      nome_pdm: i.nomePdm,
      codigo_item: i.codigoItem,
      descricao: i.descricao,
      unidade: i.unidade,
      valor_unitario: i.valorUnitario,
      quantidade: i.quantidade,
      valor_total: i.valorTotal,
      nivel: i.nivel
    }))
  };
}

const numeroOuNulo = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/* eslint-disable @typescript-eslint/no-explicit-any */
export function linhaParaResultado(d: any): ResultadoDaCargaPca {
  return {
    cargaId: d?.carga_id ?? null,
    itens: Number(d?.itens) || 0,
    dfds: Number(d?.dfds) || 0,
    contratacoes: Number(d?.contratacoes) || 0,
    incluidos: Number(d?.incluidos) || 0,
    alterados: Number(d?.alterados) || 0,
    excluidos: Number(d?.excluidos) || 0,
    dfdsAlterados: Array.isArray(d?.dfds_alterados) ? d.dfds_alterados.map(String) : [],
    primeiraCarga: Boolean(d?.primeira_carga)
  };
}

export function linhaParaItemDoDfd(r: any): ItemDoDfd {
  return {
    uasg: String(r.uasg),
    numeroDfd: String(r.numero_dfd),
    classificacao: r.classificacao,
    numeroItem: Number(r.numero_item),
    anoPca: Number(r.ano_pca),
    area: String(r.area ?? ''),
    siglaArea: r.sigla_area ?? null,
    prioridade: r.prioridade ?? null,
    dataConclusaoDfd: r.data_conclusao_dfd ?? null,
    numeroContratacao: r.numero_contratacao ?? null,
    tituloContratacao: r.titulo_contratacao ?? null,
    statusContratacao: r.status_contratacao ?? null,
    situacaoExecucao: r.situacao_execucao ?? null,
    codigoClasse: r.codigo_classe ?? null,
    nomeClasse: r.nome_classe ?? null,
    codigoPdm: r.codigo_pdm ?? null,
    nomePdm: r.nome_pdm ?? null,
    codigoItem: r.codigo_item ?? null,
    descricao: r.descricao ?? null,
    unidade: r.unidade ?? null,
    valorUnitario: numeroOuNulo(r.valor_unitario),
    quantidade: numeroOuNulo(r.quantidade),
    valorTotal: numeroOuNulo(r.valor_total),
    nivel: r.nivel,
    carregadoEm: String(r.carregado_em)
  };
}

function linhaParaDfd(r: any): DfdDoPca {
  return {
    uasg: String(r.uasg),
    numeroDfd: String(r.numero_dfd),
    dfdNumero: Number(r.dfd_numero),
    dfdAno: Number(r.dfd_ano),
    anoPca: Number(r.ano_pca),
    area: String(r.area ?? ''),
    siglaArea: r.sigla_area ?? null,
    prioridade: r.prioridade ?? null,
    itens: Number(r.itens) || 0,
    itensGenericos: Number(r.itens_genericos) || 0,
    itensSemContratacao: Number(r.itens_sem_contratacao) || 0,
    contratacoes: Number(r.contratacoes) || 0,
    valorTotal: numeroOuNulo(r.valor_total)
  };
}

function linhaParaArea(r: any): AreaDoPca {
  return {
    areaPgc: String(r.area_pgc),
    sigla: r.sigla ?? null,
    definidoPorNome: r.definido_por_nome ?? null,
    definidoEm: r.definido_em ?? null,
    dfds: Number(r.dfds) || 0,
    itens: Number(r.itens) || 0,
    ultimoAnoPca: Number(r.ultimo_ano_pca) || 0
  };
}

function linhaParaCarga(r: any): CargaRegistrada {
  return {
    id: String(r.id),
    anoPca: Number(r.ano_pca),
    uasg: String(r.uasg),
    arquivo: r.arquivo ?? null,
    itens: Number(r.itens) || 0,
    dfds: Number(r.dfds) || 0,
    contratacoes: Number(r.contratacoes) || 0,
    incluidos: Number(r.incluidos) || 0,
    alterados: Number(r.alterados) || 0,
    excluidos: Number(r.excluidos) || 0,
    importadoPorNome: r.importado_por_nome ?? null,
    importadoEm: String(r.importado_em)
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Com aplicar = false, só calcula o que a carga mudaria (prévia); com true, grava. */
export async function importarCargaPca(input: { carga: CargaPca; arquivo: string | null; aplicar: boolean }): Promise<ResultadoDaCargaPca> {
  const { data, error } = await cliente().rpc('importar_carga_pca', {
    p_carga: paraCargaDaRpc(input.carga, input.arquivo),
    p_aplicar: input.aplicar
  });
  if (error) throw mapPostgresErrorToAppError(error);
  return linhaParaResultado(data);
}

/** Itens de um DFD (UASG + nº/ano), em todos os PCAs carregados. */
export async function buscarItensDoDfd(uasg: string, numeroDfd: string): Promise<ItemDoDfd[]> {
  const { data, error } = await cliente()
    .from('v_pca_itens')
    .select('*')
    .eq('uasg', uasg)
    .eq('numero_dfd', numeroDfd)
    .order('classificacao', { ascending: true })
    .order('numero_item', { ascending: true });
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map(linhaParaItemDoDfd);
}

/** DFDs carregados da UASG, para escolher pela área. */
export async function listarDfdsDaUasg(uasg: string): Promise<DfdDoPca[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('v_pca_dfds')
      .select('*')
      .eq('uasg', uasg)
      .order('dfd_ano', { ascending: false })
      .order('dfd_numero', { ascending: false })
      .order('ano_pca', { ascending: false })
      .order('area', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaDfd);
}

/** Últimas cargas (todas as UASGs), da mais nova para a mais antiga. */
export async function listarCargasPca(limite = 20): Promise<CargaRegistrada[]> {
  const { data, error } = await cliente()
    .from('pca_cargas')
    .select('id, ano_pca, uasg, arquivo, itens, dfds, contratacoes, incluidos, alterados, excluidos, importado_por_nome, importado_em')
    .order('importado_em', { ascending: false })
    .limit(limite);
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map(linhaParaCarga);
}

/** Áreas requisitantes dos PCAs carregados, com a unidade interna ligada ou sem ela. */
export async function listarAreasPca(): Promise<AreaDoPca[]> {
  const { data, error } = await cliente().from('v_pca_areas').select('*').order('area_pgc', { ascending: true });
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map(linhaParaArea);
}

/** Liga a área do PGC a uma unidade interna ativa; sigla null desfaz a ligação. */
export async function definirAreaPca(input: { areaPgc: string; sigla: string | null }): Promise<void> {
  const { error } = await cliente().rpc('definir_area_pca', { p_area_pgc: input.areaPgc, p_sigla: input.sigla });
  if (error) throw mapPostgresErrorToAppError(error);
}
