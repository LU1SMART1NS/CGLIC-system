import type { ItemDoDfd } from '../services/pcaService';
import type { ContratacaoNaConsolidacao } from './pcaConsolidacao';
import { dataBR } from './pcaDetector';

/**
 * Execução do PCA (entrega 5, migration 343; Decreto 10.947/2022, art. 19). Decisões de 14/12/2026:
 * - a fase vem do CSV do PGC (situação da execução); a gestora pode ligar a contratação à ata ou ao contrato do sistema;
 * - a situação é calculada pela data e pela fase, e a gestora pode ajustá-la com motivo (o motivo vai para o relatório);
 * - vale para qualquer PCA carregado (o de 2026 já serve para a lista de não realizadas);
 * - o relatório sai em texto para copiar no SEI e em Excel.
 * Entrega 6b (migration 346): a compra da UASG que a gestora liga à contratação também conta. Com resultado no PNCP, a
 * contratação está concluída; só publicada, está na fase externa. A compra sem ligação é o aviso da Q11.
 */

/** Fase da contratação no PGC, agrupada a partir da "situação da execução" do CSV. */
export type FaseNoPgc = 'NAO_INICIADA' | 'INTERNA' | 'EXTERNA' | 'ENCERRADA' | 'OUTRA';
export type SituacaoNaExecucao = 'CONCLUIDA' | 'EM_DIA' | 'EM_RISCO' | 'VENCIDA' | 'NAO_REALIZADA';
/** O que a gestora pode gravar: "vencida" só se calcula. */
export type SituacaoAjustavel = Exclude<SituacaoNaExecucao, 'VENCIDA'>;

export const SITUACOES_AJUSTAVEIS: SituacaoAjustavel[] = ['CONCLUIDA', 'EM_DIA', 'EM_RISCO', 'NAO_REALIZADA'];
export const ROTULO_SITUACAO_EXECUCAO: Record<SituacaoNaExecucao, string> = {
  CONCLUIDA: 'Concluída',
  EM_DIA: 'Em dia',
  EM_RISCO: 'Em risco',
  VENCIDA: 'Vencida',
  NAO_REALIZADA: 'Não realizada'
};
export const ROTULO_FASE: Record<FaseNoPgc, string> = {
  NAO_INICIADA: 'não iniciada',
  INTERNA: 'fase interna',
  EXTERNA: 'fase externa',
  ENCERRADA: 'encerrada',
  OUTRA: 'outra'
};
/** Até quantos dias da conclusão prevista a contratação ainda na fase interna (ou não iniciada) fica em risco. */
export const DIAS_DE_RISCO = 60;

/** Ajuste gravado pela gestora (pca_contratacao_execucao). */
export interface AjusteDaExecucao {
  uasg: string;
  numero: string;
  situacao: SituacaoAjustavel;
  motivo: string;
  definidoPorNome: string | null;
  definidoEm: string;
}

/** Ata ou contrato ligado à contratação (v_pca_contratacao_vinculos). */
export interface VinculoDaContratacao {
  id: number;
  uasg: string;
  numero: string;
  tipo: 'ATA' | 'CONTRATO';
  referencia: string;
  numeroInstrumento: string | null;
  uasgInstrumento: string | null;
  objeto: string | null;
  fornecedor: string | null;
  vigenciaFim: string | null;
  valor: number | null;
  faturado: number | null;
  encontrado: boolean;
  vinculadoPorNome: string | null;
  vinculadoEm: string;
}

/** Compra publicada pela UASG (pca_compras), com a ligação da gestora (pca_compra_vinculos). */
export interface CompraDaUasg {
  idCompra: string;
  uasg: string;
  /** Ano da publicação no PNCP. */
  ano: number;
  numeroCompra: string | null;
  anoCompra: number | null;
  modalidade: string | null;
  amparoLegal: string | null;
  processo: string | null;
  objeto: string | null;
  srp: boolean | null;
  valorEstimado: number | null;
  valorHomologado: number | null;
  existeResultado: boolean | null;
  situacao: string | null;
  publicadaEm: string | null;
  excluida: boolean;
  ligacao: {
    numeroContratacao: string | null;
    foraDoPca: boolean;
    justificativa: string | null;
    definidoPorNome: string | null;
    definidoEm: string;
  } | null;
}

export type SituacaoDaCompra = 'SEM_LIGACAO' | 'LIGADA' | 'FORA_DO_PCA';
export const situacaoDaCompra = (c: CompraDaUasg): SituacaoDaCompra =>
  !c.ligacao ? 'SEM_LIGACAO' : c.ligacao.foraDoPca ? 'FORA_DO_PCA' : 'LIGADA';

/** "Pregão - Eletrônico nº 90012/2026". */
export function rotuloDaCompra(c: Pick<CompraDaUasg, 'modalidade' | 'numeroCompra' | 'anoCompra' | 'idCompra'>): string {
  const numero = c.numeroCompra ? `${c.numeroCompra}${c.anoCompra ? `/${c.anoCompra}` : ''}` : c.idCompra;
  return `${c.modalidade ?? 'Compra'} nº ${numero}`;
}

export interface ContratacaoNaExecucao {
  linha: ContratacaoNaConsolidacao;
  fase: FaseNoPgc;
  /** Situação pela fase e pelas datas, antes do ajuste. */
  calculada: SituacaoNaExecucao;
  /** Por que a situação calculada é essa, em uma frase. */
  motivoCalculado: string;
  ajuste: AjusteDaExecucao | null;
  /** A que vale: o ajuste, quando há; senão a calculada. */
  situacao: SituacaoNaExecucao;
  /** Motivo que vai para o relatório: o da gestora, quando há ajuste. */
  motivo: string;
  vinculos: VinculoDaContratacao[];
  /** Compras da UASG ligadas pela gestora a esta contratação (não excluídas na fonte). */
  compras: CompraDaUasg[];
  /** Contratações do PCA seguinte com algum item de mesmo código (para a não realizada reprogramada). */
  noPcaSeguinte: string[];
}

const SEM_ACENTO = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** A "situação da execução" do PGC (medição de 14/12/2026: Edição, Preparação, Em Alteração, Em Intenção de Registro
 * de Preços, Divulgada, Fase Externa, Encerrada; vazio = ainda não iniciada no Compras.gov.br). */
export function faseNoPgc(situacaoExecucao: string | null | undefined): FaseNoPgc {
  const s = SEM_ACENTO(situacaoExecucao ?? '');
  if (!s) return 'NAO_INICIADA';
  if (s.startsWith('encerrad')) return 'ENCERRADA';
  if (s.startsWith('edicao') || s.startsWith('preparacao') || s.startsWith('em alteracao')) return 'INTERNA';
  if (s.includes('intencao de registro') || s.startsWith('divulgad') || s.startsWith('fase externa')) return 'EXTERNA';
  return 'OUTRA';
}

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
const faseNaFrase = (fase: FaseNoPgc, original: string | null) =>
  fase === 'NAO_INICIADA' ? 'ainda não foi iniciada no PGC' : `está em "${original}" no PGC`;

/** Situação pela fase e pelas datas. `hoje` em aaaa-mm-dd (Brasília). */
export function situacaoCalculada(
  c: { anoPca: number; conclusao: string | null; situacaoExecucao: string | null },
  temVinculo: boolean,
  hoje: string,
  compras: CompraDaUasg[] = []
): { situacao: SituacaoNaExecucao; motivo: string } {
  const faseDoPgc = faseNoPgc(c.situacaoExecucao);
  if (faseDoPgc === 'ENCERRADA') return { situacao: 'CONCLUIDA', motivo: 'Encerrada no PGC.' };
  if (temVinculo) return { situacao: 'CONCLUIDA', motivo: 'Ligada a ata ou contrato no sistema.' };
  const comResultado = compras.find((k) => k.existeResultado);
  if (comResultado) return { situacao: 'CONCLUIDA', motivo: `${rotuloDaCompra(comResultado)} com resultado no PNCP.` };
  // Compra publicada: a contratação já saiu da fase interna, ainda que o CSV do PGC esteja atrasado.
  const publicada = compras[0];
  const fase: FaseNoPgc = publicada && (faseDoPgc === 'NAO_INICIADA' || faseDoPgc === 'INTERNA') ? 'EXTERNA' : faseDoPgc;
  const frase = publicada ? `tem compra publicada (${rotuloDaCompra(publicada)}), ainda sem resultado` : faseNaFrase(fase, c.situacaoExecucao);
  if (hoje > `${c.anoPca}-12-31`) {
    return { situacao: 'NAO_REALIZADA', motivo: `O ano de ${c.anoPca} terminou e a contratação ${frase}.` };
  }
  if (c.conclusao && c.conclusao < hoje) {
    return { situacao: 'VENCIDA', motivo: `A conclusão prevista em ${dataBR(c.conclusao)} já passou e a contratação ${frase}.` };
  }
  if (c.conclusao && (fase === 'NAO_INICIADA' || fase === 'INTERNA')) {
    const dias = diasEntre(hoje, c.conclusao);
    if (dias <= DIAS_DE_RISCO) {
      return { situacao: 'EM_RISCO', motivo: `A conclusão está prevista para ${dataBR(c.conclusao)}, em ${dias} dia${dias === 1 ? '' : 's'}, e a contratação ${frase}.` };
    }
  }
  const daCompra = publicada ? ` Compra publicada: ${rotuloDaCompra(publicada)}.` : '';
  if (!c.conclusao) return { situacao: 'EM_DIA', motivo: `Sem data de conclusão no PGC.${daCompra}` };
  return { situacao: 'EM_DIA', motivo: `Conclusão prevista para ${dataBR(c.conclusao)}.${daCompra}` };
}

/** Só entram as contratações do PCA (a devolvida não faz parte dele). */
export const entraNaExecucao = (status: string | null) => !status || !SEM_ACENTO(status).startsWith('devolvid');

export function montarExecucao(
  linhas: ContratacaoNaConsolidacao[],
  ajustes: AjusteDaExecucao[],
  vinculos: VinculoDaContratacao[],
  itensDoPcaSeguinte: ItemDoDfd[],
  itensDoPca: ItemDoDfd[],
  hoje: string,
  compras: CompraDaUasg[] = []
): ContratacaoNaExecucao[] {
  const ajustePor = new Map(ajustes.map((a) => [a.numero, a]));
  const comprasPor = new Map<string, CompraDaUasg[]>();
  for (const k of compras) {
    const n = k.ligacao && !k.ligacao.foraDoPca && !k.excluida ? k.ligacao.numeroContratacao : null;
    if (n) comprasPor.set(n, [...(comprasPor.get(n) ?? []), k]);
  }
  const vinculosPor = new Map<string, VinculoDaContratacao[]>();
  for (const v of vinculos) vinculosPor.set(v.numero, [...(vinculosPor.get(v.numero) ?? []), v]);

  // Código do item → contratações do PCA seguinte com ele.
  const seguintePorCodigo = new Map<string, Set<string>>();
  for (const i of itensDoPcaSeguinte) {
    if (!i.codigoItem || !i.numeroContratacao) continue;
    const chave = `${i.classificacao}:${i.codigoItem}`;
    seguintePorCodigo.set(chave, (seguintePorCodigo.get(chave) ?? new Set()).add(i.numeroContratacao));
  }
  const codigosPor = new Map<string, Set<string>>();
  for (const i of itensDoPca) {
    if (!i.codigoItem || !i.numeroContratacao) continue;
    codigosPor.set(i.numeroContratacao, (codigosPor.get(i.numeroContratacao) ?? new Set()).add(`${i.classificacao}:${i.codigoItem}`));
  }

  return linhas
    .filter((l) => entraNaExecucao(l.contratacao.status))
    .map((linha) => {
      const c = linha.contratacao;
      const vs = vinculosPor.get(c.numero) ?? [];
      const ks = comprasPor.get(c.numero) ?? [];
      const calc = situacaoCalculada(c, vs.length > 0, hoje, ks);
      const ajuste = ajustePor.get(c.numero) ?? null;
      const seguintes = new Set<string>();
      for (const k of codigosPor.get(c.numero) ?? []) for (const n of seguintePorCodigo.get(k) ?? []) seguintes.add(n);
      const faseDoPgc = faseNoPgc(c.situacaoExecucao);
      return {
        linha,
        fase: ks.length && (faseDoPgc === 'NAO_INICIADA' || faseDoPgc === 'INTERNA') ? 'EXTERNA' : faseDoPgc,
        calculada: calc.situacao,
        motivoCalculado: calc.motivo,
        ajuste,
        situacao: ajuste?.situacao ?? calc.situacao,
        motivo: ajuste?.motivo ?? calc.motivo,
        vinculos: vs,
        compras: ks,
        noPcaSeguinte: [...seguintes].sort((a, b) => Number(a.split('/')[0]) - Number(b.split('/')[0]))
      };
    });
}

export interface ResumoDaExecucao {
  contagem: Record<SituacaoNaExecucao, number>;
  valor: Record<SituacaoNaExecucao, number>;
  total: number;
  valorTotal: number;
}

export function resumirExecucao(linhas: ContratacaoNaExecucao[]): ResumoDaExecucao {
  const zero = (): Record<SituacaoNaExecucao, number> => ({ CONCLUIDA: 0, EM_DIA: 0, EM_RISCO: 0, VENCIDA: 0, NAO_REALIZADA: 0 });
  const contagem = zero();
  const valor = zero();
  for (const l of linhas) {
    contagem[l.situacao] += 1;
    valor[l.situacao] += l.linha.resumo.valorTotal;
  }
  return { contagem, valor, total: linhas.length, valorTotal: linhas.reduce((s, l) => s + l.linha.resumo.valorTotal, 0) };
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const ordemDaContratacao = (a: ContratacaoNaExecucao, b: ContratacaoNaExecucao) =>
  (a.linha.contratacao.conclusao ?? '9999').localeCompare(b.linha.contratacao.conclusao ?? '9999') ||
  Number(a.linha.contratacao.numero.split('/')[0]) - Number(b.linha.contratacao.numero.split('/')[0]);

function linhaDoRelatorio(l: ContratacaoNaExecucao, n: number, comSeguinte: boolean, anoSeguinte: number): string {
  const c = l.linha.contratacao;
  const areas = l.linha.resumo.areas.join(', ');
  const partes = [
    `${n}. Contratação ${c.numero} – ${c.titulo}`,
    `   Valor: ${reais(l.linha.resumo.valorTotal)}${areas ? ` · Área${l.linha.resumo.areas.length > 1 ? 's' : ''}: ${areas}` : ''}`,
    `   ${ROTULO_SITUACAO_EXECUCAO[l.situacao]} · Conclusão prevista: ${c.conclusao ? dataBR(c.conclusao) : 'sem data'} · Situação no PGC: ${c.situacaoExecucao ?? 'não iniciada'}`,
    `   Motivo: ${l.motivo}`
  ];
  if (comSeguinte) {
    partes.push(l.noPcaSeguinte.length
      ? `   No PCA ${anoSeguinte}: itens de mesmo código na${l.noPcaSeguinte.length > 1 ? 's contratações' : ' contratação'} ${l.noPcaSeguinte.join(', ')}.`
      : `   No PCA ${anoSeguinte}: nenhum item de mesmo código encontrado.`);
  }
  return partes.join('\n');
}

/**
 * Relatório de riscos (art. 19, § 1º): as contratações em risco e as vencidas, com o motivo. Depois do fim do ano, ou
 * quando a gestora marca alguma, sai também a lista das não realizadas (art. 19, § 3º), com o que já está no PCA
 * seguinte. `posicaoPgc`: data da última carga do CSV, que diz de quando é a fase.
 */
export function textoDoRelatorioDeRiscos(input: {
  ano: number;
  uasg: string;
  hoje: string;
  posicaoPgc: string | null;
  linhas: ContratacaoNaExecucao[];
  pcaSeguinteCarregado: boolean;
  /** Compras da UASG publicadas no ano do PCA (Q11). Ausente: a seção não sai. */
  compras?: CompraDaUasg[];
}): string {
  const { ano, uasg, hoje, posicaoPgc, linhas } = input;
  const r = resumirExecucao(linhas);
  const emRisco = linhas.filter((l) => l.situacao === 'EM_RISCO' || l.situacao === 'VENCIDA').sort(ordemDaContratacao);
  const naoRealizadas = linhas.filter((l) => l.situacao === 'NAO_REALIZADA').sort(ordemDaContratacao);
  const s = (k: SituacaoNaExecucao) => `${r.contagem[k]} (${reais(r.valor[k])})`;

  const texto: string[] = [
    `RELATÓRIO DE RISCOS DO PLANO DE CONTRATAÇÕES ANUAL ${ano} – UASG ${uasg}`,
    '',
    `Data: ${dataBR(hoje)}.${posicaoPgc ? ` Fases das contratações conforme o PGC em ${dataBR(posicaoPgc)}.` : ''}`,
    '',
    `Em atenção ao art. 19 do Decreto nº 10.947/2022, apresenta-se a situação das contratações do PCA ${ano} e as que correm risco de não serem concluídas até o fim do exercício.`,
    '',
    `Resumo: ${plural(r.total, 'contratação', 'contratações')} (${reais(r.valorTotal)}). Concluídas: ${s('CONCLUIDA')}. Em dia: ${s('EM_DIA')}. Em risco: ${s('EM_RISCO')}. Vencidas: ${s('VENCIDA')}. Não realizadas: ${s('NAO_REALIZADA')}.`,
    ''
  ];
  if (emRisco.length) {
    texto.push(`CONTRATAÇÕES EM RISCO DE NÃO CONCLUSÃO NO EXERCÍCIO (${emRisco.length})`, '');
    emRisco.forEach((l, i) => texto.push(linhaDoRelatorio(l, i + 1, false, ano + 1), ''));
  } else {
    texto.push('Não há contratações em risco de não conclusão no exercício.', '');
  }
  if (naoRealizadas.length) {
    texto.push(`CONTRATAÇÕES NÃO REALIZADAS (art. 19, § 3º) (${naoRealizadas.length})`, '');
    naoRealizadas.forEach((l, i) => texto.push(linhaDoRelatorio(l, i + 1, input.pcaSeguinteCarregado, ano + 1), ''));
    texto.push(input.pcaSeguinteCarregado
      ? `As não realizadas devem ser justificadas e, mantida a necessidade, incluídas no PCA ${ano + 1}.`
      : `As não realizadas devem ser justificadas e, mantida a necessidade, incluídas no PCA ${ano + 1} (ainda não carregado no sistema).`, '');
  }
  if (input.compras) {
    const doAno = input.compras.filter((k) => !k.excluida);
    const fora = doAno.filter((k) => situacaoDaCompra(k) === 'FORA_DO_PCA');
    const sem = doAno.filter((k) => situacaoDaCompra(k) === 'SEM_LIGACAO');
    const linhaDaCompra = (k: CompraDaUasg, n: number) => [
      `${n}. ${rotuloDaCompra(k)}${k.processo ? ` – Processo ${k.processo}` : ''}`,
      `   ${k.objeto ?? 'sem objeto na fonte'}`,
      `   Valor estimado: ${k.valorEstimado != null ? reais(k.valorEstimado) : 'não informado'}${k.publicadaEm ? ` · Publicada em ${dataBR(k.publicadaEm)}` : ''}${k.amparoLegal ? ` · ${k.amparoLegal}` : ''}`,
      ...(k.ligacao?.justificativa && k.ligacao.foraDoPca ? [`   Justificativa: ${k.ligacao.justificativa}`] : [])
    ].join('\n');
    if (fora.length) {
      texto.push(`CONTRATAÇÕES FORA DO PCA (${fora.length})`, '');
      fora.forEach((k, i) => texto.push(linhaDaCompra(k, i + 1), ''));
    }
    if (sem.length) {
      texto.push(`COMPRAS PUBLICADAS EM ${ano} AINDA NÃO LIGADAS AO PCA (${sem.length})`, '');
      sem.forEach((k, i) => texto.push(linhaDaCompra(k, i + 1), ''));
    }
  }
  return texto.join('\n').replace(/\n+$/, '\n');
}
