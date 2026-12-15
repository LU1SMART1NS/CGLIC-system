/**
 * Leitura do CSV "exportar PCA" do PGC (Compras.gov.br): 25 colunas, separador ';', Latin-1 (aceita também UTF-8).
 * Função pura: roda no navegador antes de gravar e nos testes. A gravação é da RPC importar_carga_pca (migration 333).
 *
 * Regras observadas no PCA 2027 da UASG 200331 (docs/pca/base-de-conhecimento.md):
 * - o CSV não traz o ano do PCA: ele vem da data de conclusão do DFD (a data define o PCA) ou do número da contratação;
 * - o número do item recomeça para material e para serviço dentro do mesmo DFD (o DFD 121/2026 tem o item 1 de
 *   material e o item 1 de serviço), então a identidade do item é DFD + classificação + número;
 * - o nível do item sai das colunas do catálogo: com código = item; sem código e com PDM = PDM; sem os dois = classe.
 */

export type NivelDoItem = 'ITEM' | 'PDM' | 'CLASSE';
export type ClassificacaoDoItem = 'MATERIAL' | 'SERVICO';

export interface ItemPca {
  uasg: string;
  numeroDfd: string;
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
  area: string;
  prioridade: string;
  dataConclusaoDfd: string | null;
  numeroContratacao: string | null;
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
}

export interface ContratacaoPca {
  uasg: string;
  numero: string;
  titulo: string;
  status: string | null;
  situacaoExecucao: string | null;
  categoria: string | null;
  inicio: string | null;
  conclusao: string | null;
  prazoDias: number | null;
}

export interface CargaPca {
  anoPca: number;
  uasg: string;
  itens: ItemPca[];
  contratacoes: ContratacaoPca[];
  /** Linhas que não puderam ser lidas, com o número da linha no arquivo (1 = cabeçalho). */
  rejeitadas: { linha: number; motivo: string }[];
}

export class ErroDoCsvPca extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDoCsvPca';
  }
}

const COLUNAS = {
  contratacao: 'numero da contratacao',
  status: 'status da contratacao',
  situacao: 'situacao da execucao',
  titulo: 'titulo da contratacao',
  categoria: 'categoria da contratacao',
  uasg: 'uasg atual',
  inicio: 'data estimada para o inicio do processo de contratacao',
  conclusao: 'data estimada para a conclusao do processo de contratacao',
  prazo: 'prazo estimado de duracao do processo de contratacao (dias)',
  area: 'area requisitante',
  dfd: 'no dfd',
  prioridade: 'prioridade',
  item: 'no do item no dfd',
  dataDfd: 'data da conclusao da contratacao no dfd',
  classificacao: 'classificacao da contratacao',
  codigoClasse: 'codigo classe/grupo',
  nomeClasse: 'nome classe/grupo',
  codigoPdm: 'codigo pdm material',
  nomePdm: 'nome do pdm material',
  codigoItem: 'codigo material/servico',
  descricao: 'descricao material/servico',
  unidade: 'unidade fornecimento',
  valorUnitario: 'valor unitario',
  quantidade: 'quantidade',
  valorTotal: 'valor total'
} as const;

type Coluna = keyof typeof COLUNAS;

/** Sem acento, minúsculas, espaços simples; "Nº" vira "no". */
export function normalizarCabecalho(texto: string): string {
  return texto
    .replace(/﻿/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ºª°]/g, 'o')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** UTF-8 quando o arquivo é UTF-8 válido; senão Windows-1252 (o que o PGC exporta). */
export function decodificarCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Separa linhas e campos, com aspas (campo entre aspas pode ter ';', quebra de linha e "" para aspas). */
export function separarCampos(texto: string, separador = ';'): string[][] {
  const linhas: string[][] = [];
  let campo = '';
  let linha: string[] = [];
  let entreAspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else entreAspas = false;
      } else campo += c;
      continue;
    }
    if (c === '"' && campo === '') entreAspas = true;
    else if (c === separador) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      linhas.push(linha); linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length > 0) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((v) => v.trim() !== ''));
}

/** "1.027.500,0000" → 1027500. Vazio → null. */
export function numeroBR(texto: string | undefined): number | null {
  const t = (texto ?? '').replace(/R\$\s*/i, '').trim();
  if (!t) return null;
  const n = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** "22/12/2027" → "2027-12-22". Vazio ou inválido → null. */
export function dataBR(texto: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((texto ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function nivelDoItem(codigoItem: string | null, codigoPdm: string | null): NivelDoItem {
  if (codigoItem) return 'ITEM';
  if (codigoPdm) return 'PDM';
  return 'CLASSE';
}

/** "102/2026" (aceita espaços e zeros à esquerda) → "102/2026"; o que não for nº/ano → null. */
export function numeroComAno(texto: string | undefined): string | null {
  const m = /^\s*0*(\d+)\s*\/\s*(\d{4})\s*$/.exec(texto ?? '');
  return m ? `${m[1]}/${m[2]}` : null;
}

const vazioParaNulo = (v: string | undefined) => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

function classificacao(texto: string): ClassificacaoDoItem | null {
  const t = normalizarCabecalho(texto);
  if (t.startsWith('material')) return 'MATERIAL';
  if (t.startsWith('servico')) return 'SERVICO';
  return null;
}

/** Lê o CSV inteiro. Falha (ErroDoCsvPca) se faltar coluna, se houver mais de uma UASG ou mais de um ano de PCA. */
export function lerCsvPca(texto: string): CargaPca {
  const linhas = separarCampos(texto);
  if (linhas.length < 2) throw new ErroDoCsvPca('O arquivo não tem linhas de dados.');
  const cabecalho = linhas[0].map(normalizarCabecalho);
  const posicao = {} as Record<Coluna, number>;
  const faltando: string[] = [];
  for (const [chave, nome] of Object.entries(COLUNAS) as [Coluna, string][]) {
    const i = cabecalho.indexOf(nome);
    if (i < 0) faltando.push(nome);
    posicao[chave] = i;
  }
  if (faltando.length > 0) {
    throw new ErroDoCsvPca(`Este não parece ser o CSV do PCA exportado do PGC. Faltam as colunas: ${faltando.join('; ')}.`);
  }

  const itens: ItemPca[] = [];
  const contratacoes = new Map<string, ContratacaoPca>();
  const rejeitadas: CargaPca['rejeitadas'] = [];
  const anos = new Map<number, number>();
  const uasgs = new Set<string>();
  const chaves = new Set<string>();

  linhas.slice(1).forEach((campos, i) => {
    const linha = i + 2;
    const v = (c: Coluna) => campos[posicao[c]] ?? '';
    const uasg = v('uasg').replace(/\D/g, '');
    const numeroDfd = numeroComAno(v('dfd'));
    const numeroItem = Number(v('item').trim());
    const tipo = classificacao(v('classificacao'));
    if (!/^\d{6}$/.test(uasg)) return rejeitadas.push({ linha, motivo: 'UASG inválida' });
    if (!numeroDfd) return rejeitadas.push({ linha, motivo: 'número do DFD inválido' });
    if (!Number.isInteger(numeroItem) || numeroItem <= 0) return rejeitadas.push({ linha, motivo: 'número do item inválido' });
    if (!tipo) return rejeitadas.push({ linha, motivo: 'classificação diferente de Material e Serviço' });
    const chave = `${uasg}|${numeroDfd}|${tipo}|${numeroItem}`;
    if (chaves.has(chave)) return rejeitadas.push({ linha, motivo: `item ${numeroItem} de ${tipo === 'MATERIAL' ? 'material' : 'serviço'} repetido no DFD ${numeroDfd}` });
    // A contratação pode vir vazia (item ainda fora de contratação), mas um valor que não é nº/ano quer dizer que o
    // arquivo foi alterado, por exemplo salvo de novo numa planilha que trocou "102/2027" por data ou número: sem
    // rejeitar, a carga entraria com os itens fora das contratações (aconteceu em 14/12/2026).
    const contratacaoLida = v('contratacao').trim();
    const numeroContratacao = numeroComAno(contratacaoLida);
    if (contratacaoLida && !numeroContratacao) {
      return rejeitadas.push({ linha, motivo: `número da contratação ilegível ("${contratacaoLida.slice(0, 20)}")` });
    }
    chaves.add(chave);
    uasgs.add(uasg);

    const dataConclusaoDfd = dataBR(v('dataDfd'));
    const ano = Number((dataConclusaoDfd ?? '').slice(0, 4)) || Number(numeroContratacao?.split('/')[1]) || 0;
    if (ano) anos.set(ano, (anos.get(ano) ?? 0) + 1);

    const codigoItem = vazioParaNulo(v('codigoItem'));
    const codigoPdm = vazioParaNulo(v('codigoPdm'));
    itens.push({
      uasg,
      numeroDfd,
      classificacao: tipo,
      numeroItem,
      area: v('area').trim(),
      prioridade: v('prioridade').trim(),
      dataConclusaoDfd,
      numeroContratacao,
      codigoClasse: vazioParaNulo(v('codigoClasse')),
      nomeClasse: vazioParaNulo(v('nomeClasse')),
      codigoPdm,
      nomePdm: vazioParaNulo(v('nomePdm')),
      codigoItem,
      descricao: vazioParaNulo(v('descricao')),
      unidade: vazioParaNulo(v('unidade')),
      valorUnitario: numeroBR(v('valorUnitario')),
      quantidade: numeroBR(v('quantidade')),
      valorTotal: numeroBR(v('valorTotal')),
      nivel: nivelDoItem(codigoItem, codigoPdm)
    });

    if (numeroContratacao && !contratacoes.has(numeroContratacao)) {
      contratacoes.set(numeroContratacao, {
        uasg,
        numero: numeroContratacao,
        titulo: v('titulo').trim(),
        status: vazioParaNulo(v('status')),
        situacaoExecucao: vazioParaNulo(v('situacao')),
        categoria: vazioParaNulo(v('categoria')),
        inicio: dataBR(v('inicio')),
        conclusao: dataBR(v('conclusao')),
        prazoDias: numeroBR(v('prazo'))
      });
    }
  });

  if (itens.length === 0) throw new ErroDoCsvPca('Nenhuma linha do arquivo pôde ser lida.');
  if (uasgs.size > 1) throw new ErroDoCsvPca(`O arquivo mistura UASGs (${[...uasgs].join(', ')}). Exporte uma UASG por vez.`);
  if (anos.size === 0) throw new ErroDoCsvPca('Não foi possível saber o ano do PCA: faltam as datas de conclusão dos DFDs.');
  if (anos.size > 1) {
    throw new ErroDoCsvPca(`O arquivo mistura anos de PCA (${[...anos.keys()].sort().join(', ')}). Exporte um PCA por vez.`);
  }
  return { anoPca: [...anos.keys()][0], uasg: [...uasgs][0], itens, contratacoes: [...contratacoes.values()], rejeitadas };
}

/** Contratações em que cada item do DFD entrou: resumo de em que contratações o DFD entrou. */
export function contratacoesDoDfd<T extends { numeroContratacao: string | null }>(itens: T[]): string[] {
  return [...new Set(itens.map((i) => i.numeroContratacao).filter((n): n is string => Boolean(n)))].sort(
    (a, b) => Number(a.split('/')[0]) - Number(b.split('/')[0])
  );
}
