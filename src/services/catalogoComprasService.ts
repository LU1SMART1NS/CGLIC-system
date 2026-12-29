/**
 * Consulta pública ao Catálogo do Compras.gov.br (decisão 30), pelos caminhos `/api-catalogo` do vercel.json. A API do catálogo
 * web informa os códigos suspensos, que os dados abertos não informam.
 */
export interface ResultadoDoCatalogo {
  tipo: 'Material' | 'Serviço';
  /** PDM do material ou código do serviço. */
  codigo: string;
  nome: string;
}
export interface CodigoDoPdm { codigo: string; caracteristicas: string }
export interface CodigosDoPdm { nome: string; codigos: CodigoDoPdm[]; suspensos: number }

interface Dica { codigo: string; nome: string; tipo: string }
interface Caracteristica { nomeCaracteristica: string; nomeValorCaracteristica: string; siglaUnidadeMedida: string | null; numeroCaracteristica: number }
export interface ItemBruto { codigoItem: number; nomePdm: string; itemSuspenso: boolean; statusItem: boolean; buscaItemCaracteristica: Caracteristica[] | null }

async function ler<T>(url: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Error('O catálogo do Compras.gov não respondeu. Tente de novo em instantes.');
  }
  if (!r.ok) throw new Error('O catálogo do Compras.gov está fora do ar agora. Tente de novo em instantes.');
  return (await r.json()) as T;
}

/** Por palavra comum ou pelo código do material (5 ou 6 números), que leva ao PDM dele. */
export async function buscarNoCatalogo(texto: string): Promise<ResultadoDoCatalogo[]> {
  const q = texto.trim();
  if (/^\d{5,6}$/.test(q)) {
    const r = await ler<{ resultado?: { codigoPdm: number; nomePdm: string }[] }>(`/api-arp/modulo-material/4_consultarItemMaterial?pagina=1&tamanhoPagina=10&codigoItem=${q}`);
    return (r.resultado ?? []).map((x) => ({ tipo: 'Material', codigo: String(x.codigoPdm), nome: x.nomePdm }));
  }
  const dicas = await ler<Dica[]>(`/api-catalogo/palavra?palavra=${encodeURIComponent(q)}`);
  return dicas.map((d) => ({ tipo: d.tipo === 'S' ? 'Serviço' : 'Material', codigo: String(d.codigo), nome: d.nome.trim() }));
}

export function mapearCodigos(itens: ItemBruto[]): CodigosDoPdm {
  const emUso = itens.filter((i) => i.statusItem && !i.itemSuspenso);
  return {
    nome: itens[0]?.nomePdm ?? '',
    suspensos: itens.length - emUso.length,
    codigos: emUso.map((i) => ({
      codigo: String(i.codigoItem),
      caracteristicas: [...(i.buscaItemCaracteristica ?? [])].sort((a, b) => a.numeroCaracteristica - b.numeroCaracteristica)
        .map((c) => `${c.nomeCaracteristica}: ${c.nomeValorCaracteristica}${c.siglaUnidadeMedida ? ` ${c.siglaUnidadeMedida}` : ''}`).join(', ')
    })).sort((a, b) => a.codigo.localeCompare(b.codigo, undefined, { numeric: true }))
  };
}

export const codigosDoPdm = async (pdm: number): Promise<CodigosDoPdm> => mapearCodigos(await ler<ItemBruto[]>(`/api-catalogo/pdm?codigo_pdm=${pdm}`));
