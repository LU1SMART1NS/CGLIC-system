import type { ItemDoDfd } from '../services/pcaService';

/** Chave do grupo dos itens do DFD que ainda não entraram em nenhuma contratação. */
export const SEM_CONTRATACAO = '—';

export interface ContratacaoDoDfd {
  numero: string;
  titulo: string | null;
  status: string | null;
  itens: number;
  valor: number;
}

const ordem = (numero: string) => {
  const m = /^(\d+)\/(\d+)$/.exec(numero);
  return m ? Number(m[2]) * 1e6 + Number(m[1]) : Number.MAX_SAFE_INTEGER;
};

/** Consulta DFD (migration 331): as contratações em que os itens do DFD entraram, por número; sem contratação por último. */
export function agruparPorContratacao(itens: ItemDoDfd[]): ContratacaoDoDfd[] {
  const mapa = new Map<string, ContratacaoDoDfd>();
  for (const i of itens) {
    const numero = i.numeroContratacao ?? SEM_CONTRATACAO;
    const g = mapa.get(numero) ?? { numero, titulo: i.tituloContratacao, status: i.statusContratacao, itens: 0, valor: 0 };
    g.itens += 1;
    g.valor += i.valorTotal ?? 0;
    mapa.set(numero, g);
  }
  return [...mapa.values()].sort((a, b) => ordem(a.numero) - ordem(b.numero));
}
