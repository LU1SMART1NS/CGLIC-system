import type { CodigosDoPdm } from '../../../services/catalogoComprasService';
import { semAcento } from './demandasEstado';

/** A tabela que orienta a Coordenação (migration 364): finalidade, itens do catálogo e instituições. Mantida pela CGLIC. */
export const EM_AVALIACAO = 'Código em avaliação';
export type PapelDoItem = 'Indicado' | 'Alternativa' | 'Atenção' | typeof EM_AVALIACAO;
export type TipoDoItem = 'Material' | 'Serviço';
export interface ItemDaTabela {
  id: string; tipo: TipoDoItem;
  /** Vazio enquanto o código está em avaliação. */
  codigo: string;
  codigoPdm: number | null; pdm: string; descricao: string; observacao: string;
  /** Palavras comuns que levam ao item, separadas por vírgula: "caminhonete" acha Veículo Pick-up. */
  palavras: string;
}
export interface ItemNaFinalidade { id: string; inst: string[]; papel: PapelDoItem; adaptacoes: string[] }
export interface Finalidade { id: string; nome: string; uso: string; ok: boolean; itens: ItemNaFinalidade[] }
export interface Instituicao { id: string; nome: string; sigla: string }
export interface TabelaDeFinalidades { instituicoes: Instituicao[]; itens: ItemDaTabela[]; finalidades: Finalidade[] }

export interface MudancaNosItens { finalidade: string; itens: string[]; papel?: PapelDoItem; instituicao?: string; marcar?: boolean }

/** O que a gravação vai fazer, para a tela responder na hora. Qualquer mudança nos itens volta a finalidade para "a revisar". */
export const aplicarMudanca = (t: TabelaDeFinalidades, m: MudancaNosItens): TabelaDeFinalidades => ({
  ...t,
  finalidades: t.finalidades.map((f) => (f.id !== m.finalidade ? f : {
    ...f, ok: false,
    itens: f.itens.map((i) => {
      if (!m.itens.includes(i.id)) return i;
      const sem = i.inst.filter((x) => x !== m.instituicao);
      return { ...i, papel: m.papel ?? i.papel, inst: !m.instituicao ? i.inst : m.marcar ? [...sem, m.instituicao] : sem };
    })
  }))
});

export function erroDoNome(finalidades: Finalidade[], nome: string, id = ''): string {
  if (!nome.trim()) return 'Escreva o nome da finalidade.';
  return finalidades.some((f) => f.id !== id && semAcento(f.nome) === semAcento(nome)) ? 'Já existe uma finalidade com esse nome.' : '';
}

// O que a Coordenação vê ----------------------------------------------------------------------------------------------

export interface Orientacao { finalidade: Finalidade; item: ItemDaTabela; papel: PapelDoItem; inst: string[]; adaptacoes: string[] }
/** Um material (PDM) ou serviço que a CGLIC já orientou. */
export interface ItemOrientado { chave: string; tipo: TipoDoItem; nome: string; codigoPdm: number | null; codigo: string; orientacoes: Orientacao[] }

export const chaveDoCatalogo = (tipo: TipoDoItem, codigo: string | number) => `${tipo}|${codigo}`;

/** Só entra o que orienta: finalidade confirmada, item com código e com instituição (decisão 43). */
export function itensOrientados(t: TabelaDeFinalidades, soConfirmadas = true): ItemOrientado[] {
  const itens = new Map(t.itens.map((i) => [i.id, i]));
  const mapa = new Map<string, ItemOrientado>();
  for (const finalidade of t.finalidades) {
    if (soConfirmadas && !finalidade.ok) continue;
    for (const { id, papel, inst, adaptacoes } of finalidade.itens) {
      const item = itens.get(id);
      if (!item?.codigo || papel === EM_AVALIACAO || !inst.length) continue;
      const chave = chaveDoCatalogo(item.tipo, item.tipo === 'Serviço' ? item.codigo : item.codigoPdm ?? semAcento(item.pdm));
      const x = mapa.get(chave) ?? { chave, tipo: item.tipo, nome: item.pdm, codigoPdm: item.codigoPdm, codigo: item.tipo === 'Serviço' ? item.codigo : '', orientacoes: [] };
      x.orientacoes.push({ finalidade, item, papel, inst, adaptacoes });
      mapa.set(chave, x);
    }
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Busca por palavra comum, pelo nome, pelo código ou pela finalidade. */
export function buscarOrientados(lista: ItemOrientado[], texto: string): ItemOrientado[] {
  const q = semAcento(texto);
  if (q.length < 2) return [];
  return lista.filter((x) => {
    const chaves = [x.nome, ...x.orientacoes.flatMap((o) => [...o.item.palavras.split(','), o.finalidade.nome, o.item.codigo])].map(semAcento).filter(Boolean);
    return chaves.some((k) => k.includes(q) || (k.length > 2 && q.includes(k)));
  });
}

export type ClasseDoCodigo = 'Indicado' | 'Alternativa' | 'Atenção' | 'Outra finalidade' | 'Sem avaliação';
export interface CodigoParaEscolher { codigo: string; descricao: string; observacao: string; classe: ClasseDoCodigo }
const ORDEM: ClasseDoCodigo[] = ['Indicado', 'Alternativa', 'Outra finalidade', 'Sem avaliação', 'Atenção'];

/**
 * Os códigos em uso do item, com a sugestão da CGLIC para a finalidade e a instituição escolhidas; os indicados primeiro. Código da tabela que o
 * catálogo suspendeu não aparece. Sem resposta do catálogo, ficam só os da tabela.
 */
export function codigosParaEscolher(nome: string, orientacoes: Orientacao[], finalidade: string, instituicao: string, catalogo: CodigosDoPdm | undefined): CodigoParaEscolher[] {
  const daTabela = (codigo: string) => orientacoes.filter((o) => o.item.codigo === codigo);
  const lista = catalogo ? catalogo.codigos : [...new Set(orientacoes.map((o) => o.item.codigo))].map((codigo) => ({ codigo, caracteristicas: '' }));
  return lista.map(({ codigo, caracteristicas }): CodigoParaEscolher => {
    const os = daTabela(codigo);
    const aqui = os.find((o) => o.finalidade.id === finalidade && o.inst.includes(instituicao));
    const classe = aqui ? (aqui.papel as ClasseDoCodigo) : os.length ? 'Outra finalidade' : 'Sem avaliação';
    return { codigo, descricao: os[0]?.item.descricao ?? [nome, caracteristicas].filter(Boolean).join(', '), observacao: os[0]?.item.observacao ?? '', classe };
  }).sort((a, b) => ORDEM.indexOf(a.classe) - ORDEM.indexOf(b.classe));
}
