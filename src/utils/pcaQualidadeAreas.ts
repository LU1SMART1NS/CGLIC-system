import type { ItemDoDfd } from '../services/pcaService';
import type { DevolucaoPca } from './pcaDetector';

/**
 * Qualidade por área ao longo dos ciclos (entrega 6a; decisão de 14/12/2026): por área requisitante e por PCA, DFDs,
 * itens, valor e percentual de itens genéricos (no PDM ou só na classe: Q1 a Q3), mais as devoluções registradas e os
 * achados aceitos com motivo. "Inclusões fora do prazo" ficou de fora: o CSV não traz a data de envio do DFD.
 */

export interface CicloDaArea {
  dfds: number;
  itens: number;
  genericos: number;
  /** Percentual de itens genéricos (0 a 100), arredondado; null sem itens. */
  percentualGenericos: number | null;
  valor: number;
  devolucoes: number;
  aceitos: number;
}

export interface QualidadeDaArea {
  /** Sigla da unidade ligada (Ajustes › Áreas) ou o nome do PGC. */
  area: string;
  /** Nome no PGC (o mesmo de `area` quando não está ligada). */
  areaPgc: string;
  porAno: Map<number, CicloDaArea>;
  /** Diferença em pontos percentuais do penúltimo para o último PCA com itens; null com menos de dois. */
  variacao: number | null;
}

const vazio = (): CicloDaArea => ({ dfds: 0, itens: 0, genericos: 0, percentualGenericos: null, valor: 0, devolucoes: 0, aceitos: 0 });

/** O DFD da chave do achado aceito: PCA::<uasg>::<dfd>::<regra>... (pcaDetector). */
export function dfdDaChaveAceita(chave: string): { uasg: string; numeroDfd: string } | null {
  const p = chave.split('::');
  return p[0] === 'PCA' && p.length >= 4 && /^\d+\/\d{4}$/.test(p[2]) ? { uasg: p[1], numeroDfd: p[2] } : null;
}

export function qualidadePorArea(
  itens: ItemDoDfd[],
  devolucoes: Pick<DevolucaoPca, 'uasg' | 'numeroDfd'>[],
  chavesAceitas: string[]
): { areas: QualidadeDaArea[]; anos: number[] } {
  const anos = [...new Set(itens.map((i) => i.anoPca))].sort((a, b) => a - b);
  const porArea = new Map<string, QualidadeDaArea>();
  const dfdsPor = new Map<string, Set<string>>();
  // DFD → área e PCA (o número do DFD é único na UASG).
  const doDfd = new Map<string, { chave: string; ano: number }>();

  for (const i of itens) {
    const chave = i.area;
    let a = porArea.get(chave);
    if (!a) {
      a = { area: i.siglaArea ?? i.area, areaPgc: i.area, porAno: new Map(), variacao: null };
      porArea.set(chave, a);
    }
    const c = a.porAno.get(i.anoPca) ?? vazio();
    c.itens += 1;
    if (i.nivel !== 'ITEM') c.genericos += 1;
    c.valor += i.valorTotal ?? 0;
    a.porAno.set(i.anoPca, c);
    const k = `${chave}::${i.anoPca}`;
    dfdsPor.set(k, (dfdsPor.get(k) ?? new Set()).add(i.numeroDfd));
    doDfd.set(`${i.uasg}::${i.numeroDfd}`, { chave, ano: i.anoPca });
  }

  const somar = (uasg: string, numeroDfd: string, campo: 'devolucoes' | 'aceitos') => {
    const d = doDfd.get(`${uasg}::${numeroDfd}`);
    const c = d && porArea.get(d.chave)?.porAno.get(d.ano);
    if (c) c[campo] += 1;
  };
  for (const d of devolucoes) somar(d.uasg, d.numeroDfd, 'devolucoes');
  for (const k of chavesAceitas) {
    const d = dfdDaChaveAceita(k);
    if (d) somar(d.uasg, d.numeroDfd, 'aceitos');
  }

  for (const [chave, a] of porArea) {
    for (const [ano, c] of a.porAno) {
      c.dfds = dfdsPor.get(`${chave}::${ano}`)?.size ?? 0;
      c.percentualGenericos = c.itens ? Math.round((100 * c.genericos) / c.itens) : null;
    }
    const comItens = anos.filter((ano) => (a.porAno.get(ano)?.itens ?? 0) > 0);
    if (comItens.length >= 2) {
      const ult = a.porAno.get(comItens[comItens.length - 1])!.percentualGenericos!;
      const pen = a.porAno.get(comItens[comItens.length - 2])!.percentualGenericos!;
      a.variacao = ult - pen;
    }
  }

  const ultimoAno = anos[anos.length - 1];
  const areas = [...porArea.values()].sort((x, y) =>
    (y.porAno.get(ultimoAno)?.percentualGenericos ?? -1) - (x.porAno.get(ultimoAno)?.percentualGenericos ?? -1) || x.area.localeCompare(y.area));
  return { areas, anos };
}
