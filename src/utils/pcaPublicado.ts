/**
 * Conferência do PCA com o publicado (entrega 4, migration 341). Funções puras, sem banco.
 *
 * O servidor guarda em pca_publicado o PCA publicado nos dados abertos; aqui cada contratação do PGC (CSV) é comparada
 * com o publicado pela quantidade de itens e pelo valor total. Uma contratação publicada pelos dois CNPJs (Ministério e
 * SENASP) vale pela publicação mais recente. Item que sumiu da fonte há menos de 7 dias continua valendo (sumiço é
 * instabilidade, migrations 292 e 329); depois disso, sai do publicado e aparece no histórico.
 */
import type { ContratacaoNaConsolidacao } from './pcaConsolidacao';
import { formatCurrency, formatNumber } from './format';

export const DIAS_PARA_SAIR_DO_PUBLICADO = 7;
const DIA_MS = 86_400_000;

export interface ItemPublicado {
  orgao: string;
  uasg: string;
  anoPca: number;
  numeroItemPncp: number;
  numeroContratacao: string;
  tituloContratacao: string | null;
  ordemDfd: number | null;
  objetoDfd: string | null;
  prioridadeDfd: number | null;
  tipoItem: string | null;
  codigoItem: string | null;
  descricaoItem: string | null;
  quantidade: number | null;
  valorTotal: number | null;
  publicadoEm: string | null;
  atualizadoItemEm: string | null;
  ausenteDesde: string | null;
}

export type CampoAlterado = 'contratacao' | 'codigo_item' | 'quantidade' | 'valor_unitario' | 'valor_total' | 'data_formalizacao' | 'data_inicio' | 'data_fim' | 'prioridade_dfd' | 'objeto_dfd';

export interface AlteracaoDoPublicado {
  id: number;
  orgao: string;
  numeroItemPncp: number;
  numeroContratacao: string;
  tipo: 'INCLUIDO' | 'ALTERADO';
  campos: Partial<Record<CampoAlterado, [unknown, unknown]>> | null;
  atualizadoNaFonteEm: string | null;
  registradoEm: string;
}

export interface LeituraDoPublicadoPca {
  orgao: string;
  uasg: string;
  anoPca: number;
  lidoEm: string;
  itens: number;
}

export type SituacaoNoPublicado = 'IGUAL' | 'DIFERENTE' | 'NAO_PUBLICADA' | 'SEM_LEITURA';
export const ROTULO_NO_PUBLICADO: Record<SituacaoNoPublicado, string> = {
  IGUAL: 'Igual',
  DIFERENTE: 'Diferente',
  NAO_PUBLICADA: 'Não publicada',
  SEM_LEITURA: 'Sem leitura'
};

export const ROTULO_PRIORIDADE_PUBLICADA: Record<number, string> = { 0: 'Baixo', 1: 'Médio', 2: 'Alto' };
export const ROTULO_CAMPO_ALTERADO: Record<CampoAlterado, string> = {
  contratacao: 'Contratação',
  codigo_item: 'Código do item',
  quantidade: 'Quantidade',
  valor_unitario: 'Valor unitário',
  valor_total: 'Valor total',
  data_formalizacao: 'Data pedida no DFD',
  data_inicio: 'Início',
  data_fim: 'Conclusão',
  prioridade_dfd: 'Prioridade do DFD',
  objeto_dfd: 'Objeto do DFD'
};

export interface ConferenciaDaContratacao {
  situacao: SituacaoNoPublicado;
  itensPgc: number;
  valorPgc: number;
  itensPublicados: number;
  valorPublicado: number;
  /** Data da publicação considerada (a mais recente, entre os CNPJs). */
  publicadaEm: string | null;
  orgao: string | null;
  /** Objetos dos DFDs como saem no publicado, por ordem do DFD (o CSV não traz o objeto). */
  objetos: Array<{ ordem: number | null; objeto: string }>;
  /** Itens atualizados no PGC depois da publicação (a fonte não diz o que mudou). */
  atualizadosDepois: number;
  ultimaAtualizacao: string | null;
  /** Itens que sumiram do publicado há 7 dias ou mais. */
  sairam: ItemPublicado[];
}

export interface ContratacaoSoNoPublicado {
  numero: string;
  titulo: string | null;
  itens: number;
  valor: number;
}

export interface ConferenciaDoPca {
  porContratacao: Map<string, ConferenciaDaContratacao>;
  soNoPublicado: ContratacaoSoNoPublicado[];
  /** Última leitura do servidor para a UASG e o ano (qualquer CNPJ); null sem leitura. */
  lidoEm: string | null;
  contagem: Record<SituacaoNoPublicado, number>;
}

const centavos = (v: number) => Math.round(v * 100);
const tempo = (s: string | null) => (s ? Date.parse(s) : NaN);

/** O item ainda vale como publicado: presente, ou sumido há menos de 7 dias. */
export function valeNoPublicado(i: Pick<ItemPublicado, 'ausenteDesde'>, agoraMs: number): boolean {
  if (!i.ausenteDesde) return true;
  const desde = tempo(i.ausenteDesde);
  return Number.isNaN(desde) || agoraMs - desde < DIAS_PARA_SAIR_DO_PUBLICADO * DIA_MS;
}

/** Itens que valem de uma contratação, só os da publicação mais recente dela (entre os CNPJs). */
function daPublicacaoMaisRecente(itens: ItemPublicado[]): { orgao: string | null; publicadaEm: string | null; itens: ItemPublicado[] } {
  const porOrgao = new Map<string, ItemPublicado[]>();
  for (const i of itens) porOrgao.set(i.orgao, [...(porOrgao.get(i.orgao) ?? []), i]);
  let melhor: { orgao: string | null; publicadaEm: string | null; itens: ItemPublicado[] } = { orgao: null, publicadaEm: null, itens: [] };
  for (const [orgao, lista] of porOrgao) {
    const publicadaEm = lista.reduce<string | null>((m, i) => (i.publicadoEm && (!m || tempo(i.publicadoEm) > tempo(m)) ? i.publicadoEm : m), null);
    if (!melhor.orgao || (publicadaEm && (!melhor.publicadaEm || tempo(publicadaEm) > tempo(melhor.publicadaEm)))) {
      melhor = { orgao, publicadaEm, itens: lista };
    }
  }
  return melhor;
}

export function conferirComPublicado(
  linhas: ContratacaoNaConsolidacao[],
  publicados: ItemPublicado[],
  leituras: LeituraDoPublicadoPca[],
  agoraMs: number
): ConferenciaDoPca {
  const lidoEm = leituras.reduce<string | null>((m, l) => (!m || tempo(l.lidoEm) > tempo(m) ? l.lidoEm : m), null);
  const validos = new Map<string, ItemPublicado[]>();
  const sairam = new Map<string, ItemPublicado[]>();
  for (const i of publicados) {
    const destino = valeNoPublicado(i, agoraMs) ? validos : sairam;
    destino.set(i.numeroContratacao, [...(destino.get(i.numeroContratacao) ?? []), i]);
  }

  const contagem: Record<SituacaoNoPublicado, number> = { IGUAL: 0, DIFERENTE: 0, NAO_PUBLICADA: 0, SEM_LEITURA: 0 };
  const porContratacao = new Map<string, ConferenciaDaContratacao>();
  for (const l of linhas) {
    const numero = l.contratacao.numero;
    const pub = daPublicacaoMaisRecente(validos.get(numero) ?? []);
    const valorPublicado = pub.itens.reduce((s, i) => s + (i.valorTotal ?? 0), 0);
    const situacao: SituacaoNoPublicado = !lidoEm
      ? 'SEM_LEITURA'
      : !pub.itens.length
        ? 'NAO_PUBLICADA'
        : pub.itens.length === l.resumo.itens && centavos(valorPublicado) === centavos(l.resumo.valorTotal)
          ? 'IGUAL'
          : 'DIFERENTE';
    contagem[situacao]++;
    const objetos = new Map<string, number | null>();
    for (const i of [...pub.itens].sort((a, b) => (a.ordemDfd ?? 0) - (b.ordemDfd ?? 0))) {
      if (i.objetoDfd && !objetos.has(i.objetoDfd)) objetos.set(i.objetoDfd, i.ordemDfd);
    }
    const depois = pub.itens.filter((i) => tempo(i.atualizadoItemEm) > tempo(i.publicadoEm));
    porContratacao.set(numero, {
      situacao,
      itensPgc: l.resumo.itens,
      valorPgc: l.resumo.valorTotal,
      itensPublicados: pub.itens.length,
      valorPublicado,
      publicadaEm: pub.publicadaEm,
      orgao: pub.orgao,
      objetos: [...objetos].map(([objeto, ordem]) => ({ ordem, objeto })),
      atualizadosDepois: depois.length,
      ultimaAtualizacao: depois.reduce<string | null>((m, i) => (!m || tempo(i.atualizadoItemEm) > tempo(m) ? i.atualizadoItemEm : m), null),
      sairam: sairam.get(numero) ?? []
    });
  }

  const doPgc = new Set(linhas.map((l) => l.contratacao.numero));
  const soNoPublicado = [...validos]
    .filter(([numero]) => !doPgc.has(numero))
    .map(([numero, itens]) => {
      const pub = daPublicacaoMaisRecente(itens);
      return {
        numero,
        titulo: pub.itens[0]?.tituloContratacao ?? null,
        itens: pub.itens.length,
        valor: pub.itens.reduce((s, i) => s + (i.valorTotal ?? 0), 0)
      };
    })
    .sort((a, b) => Number(a.numero.split('/')[0]) - Number(b.numero.split('/')[0]));

  return { porContratacao, soNoPublicado, lidoEm, contagem };
}

/** Histórico de uma contratação: alterações registradas pelo servidor, mais recentes primeiro. */
export function historicoDaContratacao(numero: string, alteracoes: AlteracaoDoPublicado[]): AlteracaoDoPublicado[] {
  return alteracoes
    .filter((a) => a.numeroContratacao === numero || (a.campos?.contratacao && a.campos.contratacao[0] === numero))
    .sort((a, b) => tempo(b.registradoEm) - tempo(a.registradoEm) || b.id - a.id);
}

/** Data no horário de Brasília ("07/10/2026"); vazio se inválida. */
export function diaBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

/** Valor de um campo alterado, como a tela mostra. */
export function valorAlterado(campo: CampoAlterado, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (campo === 'valor_total' || campo === 'valor_unitario') return formatCurrency(Number(v));
  if (campo === 'quantidade') return formatNumber(Number(v));
  if (campo === 'prioridade_dfd') return ROTULO_PRIORIDADE_PUBLICADA[Number(v)] ?? String(v);
  if (campo.startsWith('data_')) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
  }
  return String(v);
}

/** Chave de um item publicado: o número do item se repete entre os CNPJs. */
export const chaveDoItemPublicado = (orgao: string, n: number) => `${orgao}:${n}`;
