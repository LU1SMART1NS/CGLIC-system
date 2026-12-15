import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';
import { lerTodasAsPaginas } from './lerTodasAsPaginas';
import type { CargaPca, ClassificacaoDoItem, NivelDoItem } from '../utils/pcaCsv';
import type { AtaDoItemPca, DevolucaoPca, PrecoDeReferencia } from '../utils/pcaDetector';
import type { ContratoDoItemPca } from '../utils/pcaInstrumentos';
import type { ComplexidadePca, ContratacaoDoPca, PlanejamentoDaContratacao } from '../utils/pcaConsolidacao';
import type { AlteracaoDoPublicado, ItemPublicado, LeituraDoPublicadoPca } from '../utils/pcaPublicado';
import type { AjusteDaExecucao, CompraDaUasg, SituacaoAjustavel, VinculoDaContratacao } from '../utils/pcaExecucao';

/**
 * PCA (migration 333): carga do CSV exportado do PGC e leitura dos DFDs. O PCA nasce no PGC; aqui só se lê.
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
  /** Unidade interna ligada à área do PGC (Ajustes › Áreas); null enquanto não ligada. */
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

/**
 * Últimas cargas, da mais nova para a mais antiga. Com `filtro`, só as daquela UASG e ano: a "última carga" de um PCA
 * não pode sair das 20 mais recentes de todas as UASGs, que outra UASG ou ano pode ocupar inteiras.
 */
export async function listarCargasPca(limite = 20, filtro?: { uasg: string; anoPca: number }): Promise<CargaRegistrada[]> {
  let consulta = cliente()
    .from('pca_cargas')
    .select('id, ano_pca, uasg, arquivo, itens, dfds, contratacoes, incluidos, alterados, excluidos, importado_por_nome, importado_em');
  if (filtro) consulta = consulta.eq('uasg', filtro.uasg).eq('ano_pca', filtro.anoPca);
  const { data, error } = await consulta
    .order('importado_em', { ascending: false })
    .order('id', { ascending: true })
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

// ---------------------------------------------------------------------------------------------------------------
// Entrega 2 (migration 338): triagem e devolução.

/** Todos os itens de um PCA (UASG + ano), para o detector. */
export async function listarItensDoPca(uasg: string, anoPca: number): Promise<ItemDoDfd[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('v_pca_itens')
      .select('*')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      .order('numero_dfd', { ascending: true })
      .order('classificacao', { ascending: true })
      .order('numero_item', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaItemDoDfd);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function linhaParaAtaDoItem(r: any): AtaDoItemPca {
  return {
    uasg: String(r.uasg),
    numeroDfd: String(r.numero_dfd),
    classificacao: r.classificacao,
    numeroItem: Number(r.numero_item),
    comparadoPor: r.comparado_por === 'PDM' ? 'PDM' : 'CODIGO',
    numeroAta: String(r.numero_ata),
    uasgAta: String(r.uasg_ata),
    numeroItemAta: String(r.numero_item_ata),
    saldoDisponivel: Number(r.saldo_disponivel) || 0,
    vigenciaFim: r.data_vigencia_final ?? null
  };
}

export function linhaParaContratoDoItem(r: any): ContratoDoItemPca {
  return {
    uasg: String(r.uasg),
    numeroDfd: String(r.numero_dfd),
    classificacao: r.classificacao,
    numeroItem: Number(r.numero_item),
    contractKey: String(r.contract_key),
    uasgContrato: String(r.uasg_contrato ?? ''),
    numeroContrato: String(r.numero_contrato ?? r.contract_key),
    fornecedor: r.fornecedor ?? null,
    numeroItemContrato: r.numero_item_contrato === null || r.numero_item_contrato === undefined ? null : Number(r.numero_item_contrato),
    vigenciaFim: r.data_vigencia_fim ?? null
  };
}

export function linhaParaDevolucao(r: any): DevolucaoPca {
  return {
    id: String(r.id),
    uasg: String(r.uasg),
    numeroDfd: String(r.numero_dfd),
    devolvidoEm: String(r.devolvido_em),
    prazoReenvio: r.prazo_reenvio ?? null,
    despacho: String(r.despacho ?? ''),
    achados: Array.isArray(r.achados) ? r.achados.map(String) : [],
    registradoPorNome: r.registrado_por_nome ?? null,
    registradoEm: String(r.registrado_em),
    reenviadoEm: r.reenviado_em ?? null
  };
}

export interface AlteracaoDoDfd {
  id: number;
  tipo: 'INCLUIDO' | 'ALTERADO' | 'EXCLUIDO';
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
  /** ALTERADO: { campo: { antes, depois } }; INCLUIDO e EXCLUIDO: a linha inteira. */
  campos: Record<string, unknown> | null;
  cargaEm: string;
  anoPca: number;
}

function linhaParaAlteracao(r: any): AlteracaoDoDfd {
  return {
    id: Number(r.id),
    tipo: r.tipo,
    classificacao: r.classificacao,
    numeroItem: Number(r.numero_item),
    campos: r.campos ?? null,
    cargaEm: String(r.pca_cargas?.importado_em ?? ''),
    anoPca: Number(r.pca_cargas?.ano_pca) || 0
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Itens do PCA com ata da SENASP vigente no ano do PCA e com saldo, de qualquer UASG (Q8 e Atas e contratos). */
export async function listarAtasDosItensPca(uasg: string, anoPca: number): Promise<AtaDoItemPca[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('v_pca_itens_com_ata')
      .select('*')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      // Ordem única (a página seguinte não repete nem pula linha): item do PCA inteiro e ata com a UASG.
      .order('numero_dfd', { ascending: true })
      .order('classificacao', { ascending: true })
      .order('numero_item', { ascending: true })
      .order('uasg_ata', { ascending: true })
      .order('numero_ata', { ascending: true })
      .order('numero_item_ata', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaAtaDoItem);
}

/** Itens do PCA com contrato vigente no ano do PCA, de qualquer UASG (migration 339; só informa). */
export async function listarContratosDosItensPca(uasg: string, anoPca: number): Promise<ContratoDoItemPca[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('v_pca_itens_com_contrato')
      .select('*')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      .order('numero_dfd', { ascending: true })
      .order('classificacao', { ascending: true })
      .order('numero_item', { ascending: true })
      .order('contract_key', { ascending: true })
      .order('numero_item_contrato', { ascending: true, nullsFirst: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaContratoDoItem);
}

/** Devoluções registradas da UASG, com o reenvio reconhecido pelas cargas. */
export async function listarDevolucoesPca(uasg: string): Promise<DevolucaoPca[]> {
  const { data, error } = await cliente()
    .from('v_pca_devolucoes')
    .select('*')
    .eq('uasg', uasg)
    .order('registrado_em', { ascending: false })
    .order('id', { ascending: true });
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map(linhaParaDevolucao);
}

/** O que as cargas mudaram nos itens do DFD (todas as cargas), da mais nova para a mais antiga. */
export async function listarAlteracoesDoDfd(uasg: string, numeroDfd: string): Promise<AlteracaoDoDfd[]> {
  const { data, error } = await cliente()
    .from('pca_alteracoes')
    .select('id, tipo, classificacao, numero_item, campos, pca_cargas(importado_em, ano_pca)')
    .eq('uasg', uasg)
    .eq('numero_dfd', numeroDfd)
    .order('id', { ascending: false })
    .limit(500);
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map(linhaParaAlteracao);
}

export async function registrarDevolucaoPca(input: {
  uasg: string;
  numeroDfd: string;
  devolvidoEm: string;
  prazoReenvio: string | null;
  despacho: string;
  achados: string[];
}): Promise<string> {
  const { data, error } = await cliente().rpc('registrar_devolucao_pca', {
    p_uasg: input.uasg,
    p_numero_dfd: input.numeroDfd,
    p_devolvido_em: input.devolvidoEm,
    p_prazo_reenvio: input.prazoReenvio,
    p_despacho: input.despacho,
    p_achados: input.achados
  });
  if (error) throw mapPostgresErrorToAppError(error);
  return String(data);
}

export async function desfazerDevolucaoPca(id: string): Promise<void> {
  const { error } = await cliente().rpc('desfazer_devolucao_pca', { p_id: id });
  if (error) throw mapPostgresErrorToAppError(error);
}

// Entrega 3 (migration 340): consolidação.

export function linhaParaContratacao(r: any): ContratacaoDoPca {
  return {
    uasg: String(r.uasg),
    numero: String(r.numero),
    anoPca: Number(r.ano_pca),
    titulo: String(r.titulo ?? ''),
    status: r.status ?? null,
    situacaoExecucao: r.situacao_execucao ?? null,
    categoria: r.categoria ?? null,
    inicio: r.inicio ?? null,
    conclusao: r.conclusao ?? null,
    prazoDias: r.prazo_dias === null || r.prazo_dias === undefined ? null : Number(r.prazo_dias)
  };
}

export function linhaParaPlanejamento(r: any): PlanejamentoDaContratacao {
  const c = String(r.complexidade ?? '').toUpperCase();
  return {
    uasg: String(r.uasg),
    numero: String(r.numero),
    complexidade: c === 'ALTA' || c === 'MEDIA' || c === 'BAIXA' ? (c as ComplexidadePca) : null,
    prazoEtpTr: r.prazo_etp_tr ?? null,
    observacao: r.observacao ?? null,
    definidoPorNome: r.definido_por_nome ?? null,
    definidoEm: String(r.definido_em ?? '')
  };
}

/** Contratações de um PCA (UASG + ano), como vêm do CSV do PGC. */
export async function listarContratacoesPca(uasg: string, anoPca: number): Promise<ContratacaoDoPca[]> {
  // Todas as páginas, com ordem única: o PostgREST corta em 1.000 linhas (max_rows) mesmo com limit maior.
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_contratacoes')
      .select('uasg, numero, ano_pca, titulo, status, situacao_execucao, categoria, inicio, conclusao, prazo_dias')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      .order('numero', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaContratacao);
}

/** Planejamento gravado das contratações da UASG (complexidade, prazo de ETP+TR, observação). */
export async function listarPlanejamentoPca(uasg: string): Promise<PlanejamentoDaContratacao[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_contratacao_planejamento')
      .select('uasg, numero, complexidade, prazo_etp_tr, observacao, definido_por_nome, definido_em')
      .eq('uasg', uasg)
      .order('numero', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaPlanejamento);
}

export interface PlanejamentoParaGravar {
  numero: string;
  complexidade: ComplexidadePca | null;
  prazoEtpTr: string | null;
  observacao: string | null;
}

/** Grava em lote; os três campos vazios apagam o planejamento da contratação. Devolve quantas gravou. */
export async function gravarPlanejamentoPca(input: { uasg: string; itens: PlanejamentoParaGravar[] }): Promise<number> {
  const { data, error } = await cliente().rpc('gravar_planejamento_pca', {
    p_uasg: input.uasg,
    p_itens: input.itens.map((i) => ({ numero: i.numero, complexidade: i.complexidade, prazo_etp_tr: i.prazoEtpTr, observacao: i.observacao }))
  });
  if (error) throw mapPostgresErrorToAppError(error);
  return Number(data) || 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Entrega 4 (migration 341): PCA publicado, lido pelo servidor nos dados abertos.

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/* eslint-disable @typescript-eslint/no-explicit-any */
export function linhaParaItemPublicado(r: any): ItemPublicado {
  return {
    orgao: r.orgao,
    uasg: r.uasg,
    anoPca: Number(r.ano_pca),
    numeroItemPncp: Number(r.numero_item_pncp),
    numeroContratacao: r.numero_contratacao,
    tituloContratacao: r.titulo_contratacao ?? null,
    ordemDfd: num(r.ordem_dfd),
    objetoDfd: r.objeto_dfd ?? null,
    prioridadeDfd: num(r.prioridade_dfd),
    tipoItem: r.tipo_item ?? null,
    codigoItem: r.codigo_item ?? null,
    descricaoItem: r.descricao_item ?? null,
    quantidade: num(r.quantidade),
    valorTotal: num(r.valor_total),
    publicadoEm: r.publicado_em ?? null,
    atualizadoItemEm: r.atualizado_item_em ?? null,
    ausenteDesde: r.ausente_desde ?? null
  };
}

export function linhaParaAlteracaoDoPublicado(r: any): AlteracaoDoPublicado {
  return {
    id: Number(r.id),
    orgao: r.orgao,
    numeroItemPncp: Number(r.numero_item_pncp),
    numeroContratacao: r.numero_contratacao,
    tipo: r.tipo,
    campos: r.campos ?? null,
    atualizadoNaFonteEm: r.atualizado_na_fonte_em ?? null,
    registradoEm: r.registrado_em
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Itens do PCA publicado de uma UASG e ano, de todos os CNPJs. */
export async function listarPublicadoPca(uasg: string, anoPca: number): Promise<ItemPublicado[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_publicado')
      .select('orgao, uasg, ano_pca, numero_item_pncp, numero_contratacao, titulo_contratacao, ordem_dfd, objeto_dfd, prioridade_dfd, tipo_item, codigo_item, descricao_item, quantidade, valor_total, publicado_em, atualizado_item_em, ausente_desde')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      .order('orgao', { ascending: true })
      .order('numero_item_pncp', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaItemPublicado);
}

/** Alterações do publicado registradas pelo servidor (as 2.000 mais recentes). */
export async function listarAlteracoesDoPublicadoPca(uasg: string, anoPca: number): Promise<AlteracaoDoPublicado[]> {
  // Todo o histórico: duas republicações que mudem as datas de todos os itens já passam de 1.000 linhas.
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_publicado_alteracoes')
      .select('id, orgao, numero_item_pncp, numero_contratacao, tipo, campos, atualizado_na_fonte_em, registrado_em')
      .eq('uasg', uasg)
      .eq('ano_pca', anoPca)
      .order('id', { ascending: false })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaAlteracaoDoPublicado);
}

export async function listarLeiturasDoPublicadoPca(uasg: string, anoPca: number): Promise<LeituraDoPublicadoPca[]> {
  const { data, error } = await cliente()
    .from('pca_publicado_leituras')
    .select('orgao, uasg, ano_pca, lido_em, itens')
    .eq('uasg', uasg)
    .eq('ano_pca', anoPca);
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []).map((r) => ({ orgao: r.orgao, uasg: r.uasg, anoPca: Number(r.ano_pca), lidoEm: r.lido_em, itens: Number(r.itens) || 0 }));
}

/** Botão "Ler o publicado agora" (pca.manage). Devolve false quando o agendamento ainda não está ativo no banco. */
export async function pedirLeituraPcaPublicado(): Promise<boolean> {
  const { data, error } = await cliente().rpc('pedir_leitura_pca_publicado');
  if (error) throw mapPostgresErrorToAppError(error);
  return data === true;
}

// ---------------------------------------------------------------------------------------------------------------
// Entrega 5 (migration 343): execução — situação ajustada pela gestora e vínculo com a ata ou o contrato.

export function linhaParaAjusteDaExecucao(r: any): AjusteDaExecucao {
  return {
    uasg: String(r.uasg),
    numero: String(r.numero),
    situacao: String(r.situacao).toUpperCase() as SituacaoAjustavel,
    motivo: String(r.motivo ?? ''),
    definidoPorNome: r.definido_por_nome ?? null,
    definidoEm: String(r.definido_em ?? '')
  };
}

export function linhaParaVinculoDaContratacao(r: any): VinculoDaContratacao {
  return {
    id: Number(r.id),
    uasg: String(r.uasg),
    numero: String(r.numero),
    tipo: r.tipo === 'ATA' ? 'ATA' : 'CONTRATO',
    referencia: String(r.referencia),
    numeroInstrumento: r.numero_instrumento ?? null,
    uasgInstrumento: r.uasg_instrumento ?? null,
    objeto: r.objeto ?? null,
    fornecedor: r.fornecedor ?? null,
    vigenciaFim: r.vigencia_fim ? String(r.vigencia_fim).slice(0, 10) : null,
    valor: num(r.valor),
    faturado: num(r.faturado),
    encontrado: r.encontrado === true,
    vinculadoPorNome: r.vinculado_por_nome ?? null,
    vinculadoEm: String(r.vinculado_em ?? '')
  };
}

export async function listarAjustesDaExecucaoPca(uasg: string): Promise<AjusteDaExecucao[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_contratacao_execucao')
      .select('uasg, numero, situacao, motivo, definido_por_nome, definido_em')
      .eq('uasg', uasg)
      .order('numero', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaAjusteDaExecucao);
}

export async function listarVinculosDaExecucaoPca(uasg: string): Promise<VinculoDaContratacao[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('v_pca_contratacao_vinculos')
      .select('id, uasg, numero, tipo, referencia, numero_instrumento, uasg_instrumento, objeto, fornecedor, vigencia_fim, valor, faturado, encontrado, vinculado_por_nome, vinculado_em')
      .eq('uasg', uasg)
      .order('vinculado_em', { ascending: true })
      .order('id', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaVinculoDaContratacao);
}

/** Situação nula volta ao calculado. */
export async function ajustarExecucaoPca(input: { uasg: string; numero: string; situacao: SituacaoAjustavel | null; motivo: string | null }): Promise<void> {
  const { error } = await cliente().rpc('ajustar_execucao_pca', {
    p_uasg: input.uasg, p_numero: input.numero, p_situacao: input.situacao, p_motivo: input.motivo
  });
  if (error) throw mapPostgresErrorToAppError(error);
}

export async function vincularContratacaoPca(input: { uasg: string; numero: string; tipo: 'ATA' | 'CONTRATO'; referencia: string }): Promise<number> {
  const { data, error } = await cliente().rpc('vincular_contratacao_pca', {
    p_uasg: input.uasg, p_numero: input.numero, p_tipo: input.tipo, p_referencia: input.referencia
  });
  if (error) throw mapPostgresErrorToAppError(error);
  return Number(data) || 0;
}

export async function desvincularContratacaoPca(id: number): Promise<void> {
  const { error } = await cliente().rpc('desvincular_contratacao_pca', { p_id: id });
  if (error) throw mapPostgresErrorToAppError(error);
}

/** Ata ou contrato achado pela busca da janela "Ligar". */
export interface InstrumentoParaVincular {
  tipo: 'ATA' | 'CONTRATO';
  referencia: string;
  numero: string;
  uasg: string;
  objeto: string | null;
  fornecedor: string | null;
  vigenciaFim: string | null;
}

/** O termo vai num filtro "or" do PostgREST: sem vírgula, parênteses, aspas, asterisco ou %. */
export const termoDaBusca = (termo: string) => termo.replace(/[,()"'*%\\]/g, ' ').replace(/\s+/g, ' ').trim();

/** Atas e contratos pelo número ou por parte do objeto (até 15 de cada). Termo com menos de 3 letras não busca. */
export async function buscarInstrumentosParaVincular(termo: string): Promise<InstrumentoParaVincular[]> {
  const t = termoDaBusca(termo);
  if (t.length < 3) return [];
  const [atas, contratos] = await Promise.all([
    cliente()
      .from('atas_registro_preco')
      .select('id, numero_ata, codigo_uasg, objeto, data_vigencia_final')
      .or(`numero_ata.ilike.*${t}*,objeto.ilike.*${t}*`)
      .order('data_vigencia_final', { ascending: false, nullsFirst: false })
      .limit(15),
    cliente()
      .from('contratos_oficiais')
      .select('contract_key, uasg, numero, data_vigencia_fim, registro->>objeto, registro->>fornecedorNome')
      .or(`numero.ilike.*${t}*,registro->>objeto.ilike.*${t}*`)
      .order('data_vigencia_fim', { ascending: false, nullsFirst: false })
      .limit(15)
  ]);
  if (atas.error) throw mapPostgresErrorToAppError(atas.error);
  if (contratos.error) throw mapPostgresErrorToAppError(contratos.error);
  return [
    ...(atas.data ?? []).map((a: any): InstrumentoParaVincular => ({
      tipo: 'ATA', referencia: String(a.id), numero: a.numero_ata, uasg: a.codigo_uasg, objeto: a.objeto ?? null, fornecedor: null,
      vigenciaFim: a.data_vigencia_final ? String(a.data_vigencia_final).slice(0, 10) : null
    })),
    ...(contratos.data ?? []).map((c: any): InstrumentoParaVincular => ({
      tipo: 'CONTRATO', referencia: c.contract_key, numero: c.numero ?? c.contract_key, uasg: c.uasg, objeto: c.objeto ?? null,
      fornecedor: c.fornecedorNome ?? null, vigenciaFim: c.data_vigencia_fim ? String(c.data_vigencia_fim).slice(0, 10) : null
    }))
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Entrega 6b (migration 347): compras da UASG lidas pelo servidor e a ligação da gestora ao PCA (Q11).

export function linhaParaCompraDaUasg(r: any, ligacao: any | undefined): CompraDaUasg {
  return {
    idCompra: String(r.id_compra),
    uasg: String(r.uasg),
    ano: Number(r.ano),
    numeroCompra: r.numero_compra ?? null,
    anoCompra: numeroOuNulo(r.ano_compra),
    modalidade: r.modalidade ?? null,
    amparoLegal: r.amparo_legal ?? null,
    processo: r.processo ?? null,
    objeto: r.objeto ?? null,
    srp: typeof r.srp === 'boolean' ? r.srp : null,
    valorEstimado: numeroOuNulo(r.valor_estimado),
    valorHomologado: numeroOuNulo(r.valor_homologado),
    existeResultado: typeof r.existe_resultado === 'boolean' ? r.existe_resultado : null,
    situacao: r.situacao ?? null,
    publicadaEm: r.publicada_em ?? null,
    excluida: r.excluida === true,
    ligacao: ligacao
      ? {
          numeroContratacao: ligacao.numero_contratacao ?? null,
          foraDoPca: ligacao.fora_do_pca === true,
          justificativa: ligacao.justificativa ?? null,
          definidoPorNome: ligacao.definido_por_nome ?? null,
          definidoEm: String(ligacao.definido_em)
        }
      : null
  };
}

/** Compras da UASG publicadas no ano, com a ligação (duas leituras pequenas: dezenas de compras por ano). */
export async function listarComprasDaUasg(uasg: string, ano: number): Promise<CompraDaUasg[]> {
  const compras = await lerTodasAsPaginas<any>((de, ate) =>
    cliente()
      .from('pca_compras')
      .select('id_compra, uasg, ano, numero_compra, ano_compra, modalidade, amparo_legal, processo, objeto, srp, valor_estimado, valor_homologado, existe_resultado, situacao, publicada_em, excluida')
      .eq('uasg', uasg)
      .eq('ano', ano)
      .order('publicada_em', { ascending: false, nullsFirst: false })
      .order('id_compra', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  // Só as ligações destas compras: lidas todas de uma vez, passadas 1.000 cairiam algumas, e compra ligada voltaria
  // a aparecer "sem ligação".
  const ids = compras.map((r) => String(r.id_compra));
  const ligacoes: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await cliente()
      .from('pca_compra_vinculos')
      .select('id_compra, numero_contratacao, fora_do_pca, justificativa, definido_por_nome, definido_em')
      .in('id_compra', ids.slice(i, i + 200));
    if (error) throw mapPostgresErrorToAppError(error);
    ligacoes.push(...(data ?? []));
  }
  const porId = new Map(ligacoes.map((l: any) => [String(l.id_compra), l]));
  return compras.map((r: any) => linhaParaCompraDaUasg(r, porId.get(String(r.id_compra))));
}

/** Liga a compra a uma contratação (numero), ou a marca como fora do PCA (fora + justificativa); sem os dois, desfaz. */
export async function ligarCompraPca(input: { idCompra: string; uasg: string; numero: string | null; fora: boolean; justificativa: string | null }): Promise<void> {
  const { error } = await cliente().rpc('ligar_compra_pca', {
    p_id_compra: input.idCompra, p_uasg_pca: input.uasg, p_numero: input.numero, p_fora: input.fora, p_justificativa: input.justificativa
  });
  if (error) throw mapPostgresErrorToAppError(error);
}

export async function pedirLeituraPcaCompras(): Promise<boolean> {
  const { data, error } = await cliente().rpc('pedir_leitura_pca_compras');
  if (error) throw mapPostgresErrorToAppError(error);
  return data === true;
}

// ---------------------------------------------------------------------------------------------------------------
// Entrega 6c (migration 348): preço do mesmo item no PCA de outros órgãos (Q10).

export function linhaParaPrecoDeReferencia(r: any): PrecoDeReferencia {
  return {
    anoPca: Number(r.ano_pca),
    classificacao: r.classificacao,
    codigoItem: String(r.codigo_item),
    mediana: Number(r.mediana),
    minimo: Number(r.minimo),
    maximo: Number(r.maximo),
    orgaos: Number(r.orgaos)
  };
}

/** Preços de referência de um PCA (só os códigos dos itens da CGLIC: centenas de linhas). */
export async function listarPrecosDeReferencia(anoPca: number): Promise<PrecoDeReferencia[]> {
  const linhas = await lerTodasAsPaginas<unknown>((de, ate) =>
    cliente()
      .from('pca_precos_referencia')
      .select('ano_pca, classificacao, codigo_item, mediana, minimo, maximo, orgaos')
      .eq('ano_pca', anoPca)
      .order('classificacao', { ascending: true })
      .order('codigo_item', { ascending: true })
      .range(de, ate)
  ).catch((e) => {
    throw mapPostgresErrorToAppError(e);
  });
  return linhas.map(linhaParaPrecoDeReferencia);
}
