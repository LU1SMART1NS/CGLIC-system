import type { ItemDoDfd } from '../services/pcaService';
import type { ClassificacaoDoItem } from './pcaCsv';

/**
 * Detector do PCA (entrega 2, migration 336): regras de qualidade da base de conhecimento (seção 5) calculadas na
 * tela, a cada leitura, como os avisos do sistema. Não há tabela de achados: "resolvido" é a regra parar de disparar;
 * "aceito com motivo" é a chave do achado em avisos_resolvidos (tipo PCA). A chave embute o que faz o achado voltar.
 *
 * Fora desta versão: Q4 (o CSV não traz a descrição do objeto; entra com o PCA publicado, entrega 4), Q5 e Q6 (sem
 * fonte), Q10 e Q11 (entrega 6).
 */

export type RegraPca = 'Q1' | 'Q2' | 'Q3' | 'Q7' | 'Q8' | 'Q9';
/** DEVOLVER: motivo de devolução (manual, 9.2). ALERTA: conferir. SUGESTAO: agregação, para a consolidação. */
export type GravidadePca = 'DEVOLVER' | 'ALERTA' | 'SUGESTAO';

export const ROTULO_REGRA: Record<RegraPca, string> = {
  Q1: 'Item só na classe',
  Q2: 'Item só no PDM',
  Q3: 'DFD só com itens genéricos',
  Q7: 'Data concentrada',
  Q8: 'Ata vigente com saldo',
  Q9: 'Mesma demanda em outra área'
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
  /** Item do DFD; nulo nos achados do DFD inteiro (Q3, Q7). */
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
}

/** Q7: quantos DFDs da mesma área na mesma data viram alerta (decisão de 10/12/2026). */
export const DFDS_NA_MESMA_DATA = 5;

const ROTULO_CLASSIFICACAO: Record<ClassificacaoDoItem, string> = { MATERIAL: 'material', SERVICO: 'serviço' };

const itemDaChave = (i: ItemDoAchado) => `${i.classificacao}-${i.numeroItem}`;
const chave = (uasg: string, dfd: string, regra: RegraPca, item: ItemDoAchado | null, assinatura: string) =>
  ['PCA', uasg, dfd, regra, ...(item ? [itemDaChave(item)] : []), assinatura].join('::');

/** dd/mm/aaaa de uma data ISO (aaaa-mm-dd), sem fuso. */
export function dataBR(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

const dataDoDfd = (itens: ItemDoDfd[]) => itens.map((i) => i.dataConclusaoDfd).find((d): d is string => Boolean(d)) ?? null;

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
 * Achados de um PCA (itens de uma UASG num ano). As atas da Q8 vêm de v_pca_itens_com_ata. Ordem: por DFD, os do DFD
 * inteiro primeiro, depois os dos itens.
 */
export function detectarAchadosPca(itens: ItemDoDfd[], atas: AtaDoItemPca[] = []): AchadoPca[] {
  const porDfd = itensPorDfd(itens);

  // Q7: DFDs por área e data.
  const dfdsPorAreaData = new Map<string, Set<string>>();
  for (const [k, lista] of porDfd) {
    const data = dataDoDfd(lista);
    if (!data) continue;
    const grupo = `${lista[0].area}::${data}`;
    const s = dfdsPorAreaData.get(grupo) ?? new Set<string>();
    s.add(k);
    dfdsPorAreaData.set(grupo, s);
  }

  // Q8: atas por item.
  const atasPorItem = new Map<string, AtaDoItemPca[]>();
  for (const a of atas) {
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

    // Q7: virada do ano ou muitos DFDs da área na mesma data.
    const data = dataDoDfd(lista);
    if (data) {
      const viradaDoAno = /-(01-01|12-31)$/.test(data);
      const naMesmaData = dfdsPorAreaData.get(`${lista[0].area}::${data}`)?.size ?? 0;
      if (viradaDoAno || naMesmaData >= DFDS_NA_MESMA_DATA) {
        const partes = [
          ...(viradaDoAno ? [`data pretendida em ${dataBR(data)}, na virada do ano`] : []),
          ...(naMesmaData >= DFDS_NA_MESMA_DATA ? [`${naMesmaData} DFDs da mesma área com a data ${dataBR(data)}`] : [])
        ];
        achados.push({
          chave: chave(uasg, numeroDfd, 'Q7', null, data),
          regra: 'Q7', gravidade: 'ALERTA', uasg, numeroDfd, item: null,
          detalhe: partes.join('; ')
        });
      }
    }

    for (const i of lista) {
      const item = { classificacao: i.classificacao, numeroItem: i.numeroItem };
      const generico = q1q2(i);
      if (generico) achados.push(generico);

      const comAta = atasPorItem.get(`${uasg}::${numeroDfd}::${itemDaChave(item)}`);
      if (comAta?.length) {
        const [primeira] = [...comAta].sort((a, b) => b.saldoDisponivel - a.saldoDisponivel);
        const porPdm = primeira.comparadoPor === 'PDM';
        const outras = comAta.length - 1;
        achados.push({
          chave: chave(uasg, numeroDfd, 'Q8', item, `${primeira.numeroAta}-${primeira.uasgAta}-${primeira.numeroItemAta}`),
          regra: 'Q8', gravidade: 'ALERTA', uasg, numeroDfd, item,
          detalhe: `${porPdm ? 'mesmo PDM do' : 'tem'} item ${Number(primeira.numeroItemAta) || primeira.numeroItemAta} da ata ${primeira.numeroAta}, vigente e com saldo${outras > 0 ? ` (e mais ${outras} ${outras === 1 ? 'ata' : 'atas'})` : ''}`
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
 * (alerta ou sugestão aberta) > apto. Aberto = não aceito com motivo.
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
      : abertos.length > 0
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
      `Há ata de registro de preços da SENASP vigente e com saldo para o objeto: ${linhas.join('; ')}. Avalie o uso da ata antes de prever nova contratação (Decreto nº 10.947/2022, art. 5º, I e IV).`
    );
  }

  const data = achados.find((a) => a.regra === 'Q7');
  if (data) {
    paragrafos.push(`A data pretendida para a conclusão parece concentrada (${data.detalhe}). Informe a data em que a contratação é de fato necessária ou registre o fundamento (Decreto nº 10.947/2022, art. 8º, V).`);
  }

  paragrafos.push(input.prazoReenvio ? `Reenvie até ${dataBR(input.prazoReenvio)}.` : 'Reenvie após os ajustes.');
  return paragrafos.join('\n\n');
}
