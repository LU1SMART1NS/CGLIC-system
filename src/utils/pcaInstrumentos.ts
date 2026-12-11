import type { ClassificacaoDoItem } from './pcaCsv';
import type { AtaDoItemPca } from './pcaDetector';

/**
 * Atas e contratos dos itens do PCA (entrega 2b, migration 339). Decisões de 11/12/2026:
 * - atas e contratos vigentes em algum dia do ano do PCA, de qualquer UASG (não só da UASG consultada);
 * - o contrato só informa, com o link: não muda a situação do DFD (muitos DFDs são a nova contratação de um contrato
 *   que está acabando);
 * - a ata com o mesmo código CATMAT/CATSER também é a Q8 (alerta); a do mesmo PDM é "item parecido" e só informa.
 */

/** Item do PCA com contrato vigente no ano do PCA (v_pca_itens_com_contrato). */
export interface ContratoDoItemPca {
  uasg: string;
  numeroDfd: string;
  classificacao: ClassificacaoDoItem;
  numeroItem: number;
  contractKey: string;
  uasgContrato: string;
  numeroContrato: string;
  fornecedor: string | null;
  numeroItemContrato: number | null;
  vigenciaFim: string | null;
}

export type TipoInstrumentoPca = 'ATA' | 'CONTRATO';

export interface InstrumentoPca {
  tipo: TipoInstrumentoPca;
  /** Identifica o instrumento (a mesma ata em dois itens do DFD aparece uma vez na lista do DFD). */
  chave: string;
  /** "Ata 00042/2026" ou "Contrato 00051/2021". */
  rotulo: string;
  uasg: string;
  /** Ata 360 (ou o item da ata, quando é um só) ou Contrato 360. */
  rota: string;
  /** Ata só pelo PDM: item parecido, não o mesmo item. */
  parecido: boolean;
  vigenciaFim: string | null;
  /** Itens do DFD ligados a este instrumento ("material 1", "serviço 2"). */
  itens: string[];
}

const ROTULO_CLASSIFICACAO: Record<ClassificacaoDoItem, string> = { MATERIAL: 'material', SERVICO: 'serviço' };

/** Chave do item do DFD, a mesma nos dois mapas. */
export const chaveDoItemPca = (numeroDfd: string, classificacao: ClassificacaoDoItem, numeroItem: number) =>
  `${numeroDfd}::${classificacao}-${numeroItem}`;

/** Mesmos endereços de buildAtaPath e buildAtaItemPath (src/hooks/useAta.ts), sem trazer o hook para cá. */
const rotaDaAta = (numeroAta: string, uasg: string, numeroItem?: string) =>
  `/atas/detalhe/${encodeURIComponent(`${numeroAta}-${uasg}`)}${numeroItem ? `/itens/${encodeURIComponent(numeroItem)}` : ''}`;
const rotaDoContrato = (contractKey: string) => `/contratos/${encodeURIComponent(contractKey)}`;

interface Ligacao {
  instrumento: Omit<InstrumentoPca, 'itens' | 'rota'>;
  /** Rota para o item do instrumento, quando há. */
  rotaDoItem: string;
  rotaGeral: string;
  item: string;
  chaveItem: string;
  numeroDfd: string;
}

function ligacoes(atas: AtaDoItemPca[], contratos: ContratoDoItemPca[]): Ligacao[] {
  const l: Ligacao[] = [];
  for (const a of atas) {
    l.push({
      instrumento: {
        tipo: 'ATA',
        chave: `ATA::${a.numeroAta}-${a.uasgAta}`,
        rotulo: `Ata ${a.numeroAta}`,
        uasg: a.uasgAta,
        parecido: a.comparadoPor === 'PDM',
        vigenciaFim: a.vigenciaFim ?? null
      },
      rotaDoItem: rotaDaAta(a.numeroAta, a.uasgAta, a.numeroItemAta),
      rotaGeral: rotaDaAta(a.numeroAta, a.uasgAta),
      item: `${ROTULO_CLASSIFICACAO[a.classificacao]} ${a.numeroItem}`,
      chaveItem: chaveDoItemPca(a.numeroDfd, a.classificacao, a.numeroItem),
      numeroDfd: a.numeroDfd
    });
  }
  for (const c of contratos) {
    l.push({
      instrumento: {
        tipo: 'CONTRATO',
        chave: `CONTRATO::${c.contractKey}`,
        rotulo: `Contrato ${c.numeroContrato}`,
        uasg: c.uasgContrato,
        parecido: false,
        vigenciaFim: c.vigenciaFim
      },
      rotaDoItem: rotaDoContrato(c.contractKey),
      rotaGeral: rotaDoContrato(c.contractKey),
      item: `${ROTULO_CLASSIFICACAO[c.classificacao]} ${c.numeroItem}`,
      chaveItem: chaveDoItemPca(c.numeroDfd, c.classificacao, c.numeroItem),
      numeroDfd: c.numeroDfd
    });
  }
  return l;
}

/** Ordem: atas do mesmo item, contratos, atas de item parecido; depois pelo rótulo. */
const peso = (i: Pick<InstrumentoPca, 'tipo' | 'parecido'>) => (i.parecido ? 2 : i.tipo === 'ATA' ? 0 : 1);
const ordenar = (lista: InstrumentoPca[]) =>
  lista.sort((a, b) => peso(a) - peso(b) || a.rotulo.localeCompare(b.rotulo, 'pt-BR') || a.uasg.localeCompare(b.uasg));

/** Junta as ligações por grupo (DFD ou item), uma linha por instrumento. Ata pelo código prevalece sobre pelo PDM. */
function agrupar(l: Ligacao[], grupoDe: (x: Ligacao) => string, rotaDe: (itens: Ligacao[]) => string): Map<string, InstrumentoPca[]> {
  const porGrupo = new Map<string, Map<string, Ligacao[]>>();
  for (const x of l) {
    const g = grupoDe(x);
    const doGrupo = porGrupo.get(g) ?? new Map<string, Ligacao[]>();
    doGrupo.set(x.instrumento.chave, [...(doGrupo.get(x.instrumento.chave) ?? []), x]);
    porGrupo.set(g, doGrupo);
  }
  const saida = new Map<string, InstrumentoPca[]>();
  for (const [g, doGrupo] of porGrupo) {
    const lista: InstrumentoPca[] = [];
    for (const ls of doGrupo.values()) {
      lista.push({
        ...ls[0].instrumento,
        parecido: ls.every((x) => x.instrumento.parecido),
        rota: rotaDe(ls),
        itens: [...new Set(ls.map((x) => x.item))]
      });
    }
    saida.set(g, ordenar(lista));
  }
  return saida;
}

/**
 * Atas e contratos por DFD (número do DFD → instrumentos). A ata ligada a um só item do instrumento abre direto no
 * item; ligada a vários, abre a Ata 360.
 */
export function instrumentosPorDfd(atas: AtaDoItemPca[], contratos: ContratoDoItemPca[]): Map<string, InstrumentoPca[]> {
  return agrupar(ligacoes(atas, contratos), (x) => x.numeroDfd, (ls) => (new Set(ls.map((x) => x.rotaDoItem)).size === 1 ? ls[0].rotaDoItem : ls[0].rotaGeral));
}

/** Atas e contratos por item do DFD (chaveDoItemPca → instrumentos), com a ata aberta no item dela. */
export function instrumentosPorItem(atas: AtaDoItemPca[], contratos: ContratoDoItemPca[]): Map<string, InstrumentoPca[]> {
  return agrupar(ligacoes(atas, contratos), (x) => x.chaveItem, (ls) => ls[0].rotaDoItem);
}
