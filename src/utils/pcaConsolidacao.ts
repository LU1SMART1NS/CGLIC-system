import type { ClassificacaoDoItem, NivelDoItem } from './pcaCsv';
import type { AtaDoItemPca } from './pcaDetector';
import type { ItemDoDfd } from '../services/pcaService';

/**
 * Consolidação do PCA (entrega 3, migration 340; manual, seção 9.3). Funções puras:
 * - complexidade sugerida (Portaria MJSP 405/2020, art. 12, por analogia à Lei 14.133) e prazo de ETP+TR sugerido
 *   (alta complexidade no 1º semestre: art. 13, parágrafo único);
 * - avisos e situação do planejamento de cada contratação;
 * - contagem por mês: o que as áreas pediram (data do DFD), a conclusão no PGC e os prazos de ETP+TR;
 * - quadro do calendário de contratação para copiar;
 * - itens agrupados entre DFDs e contratações (sugestão de agregação).
 * A prioridade da contratação não é calculada aqui: terá método próprio (decisão de 14/12/2026). A tela mostra a
 * prioridade de cada DFD como vem do PGC.
 */

export type ComplexidadePca = 'ALTA' | 'MEDIA' | 'BAIXA';
export const ROTULO_COMPLEXIDADE: Record<ComplexidadePca, string> = { ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa' };

export interface ContratacaoDoPca {
  uasg: string;
  numero: string;
  anoPca: number;
  titulo: string;
  status: string | null;
  situacaoExecucao: string | null;
  categoria: string | null;
  /** Data estimada de início do processo no PGC (aaaa-mm-dd). */
  inicio: string | null;
  /** Data estimada de conclusão no PGC. */
  conclusao: string | null;
  prazoDias: number | null;
}

export interface PlanejamentoDaContratacao {
  uasg: string;
  numero: string;
  complexidade: ComplexidadePca | null;
  prazoEtpTr: string | null;
  observacao: string | null;
  definidoPorNome: string | null;
  definidoEm: string;
}

export const ROTULO_CATEGORIA: Record<string, string> = {
  BENS: 'Bens',
  SERVICOS: 'Serviços',
  CONTRATACOES_TIC: 'TIC',
  OBRAS_SERV_ESP_ENGENHARIA: 'Obras e engenharia',
  LOCACAO_IMOVEIS: 'Locação de imóveis'
};
export const rotuloCategoria = (c: string | null) => (c ? ROTULO_CATEGORIA[c] ?? c : '—');

export interface Sugestao<T> {
  valor: T;
  motivo: string;
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Complexidade sugerida pela categoria do PGC e pelo valor. O PGC não diz se o serviço tem dedicação exclusiva de mão
 * de obra nem se a solução de TIC é padronizada: nesses casos a sugestão é média, com o motivo dizendo quando é alta.
 * `limitePequenoValor`: limite do art. 75, II da Lei 14.133 no ano do PCA (src/config/limitesLei14133.ts).
 */
export function complexidadeSugerida(categoria: string | null, valorTotal: number, limitePequenoValor: number): Sugestao<ComplexidadePca> {
  if (categoria === 'OBRAS_SERV_ESP_ENGENHARIA') return { valor: 'ALTA', motivo: 'obra ou serviço de engenharia' };
  if (valorTotal > 0 && valorTotal <= limitePequenoValor) {
    return { valor: 'BAIXA', motivo: `cabe na dispensa de pequeno valor (art. 75, II: até ${brl(limitePequenoValor)})` };
  }
  if (categoria === 'CONTRATACOES_TIC') return { valor: 'MEDIA', motivo: 'TIC: alta se a solução não for padronizada' };
  if (categoria === 'SERVICOS') return { valor: 'MEDIA', motivo: 'serviço: alta se tiver dedicação exclusiva de mão de obra' };
  if (categoria === 'LOCACAO_IMOVEIS') return { valor: 'MEDIA', motivo: 'locação de imóvel: inexigibilidade ou dispensa' };
  return { valor: 'MEDIA', motivo: 'aquisição por pregão' };
}

/** Último dia do 1º semestre do ano do PCA: prazo das demandas de alta complexidade (Portaria 405, art. 13). */
export const fimDoPrimeiroSemestre = (anoPca: number) => `${anoPca}-06-30`;

/**
 * Prazo sugerido para a área mandar o ETP e o TR à CGLIC: a data de início do processo no PGC; na alta complexidade,
 * até 30/6 do ano do PCA.
 */
export function prazoSugerido(anoPca: number, complexidade: ComplexidadePca, inicioPgc: string | null): Sugestao<string> | null {
  const limite = fimDoPrimeiroSemestre(anoPca);
  if (complexidade === 'ALTA') {
    if (inicioPgc && inicioPgc <= limite) return { valor: inicioPgc, motivo: 'início do processo no PGC' };
    return { valor: limite, motivo: 'alta complexidade: até o fim do 1º semestre (Portaria 405, art. 13)' };
  }
  return inicioPgc ? { valor: inicioPgc, motivo: 'início do processo no PGC' } : null;
}

export type AvisoDoPlanejamento = 'ALTA_NO_2_SEMESTRE' | 'PRAZO_APOS_CONCLUSAO' | 'PGC_COM_OUTRA_DATA';
export const TEXTO_DO_AVISO: Record<AvisoDoPlanejamento, string> = {
  ALTA_NO_2_SEMESTRE: 'Alta complexidade com prazo depois de 30/6',
  PRAZO_APOS_CONCLUSAO: 'Prazo de ETP+TR depois da conclusão no PGC',
  PGC_COM_OUTRA_DATA: 'O PGC tem outra data de início: ajuste lá'
};

export type SituacaoDoPlanejamento = 'A_DEFINIR' | 'COM_AVISO' | 'DEFINIDA';
export const ROTULO_SITUACAO_PLANEJAMENTO: Record<SituacaoDoPlanejamento, string> = {
  A_DEFINIR: 'A definir',
  COM_AVISO: 'Com aviso',
  DEFINIDA: 'Definida'
};

/** Avisos do que foi gravado (a sugestão não gera aviso). */
export function avisosDoPlanejamento(c: ContratacaoDoPca, p: PlanejamentoDaContratacao | null): AvisoDoPlanejamento[] {
  if (!p?.prazoEtpTr) return [];
  const avisos: AvisoDoPlanejamento[] = [];
  if (p.complexidade === 'ALTA' && p.prazoEtpTr > fimDoPrimeiroSemestre(c.anoPca)) avisos.push('ALTA_NO_2_SEMESTRE');
  if (c.conclusao && p.prazoEtpTr > c.conclusao) avisos.push('PRAZO_APOS_CONCLUSAO');
  if (c.inicio && p.prazoEtpTr !== c.inicio) avisos.push('PGC_COM_OUTRA_DATA');
  return avisos;
}

export function situacaoDoPlanejamento(p: PlanejamentoDaContratacao | null, avisos: AvisoDoPlanejamento[]): SituacaoDoPlanejamento {
  if (!p?.complexidade || !p.prazoEtpTr) return 'A_DEFINIR';
  return avisos.length ? 'COM_AVISO' : 'DEFINIDA';
}

/** O que os itens dizem da contratação: DFDs, áreas, valor, prioridades dos DFDs e a data que as áreas pediram. */
export interface ResumoDosItens {
  dfds: string[];
  /** Sigla da unidade quando a área está ligada (Planejamento › Áreas); senão, o nome do PGC. */
  areas: string[];
  itens: number;
  genericos: number;
  valorTotal: number;
  /** Prioridades dos DFDs, como vêm do PGC, sem repetir ("Alto", "Médio"...). */
  prioridades: string[];
  /** Data de conclusão mais cedo pedida pelos DFDs da contratação. */
  dataPedida: string | null;
}

export function resumoPorContratacao(itens: ItemDoDfd[]): Map<string, ResumoDosItens> {
  const g = new Map<string, { dfds: Set<string>; areas: Set<string>; itens: number; genericos: number; valor: number; prioridades: Set<string>; data: string | null }>();
  for (const i of itens) {
    if (!i.numeroContratacao) continue;
    const r = g.get(i.numeroContratacao) ?? { dfds: new Set(), areas: new Set(), itens: 0, genericos: 0, valor: 0, prioridades: new Set(), data: null };
    r.dfds.add(i.numeroDfd);
    r.areas.add(i.siglaArea ?? i.area);
    r.itens++;
    if (i.nivel !== 'ITEM') r.genericos++;
    r.valor += i.valorTotal ?? 0;
    if (i.prioridade) r.prioridades.add(i.prioridade);
    if (i.dataConclusaoDfd && (!r.data || i.dataConclusaoDfd < r.data)) r.data = i.dataConclusaoDfd;
    g.set(i.numeroContratacao, r);
  }
  const ordemPrioridade = (p: string) => (/^alt/i.test(p) ? 0 : /^m[eé]d/i.test(p) ? 1 : /^baix/i.test(p) ? 2 : 3);
  return new Map([...g].map(([k, r]) => [k, {
    dfds: [...r.dfds].sort(),
    areas: [...r.areas].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    itens: r.itens,
    genericos: r.genericos,
    valorTotal: r.valor,
    prioridades: [...r.prioridades].sort((a, b) => ordemPrioridade(a) - ordemPrioridade(b)),
    dataPedida: r.data
  }]));
}

/** Contratação na tela: dados do PGC, resumo dos itens, o que foi gravado, sugestões, avisos e situação. */
export interface ContratacaoNaConsolidacao {
  contratacao: ContratacaoDoPca;
  resumo: ResumoDosItens;
  planejamento: PlanejamentoDaContratacao | null;
  complexidadeSugerida: Sugestao<ComplexidadePca>;
  /** Pela complexidade gravada ou, sem ela, pela sugerida. */
  prazoSugerido: Sugestao<string> | null;
  avisos: AvisoDoPlanejamento[];
  situacao: SituacaoDoPlanejamento;
}

const RESUMO_VAZIO: ResumoDosItens = { dfds: [], areas: [], itens: 0, genericos: 0, valorTotal: 0, prioridades: [], dataPedida: null };

export function consolidar(
  contratacoes: ContratacaoDoPca[],
  itens: ItemDoDfd[],
  planejamentos: PlanejamentoDaContratacao[],
  limitePequenoValor: number
): ContratacaoNaConsolidacao[] {
  const resumos = resumoPorContratacao(itens);
  const plan = new Map(planejamentos.map((p) => [p.numero, p]));
  return contratacoes.map((c) => {
    const resumo = resumos.get(c.numero) ?? RESUMO_VAZIO;
    const p = plan.get(c.numero) ?? null;
    const comp = complexidadeSugerida(c.categoria, resumo.valorTotal, limitePequenoValor);
    const avisos = avisosDoPlanejamento(c, p);
    return {
      contratacao: c,
      resumo,
      planejamento: p,
      complexidadeSugerida: comp,
      prazoSugerido: prazoSugerido(c.anoPca, p?.complexidade ?? comp.valor, c.inicio),
      avisos,
      situacao: situacaoDoPlanejamento(p, avisos)
    };
  });
}

/** Linha da contagem por mês; "mes" é aaaa-mm, ou ANTES/DEPOIS para datas fora do ano do PCA. */
export interface LinhaDoMes {
  mes: string;
  /** DFDs com a data de conclusão pedida pelas áreas neste mês. */
  dfdsPedidos: number;
  /** Contratações com conclusão no PGC neste mês. */
  conclusoesPgc: number;
  valorConclusoesPgc: number;
  /** Contratações com prazo de ETP+TR gravado neste mês. */
  prazosEtpTr: number;
}

export function porMes(anoPca: number, linhas: ContratacaoNaConsolidacao[], itens: ItemDoDfd[]): LinhaDoMes[] {
  const meses = Array.from({ length: 12 }, (_, k) => `${anoPca}-${String(k + 1).padStart(2, '0')}`);
  const vazio = (mes: string): LinhaDoMes => ({ mes, dfdsPedidos: 0, conclusoesPgc: 0, valorConclusoesPgc: 0, prazosEtpTr: 0 });
  const tabela = new Map<string, LinhaDoMes>([['ANTES', vazio('ANTES')], ...meses.map((m) => [m, vazio(m)] as const), ['DEPOIS', vazio('DEPOIS')]]);
  const linhaDe = (data: string) => {
    const mes = data.slice(0, 7);
    return tabela.get(mes) ?? tabela.get(mes < meses[0] ? 'ANTES' : 'DEPOIS')!;
  };
  const dataDoDfd = new Map<string, string>();
  for (const i of itens) if (i.dataConclusaoDfd && (!dataDoDfd.has(i.numeroDfd) || i.dataConclusaoDfd < dataDoDfd.get(i.numeroDfd)!)) dataDoDfd.set(i.numeroDfd, i.dataConclusaoDfd);
  for (const d of dataDoDfd.values()) linhaDe(d).dfdsPedidos++;
  for (const l of linhas) {
    if (l.contratacao.conclusao) {
      const t = linhaDe(l.contratacao.conclusao);
      t.conclusoesPgc++;
      t.valorConclusoesPgc += l.resumo.valorTotal;
    }
    if (l.planejamento?.prazoEtpTr) linhaDe(l.planejamento.prazoEtpTr).prazosEtpTr++;
  }
  const r = [...tabela.values()];
  return r.filter((x) => (x.mes !== 'ANTES' && x.mes !== 'DEPOIS') || x.dfdsPedidos + x.conclusoesPgc + x.prazosEtpTr > 0);
}

const dataBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Calendário de contratação para divulgar às áreas (manual, 9.3): só as contratações com prazo de ETP+TR gravado,
 * pela ordem do prazo. Devolve HTML (tabela, para colar no SEI ou no e-mail) e texto (tabulado).
 */
export function quadroDoCalendario(anoPca: number, linhas: ContratacaoNaConsolidacao[]): { html: string; texto: string; quantidade: number } {
  const comPrazo = linhas
    .filter((l) => l.planejamento?.prazoEtpTr)
    .sort((a, b) => a.planejamento!.prazoEtpTr!.localeCompare(b.planejamento!.prazoEtpTr!) || a.contratacao.numero.localeCompare(b.contratacao.numero));
  const cab = ['Prazo para enviar ETP e TR', 'Contratação', 'Título', 'Áreas', 'Complexidade', 'Conclusão prevista'];
  const linhasTexto = comPrazo.map((l) => [
    dataBR(l.planejamento!.prazoEtpTr),
    l.contratacao.numero,
    l.contratacao.titulo,
    l.resumo.areas.join(', '),
    l.planejamento!.complexidade ? ROTULO_COMPLEXIDADE[l.planejamento!.complexidade] : '—',
    dataBR(l.contratacao.conclusao)
  ]);
  const titulo = `Calendário de contratação do PCA ${anoPca}`;
  const texto = [titulo, cab.join('\t'), ...linhasTexto.map((c) => c.join('\t'))].join('\n');
  const td = 'style="border:1px solid #999;padding:4px 6px;vertical-align:top"';
  const html = `<p><b>${esc(titulo)}</b></p><table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt">`
    + `<tr>${cab.map((c) => `<th ${td}>${esc(c)}</th>`).join('')}</tr>`
    + linhasTexto.map((c) => `<tr>${c.map((x) => `<td ${td}>${esc(x)}</td>`).join('')}</tr>`).join('')
    + '</table>';
  return { html, texto, quantidade: comPrazo.length };
}

// Itens agrupados ---------------------------------------------------------------------------------

export interface GrupoDeItens {
  chave: string;
  nivel: NivelDoItem;
  classificacao: ClassificacaoDoItem;
  codigo: string | null;
  descricao: string;
  itens: ItemDoDfd[];
  dfds: string[];
  areas: string[];
  contratacoes: string[];
  quantidade: number;
  unidades: string[];
  valorTotal: number;
  /** Atas vigentes com o mesmo código (só no nível do item). */
  atas: string[];
}

function chaveDoGrupo(i: ItemDoDfd): { chave: string; codigo: string | null; descricao: string } {
  if (i.nivel === 'ITEM' && i.codigoItem) return { chave: `ITEM:${i.classificacao}:${i.codigoItem}`, codigo: i.codigoItem, descricao: i.descricao ?? i.nomePdm ?? '—' };
  if (i.nivel !== 'CLASSE' && i.codigoPdm) return { chave: `PDM:${i.classificacao}:${i.codigoPdm}`, codigo: i.codigoPdm, descricao: i.nomePdm ?? i.descricao ?? '—' };
  return { chave: `CLASSE:${i.classificacao}:${i.codigoClasse ?? '?'}`, codigo: i.codigoClasse, descricao: i.nomeClasse ?? i.descricao ?? '—' };
}

/**
 * Agrupa os itens do PCA pelo mesmo item (código CATMAT/CATSER), pelo mesmo PDM (item só no PDM) ou pela mesma classe
 * (item só na classe). O grupo em mais de uma contratação é a sugestão de agregação (manual, 9.3, I).
 */
export function agruparItens(itens: ItemDoDfd[], atas: AtaDoItemPca[] = []): GrupoDeItens[] {
  const atasPorItem = new Map<string, Set<string>>();
  for (const a of atas) {
    if (a.comparadoPor !== 'CODIGO') continue;
    const k = `${a.numeroDfd}::${a.classificacao}-${a.numeroItem}`;
    atasPorItem.set(k, (atasPorItem.get(k) ?? new Set()).add(`${a.numeroAta} (UASG ${a.uasgAta})`));
  }
  const g = new Map<string, GrupoDeItens & { _d: Set<string>; _a: Set<string>; _c: Set<string>; _u: Set<string>; _atas: Set<string> }>();
  for (const i of itens) {
    const { chave, codigo, descricao } = chaveDoGrupo(i);
    const x = g.get(chave) ?? {
      chave, nivel: i.nivel, classificacao: i.classificacao, codigo, descricao, itens: [], dfds: [], areas: [], contratacoes: [],
      quantidade: 0, unidades: [], valorTotal: 0, atas: [], _d: new Set(), _a: new Set(), _c: new Set(), _u: new Set(), _atas: new Set()
    };
    x.itens.push(i);
    x._d.add(i.numeroDfd);
    x._a.add(i.siglaArea ?? i.area);
    if (i.numeroContratacao) x._c.add(i.numeroContratacao);
    if (i.unidade) x._u.add(i.unidade);
    x.quantidade += i.quantidade ?? 0;
    x.valorTotal += i.valorTotal ?? 0;
    for (const a of atasPorItem.get(`${i.numeroDfd}::${i.classificacao}-${i.numeroItem}`) ?? []) x._atas.add(a);
    g.set(chave, x);
  }
  return [...g.values()].map(({ _d, _a, _c, _u, _atas, ...x }) => ({
    ...x,
    dfds: [..._d].sort(),
    areas: [..._a].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    contratacoes: [..._c].sort(),
    unidades: [..._u],
    atas: [..._atas].sort()
  }));
}
