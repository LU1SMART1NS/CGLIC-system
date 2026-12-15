/**
 * Leitura das consultas públicas do Contratos.gov.br (área "Transparência", sem login).
 *
 * Desde 09/12/2026 as rotas abertas da API (`/api/contrato/...`) respondem 404 e as da v1 exigem token
 * (docs/estudos/contratos-gov-fontes-publicas.md). As mesmas informações continuam públicas em:
 * - `/transparencia/contratos/{id}`: página do contrato (dados, histórico, empenhos, faturas, garantias, itens,
 *   prepostos e responsáveis), em HTML;
 * - `/transparencia/contratos/search` e `/transparencia/faturas/search`: buscas no formato do DataTables
 *   (POST com o token CSRF da página e o cookie da sessão), filtradas pela query string.
 *
 * Regra de segurança (seção 6.1 do estudo): a sincronização apaga o que a fonte deixa de listar. Por isso este
 * módulo nunca devolve leitura pela metade: seção da página que não foi encontrada, busca que parou antes do total
 * ou linha fora do formato viram exceção, tratada por quem chama como "a fonte falhou" (nada é apagado).
 */

import { TempoEsgotadoError } from './fetchComTempoLimite';

export const FONTE_TRANSPARENCIA = 'Contratos.gov.br (consulta pública)';
const BASE = '/api-contratos-gov/transparencia';
/** Tempo máximo de uma página ou de uma página de busca. A busca de contratos chega a 4 s; a página, a 3 s. */
export const TEMPO_LIMITE_TRANSPARENCIA_MS = 30_000;
/** A página do contrato serve a várias leituras na mesma execução (empenhos, histórico, responsáveis...). */
const VALIDADE_DA_PAGINA_MS = 5 * 60_000;
const MAX_PAGINAS_GUARDADAS = 200;
/** Situações das faturas na busca. Sem o filtro, a busca omite as "Pago" (medido em 15/12/2026). */
export const SITUACOES_DAS_FATURAS = ['ANA', 'AND', 'AGS', 'AFI', 'CAN', 'ENV', 'ERR', 'APR', 'PEN', 'PGP', 'PGS', 'PGO', 'PPG', 'PROC', 'RFI', 'CFO'] as const;
const COLUNAS_BUSCA_FATURAS = 24;
const COLUNAS_BUSCA_CONTRATOS = 40;
/** Linhas por página de busca: as de contrato pesam ~20 KB cada; as de fatura, ~1 KB. */
const TAMANHO_BUSCA_FATURAS = 500;
const TAMANHO_BUSCA_CONTRATOS = 50;
/** Teto de páginas de uma busca, contra laço sem fim se o total vier errado. */
const MAX_PAGINAS_BUSCA = 40;

/** Erro de leitura da fonte pública (fora do ar, formato mudou, leitura incompleta). */
export class LeituraPublicaError extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'LeituraPublicaError';
  }
}

// -----------------------------------------------------------------------------------------------------
// HTML
// -----------------------------------------------------------------------------------------------------

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ordm: 'º', ordf: 'ª', deg: '°' };

/** Texto de um trecho de HTML: sem marcação, entidades decodificadas e espaços normalizados. */
export function textoDoHtml(html: string | null | undefined): string {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, nome) => ENTIDADES[nome.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Atributo de um trecho de HTML (o primeiro que aparecer), decodificado. */
function atributo(html: string, nome: string): string | null {
  const m = html.match(new RegExp(`${nome}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? textoDoHtml(m[1]) : null;
}

/** "12/02/2025", "2025-02-12" ou "2025-02-12 10:00" → "2025-02-12"; outro formato → null. */
export function dataIso(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

/** Data de uma célula: o `data-order` quando há, senão o texto. */
function dataDaCelula(html: string): string | null {
  return dataIso(atributo(html, 'data-order')) ?? dataIso(textoDoHtml(html));
}

/**
 * Valor em reais como a página mostra: "R$ 1.706.600,00", "1.706.600,00", "(R$ 10,00)" (negativo), ou com ponto
 * decimal ("122500.00", "387100.0000", "4900"). Vazio → 0; texto que não é número → null.
 */
export function valorEmReais(v: string | null | undefined): number | null {
  let s = String(v ?? '').replace(/R\$/g, '').replace(/\s+/g, '');
  if (!s) return 0;
  let sinal = 1;
  if (/^\(.*\)$/.test(s)) {
    sinal = -1;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-')) {
    sinal = -sinal;
    s = s.slice(1);
  }
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return sinal * Number(s);
}

/** "200331 - SENASP" → { codigo: "200331", nome: "SENASP" }. */
export function codigoENome(v: string | null | undefined): { codigo: string | null; nome: string | null } {
  const s = String(v ?? '').trim();
  const m = s.match(/^([\w./-]+)\s+-\s+([\s\S]*)$/);
  if (m) return { codigo: m[1].trim(), nome: m[2].trim() || null };
  return { codigo: s || null, nome: null };
}

interface Tabela {
  cabecalho: string[];
  linhas: string[][];
}

/** Tabela de um trecho: cabeçalho (`<th>`) e células (`<td>`, em HTML) de cada linha do corpo. */
function lerTabela(html: string): Tabela {
  const cabecalho = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => textoDoHtml(m[1]));
  const ini = html.search(/<tbody[^>]*>/i);
  const corpo = ini >= 0 ? html.slice(ini) : html.replace(/<thead[\s\S]*?<\/thead>/i, '');
  const linhas = [...corpo.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]))
    .filter((cels) => cels.length > 0);
  return { cabecalho, linhas };
}

/** Posição logo depois do rótulo `<strong>Rótulo</strong>` da página do contrato; -1 se não há. */
function depoisDoRotulo(html: string, rotulo: string): number {
  const escapado = rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`<strong>\\s*${escapado}\\s*</strong>`, 'i').exec(html);
  return m ? m.index + m[0].length : -1;
}

/** Tabela da seção (Histórico, Empenhos...) da página do contrato; null se a seção não está lá. */
function tabelaDaSecao(html: string, rotulo: string): Tabela | null {
  const pos = depoisDoRotulo(html, rotulo);
  if (pos < 0) return null;
  const ini = html.indexOf('<table', pos);
  const proximoRotulo = html.indexOf('<strong>', pos);
  if (ini < 0 || (proximoRotulo >= 0 && proximoRotulo < ini)) return null;
  const fim = html.indexOf('</table>', ini);
  if (fim < 0) return null;
  return lerTabela(html.slice(ini, fim));
}

/** Valor de um campo simples da página (o `<span>` da célula ao lado do rótulo). */
function campoDaPagina(html: string, rotulo: string): { texto: string; html: string } | null {
  const pos = depoisDoRotulo(html, rotulo);
  if (pos < 0) return null;
  const fimLinha = html.indexOf('</tr>', pos);
  const trecho = html.slice(pos, fimLinha < 0 ? undefined : fimLinha);
  const celula = trecho.match(/<td[^>]*>([\s\S]*)$/i)?.[1] ?? '';
  return { texto: textoDoHtml(celula), html: celula };
}

// -----------------------------------------------------------------------------------------------------
// Página do contrato
// -----------------------------------------------------------------------------------------------------

export interface EmpenhoDaPagina {
  ug: string;
  numero: string;
  planoInterno: string | null;
  naturezaDespesa: string | null;
  empenhado: number;
  aLiquidar: number;
  liquidado: number;
  pago: number;
  rpInscrito: number;
  rpALiquidar: number;
  rpLiquidado: number;
  rpPago: number;
}

export interface TermoDaPagina {
  dataAssinatura: string | null;
  numero: string | null;
  tipo: string | null;
  observacao: string | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  valorGlobal: number | null;
  parcelas: number | null;
  valorParcela: number | null;
}

export interface FaturaDaPagina {
  numero: string | null;
  emissao: string | null;
  processo: string | null;
  ateste: string | null;
  valor: number | null;
}

export interface GarantiaDaPagina {
  tipo: string | null;
  vencimento: string | null;
  valor: number | null;
}

export interface ItemDaPagina {
  tipo: string | null;
  descricao: string | null;
  quantidade: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
}

export interface PessoaDaPagina {
  /** CPF como a página mostra, já mascarado ("***.956.362-**"). */
  cpfMascarado: string | null;
  nome: string | null;
  tipo: string | null;
}

export interface PaginaDoContrato {
  id: string;
  orgao: { codigo: string | null; nome: string | null };
  unidadePrestacao: { codigo: string | null; nome: string | null };
  unidadeOrigem: { codigo: string | null; nome: string | null };
  numero: string | null;
  unidadeCompra: { codigo: string | null; nome: string | null };
  numeroCompra: string | null;
  modalidade: string | null;
  amparoLegal: string | null;
  tipo: string | null;
  categoria: string | null;
  fornecedor: { documento: string | null; nome: string | null };
  processo: string | null;
  objeto: string | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  situacao: string | null;
  valorGlobal: number | null;
  valorAcumulado: number | null;
  historico: TermoDaPagina[];
  empenhos: EmpenhoDaPagina[];
  faturas: FaturaDaPagina[];
  garantias: GarantiaDaPagina[];
  itens: ItemDaPagina[];
  prepostos: PessoaDaPagina[];
  responsaveis: PessoaDaPagina[];
}

/** Seções obrigatórias e o cabeçalho esperado: se o layout mudar, a leitura falha em vez de devolver vazio. */
const SECOES: Record<string, string[]> = {
  Histórico: ['Data Assinatura', 'Número', 'Tipo', 'Observação', 'Data Início', 'Data Fim', 'Vlr. Global', 'Parcelas', 'Vlr. Parcela'],
  Empenhos: ['UG', 'Número', 'PI', 'ND', 'Emp.', 'A liq.', 'Liquid.', 'Pg', 'RP Inscr.', 'RP A Liq.', 'RP Liq.', 'RP Pg'],
  Faturas: ['Número', 'Data Emissão', 'Processo', 'Data Ateste', 'Valor'],
  Garantias: ['Tipo', 'Vencimento', 'Valor'],
  Itens: ['Tipo', 'Item', 'Quantidade', 'Valor Unitário', 'Valor Total'],
  Prepostos: ['CPF', 'Nome'],
  Responsáveis: ['CPF', 'Nome', 'Tipo']
};

const textoOuNulo = (html: string | undefined): string | null => {
  const t = textoDoHtml(html);
  return t ? t : null;
};

/** Valor obrigatório de uma célula: texto que não é número quebra a leitura (layout mudou). */
function valorObrigatorio(html: string | undefined, onde: string): number {
  const v = valorEmReais(textoDoHtml(html));
  if (v === null) throw new LeituraPublicaError(`Valor ilegível em ${onde}: "${textoDoHtml(html)}".`);
  return v;
}

/** Interpreta a página pública de um contrato. Lança se faltar alguma seção ou se o formato mudou. */
export function interpretarPaginaDoContrato(id: string | number, html: string): PaginaDoContrato {
  const tabelas: Record<string, Tabela> = {};
  for (const [secao, cabecalho] of Object.entries(SECOES)) {
    const t = tabelaDaSecao(html, secao);
    if (!t) throw new LeituraPublicaError(`A página do contrato ${id} não trouxe a seção "${secao}": o formato pode ter mudado.`);
    if (t.cabecalho.join('|') !== cabecalho.join('|')) {
      throw new LeituraPublicaError(`A seção "${secao}" da página do contrato ${id} mudou de formato (${t.cabecalho.join(', ')}).`);
    }
    for (const linha of t.linhas) {
      if (linha.length !== cabecalho.length) {
        throw new LeituraPublicaError(`Linha fora do formato na seção "${secao}" da página do contrato ${id}.`);
      }
    }
    tabelas[secao] = t;
  }
  const numero = campoDaPagina(html, 'Número Contrato')?.texto || null;
  if (!numero) throw new LeituraPublicaError(`A página do contrato ${id} não trouxe o número do contrato.`);

  const campo = (r: string) => campoDaPagina(html, r)?.texto || null;
  // Linha sem UG e sem número, com tudo zerado, é vínculo vazio que a página mostra (contrato 959980): não é nota.
  const linhasDeEmpenho = tabelas['Empenhos'].linhas.filter(
    (c) => !(textoDoHtml(c[0]) === '' && textoDoHtml(c[1]) === '' && c.slice(4).every((v) => valorEmReais(textoDoHtml(v)) === 0))
  );
  const linhas = linhasDeEmpenho.map((c, i) => {
    const onde = `empenho ${i + 1} do contrato ${id}`;
    const ug = textoDoHtml(c[0]);
    const lido = textoDoHtml(c[1]).toUpperCase();
    // A página às vezes mostra a nota sem os zeros (contrato 92017: "2024NE0248" é a 2024NE000248) ou com
    // uma anotação depois do número (contrato 641614: "2025NE000278 HPE"): vale o número.
    const curto = /^(\d{4})NE(\d{1,6})(?:\s+\S.*)?$/.exec(lido);
    if (!/^\d{6}$/.test(ug) || !curto) {
      throw new LeituraPublicaError(`Empenho fora do formato na página do contrato ${id}: ${ug} ${lido}.`);
    }
    const numeroNe = `${curto[1]}NE${curto[2].padStart(6, '0')}`;
    return {
      ug,
      numero: numeroNe,
      planoInterno: textoOuNulo(c[2]),
      naturezaDespesa: codigoENome(textoDoHtml(c[3])).codigo,
      empenhado: valorObrigatorio(c[4], onde),
      aLiquidar: valorObrigatorio(c[5], onde),
      liquidado: valorObrigatorio(c[6], onde),
      pago: valorObrigatorio(c[7], onde),
      rpInscrito: valorObrigatorio(c[8], onde),
      rpALiquidar: valorObrigatorio(c[9], onde),
      rpLiquidado: valorObrigatorio(c[10], onde),
      rpPago: valorObrigatorio(c[11], onde)
    };
  });
  // A mesma nota pode vir em mais de uma linha, digitada de outro jeito (contrato 92017: "2024NE0248" e
  // "2024ne000372" ao lado das linhas certas, zeradas). Uma nota é uma só: os valores se somam.
  const VALORES = ['empenhado', 'aLiquidar', 'liquidado', 'pago', 'rpInscrito', 'rpALiquidar', 'rpLiquidado', 'rpPago'] as const;
  const porNota = new Map<string, (typeof linhas)[number]>();
  for (const l of linhas) {
    const chave = `${l.ug}|${l.numero}`;
    const ja = porNota.get(chave);
    if (!ja) { porNota.set(chave, { ...l }); continue; }
    for (const v of VALORES) ja[v] = Math.round((ja[v] + l[v]) * 100) / 100;
    ja.planoInterno ??= l.planoInterno;
    ja.naturezaDespesa ??= l.naturezaDespesa;
  }
  const empenhos = [...porNota.values()];

  return {
    id: String(id),
    orgao: codigoENome(campo('Órgão')),
    unidadePrestacao: codigoENome(campo('Unidade da Prestação do Serviço')),
    unidadeOrigem: codigoENome(campo('Unidade Gestora Origem do Contrato')),
    numero,
    unidadeCompra: codigoENome(campo('Unidade Realizadora da Compra')),
    numeroCompra: campo('Número da Compra'),
    modalidade: campo('Modalidade da Compra'),
    amparoLegal: campo('Amparo Legal'),
    tipo: campo('Tipo'),
    categoria: campo('Categoria'),
    fornecedor: (() => {
      const f = codigoENome(campo('Fornecedor'));
      return { documento: f.codigo, nome: f.nome };
    })(),
    processo: campo('Processo'),
    objeto: campo('Objeto'),
    vigenciaInicio: (() => {
      const c = campoDaPagina(html, 'Vig. Início');
      return c ? dataDaCelula(c.html) : null;
    })(),
    vigenciaFim: (() => {
      const c = campoDaPagina(html, 'Vig. Fim');
      return c ? dataDaCelula(c.html) : null;
    })(),
    situacao: campo('Situação'),
    valorGlobal: valorEmReais(campo('Valor Global')),
    valorAcumulado: valorEmReais(campo('Valor Acumulado')),
    historico: tabelas['Histórico'].linhas.map((c) => ({
      dataAssinatura: dataIso(textoDoHtml(c[0])),
      numero: textoOuNulo(c[1]),
      tipo: textoOuNulo(c[2]),
      observacao: textoOuNulo(c[3]),
      vigenciaInicio: dataIso(textoDoHtml(c[4])),
      vigenciaFim: dataIso(textoDoHtml(c[5])),
      valorGlobal: valorEmReais(textoDoHtml(c[6])),
      parcelas: valorEmReais(textoDoHtml(c[7])),
      valorParcela: valorEmReais(textoDoHtml(c[8]))
    })),
    empenhos,
    faturas: tabelas['Faturas'].linhas.map((c) => ({
      numero: textoOuNulo(c[0]),
      emissao: dataIso(textoDoHtml(c[1])),
      processo: textoOuNulo(c[2]),
      ateste: dataIso(textoDoHtml(c[3])),
      valor: valorEmReais(textoDoHtml(c[4]))
    })),
    garantias: tabelas['Garantias'].linhas.map((c) => ({
      tipo: textoOuNulo(c[0]),
      vencimento: dataIso(textoDoHtml(c[1])),
      valor: valorEmReais(textoDoHtml(c[2]))
    })),
    itens: tabelas['Itens'].linhas.map((c) => ({
      tipo: textoOuNulo(c[0]),
      descricao: textoOuNulo(c[1]),
      quantidade: valorEmReais(textoDoHtml(c[2])),
      valorUnitario: valorEmReais(textoDoHtml(c[3])),
      valorTotal: valorEmReais(textoDoHtml(c[4]))
    })),
    prepostos: tabelas['Prepostos'].linhas.map((c) => ({ cpfMascarado: textoOuNulo(c[0]), nome: textoOuNulo(c[1]), tipo: 'Preposto' })),
    responsaveis: tabelas['Responsáveis'].linhas.map((c) => ({ cpfMascarado: textoOuNulo(c[0]), nome: textoOuNulo(c[1]), tipo: textoOuNulo(c[2]) }))
  };
}

// -----------------------------------------------------------------------------------------------------
// Rede
// -----------------------------------------------------------------------------------------------------

async function pedir(url: string, init: RequestInit, descricao: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEMPO_LIMITE_TRANSPARENCIA_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (controller.signal.aborted) throw new TempoEsgotadoError(`Contratos.gov.br (${descricao})`, TEMPO_LIMITE_TRANSPARENCIA_MS);
    throw new LeituraPublicaError(`Falha de rede ao consultar o Contratos.gov.br (${descricao}): ${err?.message || err}`);
  } finally {
    clearTimeout(timer);
  }
}

const paginasGuardadas = new Map<string, { em: number; pagina: Promise<PaginaDoContrato> }>();

/** Esquece as páginas guardadas (testes). */
export function limparPaginasGuardadas(): void {
  paginasGuardadas.clear();
  sessoes.clear();
}

/**
 * Página pública do contrato, interpretada. A mesma página é reaproveitada por 5 minutos (empenhos, histórico,
 * responsáveis e garantias saem dela). Lança se o contrato não abrir ou se a página vier fora do formato.
 */
export async function lerPaginaDoContrato(contratoId: string | number): Promise<PaginaDoContrato> {
  const id = String(contratoId ?? '').trim();
  if (!/^\d+$/.test(id)) throw new LeituraPublicaError(`Id do contrato no Contratos.gov.br inválido: "${id}".`);
  const agora = Date.now();
  const guardada = paginasGuardadas.get(id);
  if (guardada && agora - guardada.em < VALIDADE_DA_PAGINA_MS) return guardada.pagina;

  const pagina = (async () => {
    const res = await pedir(`${BASE}/contratos/${id}`, { headers: { accept: 'text/html' } }, `página do contrato ${id}`);
    if (!res.ok) throw new LeituraPublicaError(`O Contratos.gov.br respondeu ${res.status} à página do contrato ${id}.`);
    return interpretarPaginaDoContrato(id, await res.text());
  })();
  if (paginasGuardadas.size >= MAX_PAGINAS_GUARDADAS) {
    const maisAntiga = paginasGuardadas.keys().next().value;
    if (maisAntiga !== undefined) paginasGuardadas.delete(maisAntiga);
  }
  paginasGuardadas.set(id, { em: agora, pagina });
  pagina.catch(() => paginasGuardadas.delete(id));
  return pagina;
}

interface Sessao {
  token: string;
  cookie: string | null;
}
const sessoes = new Map<string, Promise<Sessao>>();

/**
 * Sessão da busca: o token CSRF da página e o cookie de sessão. No servidor o cookie vai no cabeçalho; no
 * navegador o próprio navegador o guarda e envia.
 */
function abrirSessao(pagina: 'contratos' | 'faturas', renovar = false): Promise<Sessao> {
  const existente = sessoes.get(pagina);
  if (existente && !renovar) return existente;
  const nova = (async () => {
    const res = await pedir(`${BASE}/${pagina}`, { headers: { accept: 'text/html' } }, `abertura da busca de ${pagina}`);
    if (!res.ok) throw new LeituraPublicaError(`O Contratos.gov.br respondeu ${res.status} ao abrir a busca de ${pagina}.`);
    const html = await res.text();
    const token = html.match(/name="csrf-token"\s+content="([^"]+)"/i)?.[1];
    if (!token) throw new LeituraPublicaError(`A busca de ${pagina} do Contratos.gov.br não trouxe o token: o formato pode ter mudado.`);
    const cabecalhos = res.headers as Headers & { getSetCookie?: () => string[] };
    const brutos = typeof cabecalhos.getSetCookie === 'function' ? cabecalhos.getSetCookie() : [];
    const cookie = brutos.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
    return { token, cookie: cookie || null };
  })();
  sessoes.set(pagina, nova);
  nova.catch(() => sessoes.delete(pagina));
  return nova;
}

/** Corpo do DataTables: o servidor exige a descrição das colunas. */
function corpoDaBusca(colunas: number, inicio: number, tamanho: number): string {
  const p = new URLSearchParams({ draw: '1', start: String(inicio), length: String(tamanho), 'search[value]': '', 'search[regex]': 'false' });
  for (let i = 0; i < colunas; i++) {
    p.set(`columns[${i}][data]`, String(i));
    p.set(`columns[${i}][searchable]`, 'true');
    p.set(`columns[${i}][orderable]`, 'false');
    p.set(`columns[${i}][search][value]`, '');
  }
  return p.toString();
}

export interface LinhaDaBusca {
  id: string;
  celulas: string[];
}

/**
 * Lê uma busca inteira, página por página, sem linhas repetidas (a busca repete linhas). Lança se alguma página
 * falhar ou se a busca parar antes do total que ela mesma informou: leitura pela metade não serve para apagar.
 */
export async function lerBusca(
  pagina: 'contratos' | 'faturas',
  filtros: Record<string, string>,
  opts: { colunas: number; tamanho: number }
): Promise<LinhaDaBusca[]> {
  const url = `${BASE}/${pagina}/search?${new URLSearchParams(filtros).toString()}`;
  const padraoId = new RegExp(`/transparencia/${pagina}/(\\d+)`);
  const vistas = new Map<string, LinhaDaBusca>();
  let inicio = 0;
  let total: number | null = null;
  for (let n = 0; n < MAX_PAGINAS_BUSCA && (total === null || inicio < total); n++) {
    let resposta: Response | null = null;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const sessao = await abrirSessao(pagina, tentativa > 0);
      const headers: Record<string, string> = {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'x-csrf-token': sessao.token,
        'x-requested-with': 'XMLHttpRequest'
      };
      if (sessao.cookie) headers.cookie = sessao.cookie;
      resposta = await pedir(url, { method: 'POST', headers, body: corpoDaBusca(opts.colunas, inicio, opts.tamanho) }, `busca de ${pagina}`);
      // 419: token vencido; 401/403: sessão perdida. Abre outra sessão uma vez.
      if (![401, 403, 419].includes(resposta.status)) break;
    }
    if (!resposta || !resposta.ok) {
      throw new LeituraPublicaError(`O Contratos.gov.br respondeu ${resposta?.status} à busca de ${pagina}.`);
    }
    const dados: any = await resposta.json().catch(() => null);
    if (!dados || !Array.isArray(dados.data) || !Number.isFinite(Number(dados.recordsFiltered))) {
      throw new LeituraPublicaError(`A busca de ${pagina} do Contratos.gov.br devolveu um formato inesperado.`);
    }
    total = Number(dados.recordsFiltered);
    if (dados.data.length === 0) {
      if (inicio < total) throw new LeituraPublicaError(`A busca de ${pagina} parou em ${inicio} de ${total} linhas.`);
      break;
    }
    for (const linha of dados.data) {
      if (!Array.isArray(linha) || linha.length !== opts.colunas) {
        throw new LeituraPublicaError(`Linha fora do formato na busca de ${pagina} (${Array.isArray(linha) ? linha.length : 0} colunas).`);
      }
      const id = String(linha[linha.length - 1] ?? '').match(padraoId)?.[1];
      if (!id) throw new LeituraPublicaError(`Linha sem id na busca de ${pagina}.`);
      if (!vistas.has(id)) vistas.set(id, { id, celulas: linha.map((c: unknown) => String(c ?? '')) });
    }
    inicio += dados.data.length;
  }
  if (total !== null && inicio < total) throw new LeituraPublicaError(`A busca de ${pagina} passou do limite de páginas (${inicio} de ${total}).`);
  return [...vistas.values()];
}

// -----------------------------------------------------------------------------------------------------
// Faturas
// -----------------------------------------------------------------------------------------------------

/** Fatura da busca pública no formato das faturas da API antiga (o que a normalização de faturasService lê). */
export function faturaDaBusca(linha: LinhaDaBusca, contratoId?: string | number | null): Record<string, unknown> {
  const c = linha.celulas;
  const valor = (i: number) => {
    const v = valorEmReais(textoDoHtml(c[i]));
    if (v === null) throw new LeituraPublicaError(`Valor ilegível na fatura ${linha.id}: "${textoDoHtml(c[i])}".`);
    return v;
  };
  const referencias = [...textoDoHtml(c[21]).matchAll(/(\d{1,2})\s*\/\s*(\d{4})/g)].map((m) => ({ mesref: m[1].padStart(2, '0'), anoref: m[2] }));
  return {
    id: Number(linha.id),
    contrato_id: contratoId != null ? String(contratoId) : null,
    contratante: textoDoHtml(c[1]),
    numero_contrato: textoDoHtml(c[3]),
    numero: textoDoHtml(c[7]),
    emissao: dataDaCelula(c[8]),
    ateste: dataDaCelula(c[9]),
    vencimento: dataDaCelula(c[10]),
    valor: valor(12),
    juros: valor(13),
    multa: valor(14),
    glosa: Math.abs(valor(15)),
    valorliquido: valor(16),
    processo: textoDoHtml(c[17]) || null,
    dados_referencia: referencias,
    situacao: textoDoHtml(c[22]) || null,
    /** A busca pública não informa NP, data de liquidação, tipo do documento nem os empenhos da fatura. */
    fonte_publica: true
  };
}

/** Número do contrato como a busca espera ("00002/2025"). */
export function numeroParaBusca(numero: string | null | undefined, ano?: string | number | null): string | null {
  const s = String(numero ?? '').trim().toUpperCase();
  // Nota de empenho usada como contrato: a busca usa o número da nota ("2025NE000441").
  if (/^\d{4}NE\d{6}$/.test(s)) return s;
  const m = s.match(/^(\d{1,5})\/(\d{4})$/);
  if (m) return `${m[1].padStart(5, '0')}/${m[2]}`;
  const d = s.replace(/\D/g, '');
  const a = String(ano ?? '').trim();
  if (d.length === 9) return `${d.slice(0, 5)}/${d.slice(5)}`;
  if (d && d.length <= 5 && /^\d{4}$/.test(a)) return `${d.padStart(5, '0')}/${a}`;
  return null;
}

/**
 * Faturas de um contrato pela busca pública, em todas as situações. A busca é por unidade e número do contrato:
 * os dois saem da página do contrato. Lança se a fonte falhar.
 */
export async function lerFaturasDoContrato(contratoId: string | number): Promise<Record<string, unknown>[]> {
  const pagina = await lerPaginaDoContrato(contratoId);
  const numero = numeroParaBusca(pagina.numero);
  const unidades = [pagina.unidadeOrigem.codigo, pagina.unidadePrestacao.codigo].filter((u, i, l): u is string => Boolean(u) && l.indexOf(u) === i);
  if (!numero || unidades.length === 0) {
    throw new LeituraPublicaError(`A página do contrato ${contratoId} não trouxe unidade e número para buscar as faturas.`);
  }
  // A página lista as faturas do contrato: a busca tem de achar ao menos essas.
  const esperadas = pagina.faturas.length;
  let melhor: LinhaDaBusca[] = [];
  for (const unidade of unidades) {
    const linhas = await lerBusca(
      'faturas',
      { unidade, numerocontrato: numero, situacao: JSON.stringify(SITUACOES_DAS_FATURAS) },
      { colunas: COLUNAS_BUSCA_FATURAS, tamanho: TAMANHO_BUSCA_FATURAS }
    );
    const doContrato = linhas.filter((l) => textoDoHtml(l.celulas[3]) === numero);
    if (doContrato.length > melhor.length) melhor = doContrato;
    if (melhor.length >= esperadas) break;
  }
  if (melhor.length < esperadas) {
    throw new LeituraPublicaError(
      `A busca pública trouxe ${melhor.length} faturas do contrato ${numero}, mas a página dele lista ${esperadas}: leitura incompleta.`
    );
  }
  return melhor.map((l) => faturaDaBusca(l, contratoId));
}

// -----------------------------------------------------------------------------------------------------
// Contratos
// -----------------------------------------------------------------------------------------------------

/** Data de assinatura e valor inicial: os do termo "Contrato" do histórico. */
function termoInicial(p: PaginaDoContrato): TermoDaPagina | undefined {
  return p.historico.find((t) => /^contrato$/i.test(t.tipo ?? '')) ?? p.historico[0];
}

/**
 * Contrato da página no formato da API antiga, para o mapeamento de contractService (mapContratosGovRecord).
 * Campos que a página não traz (código da modalidade, PNCP) ficam de fora: o Compras.gov.br completa.
 */
export function contratoNoFormatoDaApi(p: PaginaDoContrato): Record<string, unknown> {
  const inicial = termoInicial(p);
  const br = (v: number | null) => (v == null ? undefined : v.toFixed(2).replace('.', ','));
  return {
    id: Number(p.id),
    numero: p.numero,
    unidade_gestora: p.unidadeOrigem.codigo ?? p.unidadePrestacao.codigo,
    unidade_gestora_nome: p.unidadeOrigem.nome ?? p.unidadePrestacao.nome,
    orgao: p.orgao.codigo,
    contratante: { orgao: { codigo: p.orgao.codigo, nome: p.orgao.nome, unidade_gestora: { codigo: p.unidadePrestacao.codigo, nome: p.unidadePrestacao.nome } } },
    unidade_origem_codigo: p.unidadeOrigem.codigo,
    unidade_compra: p.unidadeCompra.codigo,
    licitacao_numero: p.numeroCompra,
    modalidade: p.modalidade,
    amparo_legal: p.amparoLegal,
    tipo: p.tipo,
    categoria: p.categoria,
    fornecedor: { cnpj_cpf_idgener: p.fornecedor.documento, nome: p.fornecedor.nome },
    processo: p.processo,
    objeto: p.objeto,
    situacao: p.situacao,
    data_assinatura: inicial?.dataAssinatura ?? undefined,
    vigencia_inicio: p.vigenciaInicio ?? undefined,
    vigencia_fim: p.vigenciaFim ?? undefined,
    valor_global: br(p.valorGlobal),
    valor_inicial: br(inicial?.valorGlobal ?? null),
    valor_acumulado: br(p.valorAcumulado),
    fonte_publica: true
  };
}

/**
 * Ids dos contratos com esse número na unidade, pela busca pública (uma linha por contrato). Lista vazia: a
 * unidade não tem o contrato. Lança se a fonte falhar.
 */
export async function buscarIdsDoContrato(unidade: string, numero: string): Promise<string[]> {
  const linhas = await lerBusca('contratos', { unidade, numero }, { colunas: COLUNAS_BUSCA_CONTRATOS, tamanho: TAMANHO_BUSCA_CONTRATOS });
  return linhas.filter((l) => textoDoHtml(l.celulas[5]) === numero).map((l) => l.id);
}

/**
 * Contratos da unidade com início de vigência no período, pela busca pública, no formato da API antiga.
 * Serve para achar os contratos novos sem baixar a lista inteira (~20 MB). Lança se a fonte falhar.
 */
export async function buscarContratosPorInicioDeVigencia(unidade: string, de: string, ate: string): Promise<Record<string, unknown>[]> {
  const linhas = await lerBusca(
    'contratos',
    { unidade, vigencia_inicio: JSON.stringify({ from: de, to: ate }) },
    { colunas: COLUNAS_BUSCA_CONTRATOS, tamanho: TAMANHO_BUSCA_CONTRATOS }
  );
  return linhas.map((l) => contratoNoFormatoDaApi(contratoDaLinha(l)));
}

/** Cabeçalho da busca de contratos: as colunas são as mesmas seções da página do contrato. */
const COLUNAS_CONTRATO = [
  'Órgão', 'Unidade da Prestação do Serviço', 'Unidade Gestora Origem do Contrato', 'Unidades Descentralizadas',
  'Receita / Despesa', 'Número Contrato', 'PNCP', 'Unidade Realizadora da Compra', 'Número da Compra',
  'Modalidade da Compra', 'Amparo Legal', 'Unidades Requisitantes', 'Tipo', 'Categoria', 'Subcategoria', 'Fornecedor',
  'Processo', 'Objeto', 'Informações Complementares', 'Vig. Início', 'Vig. Fim', 'Situação', 'Valor Global',
  'Núm. Parcelas', 'Valor Parcela', 'Valor Acumulado', 'Total Despesas Acessórias', 'Histórico', 'Despesas Acessórias',
  'Empenhos', 'Faturas', 'Garantias', 'Itens', 'Prepostos', 'Responsáveis'
];

/** Linha da busca de contratos como página: monta o HTML de rótulo + célula e reaproveita a interpretação. */
export function contratoDaLinha(linha: LinhaDaBusca): PaginaDoContrato {
  const html = COLUNAS_CONTRATO.map((rotulo, i) => `<tr><td><strong>${rotulo}</strong></td><td>${linha.celulas[i] ?? ''}</td></tr>`).join('\n');
  return interpretarPaginaDoContrato(linha.id, html);
}
