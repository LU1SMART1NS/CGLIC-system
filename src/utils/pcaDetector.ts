import type { ItemDoDfd } from '../services/pcaService';
import type { ClassificacaoDoItem } from './pcaCsv';

/**
 * Detector do PCA (entrega 2, migration 338): regras de qualidade da base de conhecimento (seção 5) calculadas na
 * tela, a cada leitura, como os avisos do sistema. Não há tabela de achados: "resolvido" é a regra parar de disparar;
 * "aceito com motivo" é a chave do achado em avisos_resolvidos (tipo PCA). A chave embute o que faz o achado voltar.
 *
 * Fora desta versão: Q4 (o CSV não traz a descrição do objeto; entra com o PCA publicado, entrega 4), Q5 e Q6 (sem
 * fonte), Q10 e Q11 (entrega 6).
 *
 * Entrega 2b (decisões de 11/12/2026): a Q7 (data de conclusão concentrada) saiu da triagem e vai para a consolidação
 * (entrega 3), como carga de trabalho da CGLIC por mês: não é defeito do DFD a devolver. Na Q8 só a ata com o mesmo
 * código CATMAT/CATSER vira alerta; a do mesmo PDM é "item parecido" e só aparece em Atas e contratos
 * (src/utils/pcaInstrumentos.ts), como os contratos. A sugestão da Q9 não muda a situação do DFD.
 */

export type RegraPca = 'Q1' | 'Q2' | 'Q3' | 'Q8' | 'Q9' | 'Q10';
/**
 * DEVOLVER: motivo de devolução (manual, 9.2). ALERTA: conferir (põe o DFD em Atenção). SUGESTAO: agregação, para a
 * consolidação (não muda a situação do DFD nem entra no despacho).
 */
export type GravidadePca = 'DEVOLVER' | 'ALERTA' | 'SUGESTAO';

export const ROTULO_REGRA: Record<RegraPca, string> = {
  Q1: 'Item só na classe',
  Q2: 'Item só no PDM',
  Q3: 'DFD só com itens genéricos',
  Q8: 'Ata vigente com saldo',
  Q9: 'Mesma demanda em outra área',
  Q10: 'Valor fora da referência'
};

export const ROTULO_GRAVIDADE: Record<GravidadePca, string> = {
  DEVOLVER: 'Devolver',
  ALERTA: 'Alerta',
  SUGESTAO: 'Sugestão'
};

export interface ItemDoAchado {
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
}

export interface AchadoPca {
  /** Chave em avisos_resolvidos: PCA::<uasg>::<dfd>::<regra>[::<classificação>-<item>]::<assinatura>. */
  chave: string;
  regra: RegraPca;
  gravidade: GravidadePca;
  uasg: string;
  numeroDfd: string;
  /** Item do DFD; nulo nos achados do DFD inteiro (Q3). */
  item: ItemDoAchado | null;
  /** Frase curta para a lista e para o despacho. */
  detalhe: string;
}

/** Item do PCA com ata vigente da SENASP com saldo (v_pca_itens_com_ata). */
export interface AtaDoItemPca {
  uasg: string;
  numeroDfd: string;
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
  comparadoPor: 'CODIGO' | 'PDM';
  numeroAta: string;
  uasgAta: string;
  numeroItemAta: string;
  saldoDisponivel: number;
  /** Fim da vigência da ata (aaaa-mm-dd). */
  vigenciaFim?: string | null;
}

/** Preço do mesmo item no PCA de outros órgãos (pca_precos_referencia, migration 348). */
export interface PrecoDeReferencia {
  anoPca: number;
  classificacao: ClassificacaoDoItem;
  codigoItem: string;
  mediana: number;
  minimo: number;
  maximo: number;
  orgaos: number;
}

/** Q10 (decisão de 14/12/2026): só com 3 órgãos ou mais e só nos extremos (5 vezes acima ou abaixo da mediana). */
export const Q10_MIN_ORGAOS = 3;
export const Q10_FATOR = 5;
export const chavePrecoDoItem = (classificacao: ClassificacaoDoItem, codigoItem: string) => `${classificacao}:${codigoItem}`;

/** A referência que vale para o item (com código e 3 órgãos ou mais), ou nula. */
export function referenciaDoItem(i: Pick<ItemDoDfd, 'classificacao' | 'codigoItem'>, precos: Map<string, PrecoDeReferencia>): PrecoDeReferencia | null {
  const p = i.codigoItem ? precos.get(chavePrecoDoItem(i.classificacao, i.codigoItem)) : undefined;
  return p && p.orgaos >= Q10_MIN_ORGAOS ? p : null;
}

/** Quantas vezes o valor unitário do item está da mediana (acima: > 1; abaixo: < 1); nulo sem valor ou referência. */
export function razaoDaReferencia(valorUnitario: number | null, ref: PrecoDeReferencia | null): number | null {
  return ref && valorUnitario && valorUnitario > 0 && ref.mediana > 0 ? valorUnitario / ref.mediana : null;
}

const reaisQ10 = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const vezes = (r: number) => r.toLocaleString('pt-BR', { maximumFractionDigits: r >= 10 ? 0 : 1 });

const ROTULO_CLASSIFICACAO: Record<ClassificacaoDoItem, string> = { MATERIAL: 'material', SERVICO: 'serviço' };

const itemDaChave = (i: ItemDoAchado) => `${i.classificacao}-${i.numeroItem}`;
const chave = (uasg: string, dfd: string, regra: RegraPca, item: ItemDoAchado | null, assinatura: string) =>
  ['PCA', uasg, dfd, regra, ...(item ? [itemDaChave(item)] : []), assinatura].join('::');

/** dd/mm/aaaa de uma data ISO (aaaa-mm-dd), sem fuso. */
export function dataBR(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Agrupa os itens por DFD (UASG + número), na ordem em que aparecem. */
export function itensPorDfd(itens: ItemDoDfd[]): Map<string, ItemDoDfd[]> {
  const mapa = new Map<string, ItemDoDfd[]>();
  for (const i of itens) {
    const k = `${i.uasg}::${i.numeroDfd}`;
    const lista = mapa.get(k);
    if (lista) lista.push(i);
    else mapa.set(k, [i]);
  }
  return mapa;
}

function q1q2(i: ItemDoDfd): AchadoPca | null {
  if (i.nivel === 'ITEM') return null;
  const item = { classificacao: i.classificacao, numeroItem: i.numeroItem };
  if (i.nivel === 'CLASSE') {
    const classe = [i.codigoClasse, i.nomeClasse].filter(Boolean).join(' – ');
    return {
      chave: chave(i.uasg, i.numeroDfd, 'Q1', item, `CLASSE-${i.codigoClasse ?? ''}`),
      regra: 'Q1', gravidade: 'DEVOLVER', uasg: i.uasg, numeroDfd: i.numeroDfd, item,
      detalhe: `registrado só na classe${classe ? ` ${classe}` : ''}`
    };
  }
  const pdm = [i.codigoPdm, i.nomePdm].filter(Boolean).join(' – ');
  return {
    chave: chave(i.uasg, i.numeroDfd, 'Q2', item, `PDM-${i.codigoPdm ?? ''}`),
    regra: 'Q2', gravidade: 'DEVOLVER', uasg: i.uasg, numeroDfd: i.numeroDfd, item,
    detalhe: `registrado só no PDM${pdm ? ` ${pdm}` : ''}`
  };
}

/** Grupo da Q9: mesmo código (na mesma classificação) ou, sem código, mesmo PDM de material. */
function grupoQ9(i: ItemDoDfd): string | null {
  if (i.codigoItem) return `CODIGO:${i.classificacao}:${i.codigoItem}`;
  if (i.classificacao === 'MATERIAL' && i.codigoPdm) return `PDM:${i.codigoPdm}`;
  return null;
}

/**
 * Achados de um PCA (itens de uma UASG num ano). As atas da Q8 vêm de v_pca_itens_com_ata (vigentes no ano do PCA, de
 * qualquer UASG, migration 339); só as do mesmo código contam. Ordem: por DFD, os do DFD inteiro primeiro, depois os
 * dos itens.
 */
export function detectarAchadosPca(itens: ItemDoDfd[], atas: AtaDoItemPca[] = [], precos: PrecoDeReferencia[] = []): AchadoPca[] {
  const porDfd = itensPorDfd(itens);
  const precoPor = new Map(precos.map((p) => [chavePrecoDoItem(p.classificacao, p.codigoItem), p]));

  // Q8: atas por item, só as do mesmo código (a do mesmo PDM é item parecido, não alerta).
  const atasPorItem = new Map<string, AtaDoItemPca[]>();
  for (const a of atas) {
    if (a.comparadoPor !== 'CODIGO') continue;
    const k = `${a.uasg}::${a.numeroDfd}::${a.classificacao}-${a.numeroItem}`;
    const lista = atasPorItem.get(k) ?? [];
    lista.push(a);
    atasPorItem.set(k, lista);
  }

  // Q9: áreas por grupo (código ou PDM).
  const areasPorGrupo = new Map<string, Set<string>>();
  for (const i of itens) {
    const g = grupoQ9(i);
    if (!g) continue;
    const s = areasPorGrupo.get(g) ?? new Set<string>();
    s.add(i.siglaArea ?? i.area);
    areasPorGrupo.set(g, s);
  }

  const achados: AchadoPca[] = [];
  for (const lista of porDfd.values()) {
    const { uasg, numeroDfd } = lista[0];

    // Q3: todos os itens genéricos.
    const genericos = lista.filter((i) => i.nivel !== 'ITEM').length;
    if (genericos === lista.length) {
      achados.push({
        chave: chave(uasg, numeroDfd, 'Q3', null, `${genericos}`),
        regra: 'Q3', gravidade: 'DEVOLVER', uasg, numeroDfd, item: null,
        detalhe: lista.length === 1 ? 'o único item está em nível genérico' : `todos os ${lista.length} itens estão em nível genérico`
      });
    }

    for (const i of lista) {
      const item = { classificacao: i.classificacao, numeroItem: i.numeroItem };
      const generico = q1q2(i);
      if (generico) achados.push(generico);

      const comAta = atasPorItem.get(`${uasg}::${numeroDfd}::${itemDaChave(item)}`);
      if (comAta?.length) {
        const [primeira] = [...comAta].sort((a, b) => b.saldoDisponivel - a.saldoDisponivel);
        const outras = comAta.length - 1;
        // A chave do aceito usa a ata de menor identidade, não a de maior saldo: o saldo muda com o consumo, e a troca
        // de ata na chave faria o achado aceito voltar sem nada novo no PCA.
        const [daChave] = [...comAta].map((a) => `${a.numeroAta}-${a.uasgAta}-${a.numeroItemAta}`).sort();
        achados.push({
          chave: chave(uasg, numeroDfd, 'Q8', item, daChave),
          regra: 'Q8', gravidade: 'ALERTA', uasg, numeroDfd, item,
          detalhe: `tem item ${Number(primeira.numeroItemAta) || primeira.numeroItemAta} da ata ${primeira.numeroAta}, vigente no ano do PCA e com saldo${outras > 0 ? ` (e mais ${outras} ${outras === 1 ? 'ata' : 'atas'})` : ''}`
        });
      }

      // Q10: valor unitário 5 vezes acima ou abaixo da mediana de 3 órgãos ou mais. A chave leva o valor do item: a
      // mediana muda toda semana, e o aceito só volta se o valor do item mudar.
      const ref = referenciaDoItem(i, precoPor);
      const razao = razaoDaReferencia(i.valorUnitario, ref);
      if (ref && razao && (razao > Q10_FATOR || razao < 1 / Q10_FATOR)) {
        achados.push({
          chave: chave(uasg, numeroDfd, 'Q10', item, `${Math.round((i.valorUnitario as number) * 100)}`),
          regra: 'Q10', gravidade: 'ALERTA', uasg, numeroDfd, item,
          detalhe: `valor unitário de ${reaisQ10(i.valorUnitario as number)} é ${razao > 1 ? `${vezes(razao)} vezes a` : `${vezes(1 / razao)} vezes menor que a`} mediana de ${reaisQ10(ref.mediana)} no PCA de ${ref.orgaos} outros órgãos`
        });
      }

      const grupo = grupoQ9(i);
      const areas = grupo ? areasPorGrupo.get(grupo) : undefined;
      if (grupo && areas && areas.size > 1) {
        const outrasAreas = [...areas].filter((a) => a !== (i.siglaArea ?? i.area)).sort();
        achados.push({
          chave: chave(uasg, numeroDfd, 'Q9', item, grupo.replace(/:/g, '-')),
          regra: 'Q9', gravidade: 'SUGESTAO', uasg, numeroDfd, item,
          detalhe: `${grupo.startsWith('CODIGO') ? 'mesmo código' : 'mesmo PDM'} pedido também por ${outrasAreas.join(', ')}`
        });
      }
    }
  }
  return achados;
}

export type SituacaoDfdPca = 'DEVOLVER' | 'DEVOLVIDO' | 'ATENCAO' | 'APTO';

export const ROTULO_SITUACAO: Record<SituacaoDfdPca, string> = {
  DEVOLVER: 'Devolver',
  DEVOLVIDO: 'Devolvido',
  ATENCAO: 'Atenção',
  APTO: 'Apto'
};

/** Devolução registrada (v_pca_devolucoes). */
export interface DevolucaoPca {
  id: string;
  uasg: string;
  numeroDfd: string;
  devolvidoEm: string;
  prazoReenvio: string | null;
  despacho: string;
  achados: string[];
  registradoPorNome: string | null;
  registradoEm: string;
  reenviadoEm: string | null;
}

export interface SituacaoDoDfd {
  situacao: SituacaoDfdPca;
  /** Houve devolução e o DFD voltou numa carga seguinte. */
  reenviado: boolean;
  /** Devolvido e ainda não reenviado, com o prazo de reenvio vencido. */
  prazoVencido: boolean;
  abertos: AchadoPca[];
  devolucao: DevolucaoPca | null;
}

/**
 * Situação do DFD na triagem: devolvido (aguardando reenvio) > devolver (achado de devolução aberto) > atenção
 * (alerta aberto) > apto. A sugestão (Q9) não muda a situação. Aberto = não aceito com motivo.
 */
export function situacaoDoDfd(
  achadosDoDfd: AchadoPca[],
  devolucoesDoDfd: DevolucaoPca[],
  aceitos: ReadonlySet<string>,
  hoje: string
): SituacaoDoDfd {
  const abertos = achadosDoDfd.filter((a) => !aceitos.has(a.chave));
  const devolucao = [...devolucoesDoDfd].sort((a, b) => b.registradoEm.localeCompare(a.registradoEm))[0] ?? null;
  const aguardando = Boolean(devolucao && !devolucao.reenviadoEm);
  const situacao: SituacaoDfdPca = aguardando
    ? 'DEVOLVIDO'
    : abertos.some((a) => a.gravidade === 'DEVOLVER')
      ? 'DEVOLVER'
      : abertos.some((a) => a.gravidade === 'ALERTA')
        ? 'ATENCAO'
        : 'APTO';
  return {
    situacao,
    reenviado: Boolean(devolucao?.reenviadoEm),
    prazoVencido: aguardando && Boolean(devolucao?.prazoReenvio && devolucao.prazoReenvio < hoje),
    abertos,
    devolucao
  };
}

/** "1", "1 e 3", "1, 3 e 5". */
function listaDeNumeros(numeros: number[]): string {
  const n = [...new Set(numeros)].sort((a, b) => a - b).map(String);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`;
}

function itensDaRegra(achados: AchadoPca[], regra: RegraPca): string[] {
  const porClassificacao = new Map<ClassificacaoDoItem, number[]>();
  for (const a of achados) {
    if (a.regra !== regra || !a.item) continue;
    const l = porClassificacao.get(a.item.classificacao) ?? [];
    l.push(a.item.numeroItem);
    porClassificacao.set(a.item.classificacao, l);
  }
  return [...porClassificacao.entries()].map(([c, ns]) => `${ns.length === 1 ? 'o item' : 'os itens'} ${listaDeNumeros(ns)} (${ROTULO_CLASSIFICACAO[c]})`);
}

const juntar = (partes: string[]) => (partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`);
const comMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Despacho de devolução no texto do modelo do manual (seção 9.2): critério, o que corrigir e prazo de reenvio.
 * Recebe os achados escolhidos; as sugestões (Q9) não entram, são assunto da consolidação.
 */
export function textoDoDespacho(input: { numeroDfd: string; achados: AchadoPca[]; prazoReenvio: string | null }): string {
  const achados = input.achados.filter((a) => a.gravidade !== 'SUGESTAO');
  const paragrafos: string[] = [`DFD ${input.numeroDfd} devolvido para ajuste.`];

  const q3 = achados.find((a) => a.regra === 'Q3');
  const classe = itensDaRegra(achados, 'Q1');
  const pdm = itensDaRegra(achados, 'Q2');
  if (classe.length || pdm.length) {
    const frases: string[] = [];
    if (classe.length) frases.push(`${comMaiuscula(juntar(classe))} ${classe.length === 1 && classe[0].startsWith('o item') ? 'está registrado' : 'estão registrados'} apenas no nível da classe ou do grupo`);
    if (pdm.length) frases.push(`${classe.length ? juntar(pdm) : comMaiuscula(juntar(pdm))} ${pdm.length === 1 && pdm[0].startsWith('o item') ? 'está registrado' : 'estão registrados'} apenas no nível do PDM`);
    paragrafos.push(
      `${q3 ? `${comMaiuscula(q3.detalhe)}. ` : ''}${frases.join('; ')}. Inclua cada item no nível do item CATMAT/CATSER, com unidade, quantidade e valor unitário, ou registre no acompanhamento o motivo de manter o nível genérico (Portaria MJSP nº 405/2020, art. 14).`
    );
  }

  const comAta = achados.filter((a) => a.regra === 'Q8' && a.item);
  if (comAta.length) {
    const linhas = comAta.map((a) => `item ${a.item!.numeroItem} (${ROTULO_CLASSIFICACAO[a.item!.classificacao]}): ${a.detalhe}`);
    paragrafos.push(
      `Há ata de registro de preços da SENASP vigente no ano do PCA e com saldo para o mesmo item: ${linhas.join('; ')}. Avalie o uso da ata antes de prever nova contratação (Decreto nº 10.947/2022, art. 5º, I e IV).`
    );
  }

  paragrafos.push(input.prazoReenvio ? `Reenvie até ${dataBR(input.prazoReenvio)}.` : 'Reenvie após os ajustes.');
  return paragrafos.join('\n\n');
}
