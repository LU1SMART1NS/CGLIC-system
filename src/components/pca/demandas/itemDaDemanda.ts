import { finalidadeEscrita, pdmDoPedido, semAcento, type ItemDemanda } from './demandasEstado';
import { itensOrientados, type CodigoParaEscolher, type Finalidade, type ItemOrientado, type Orientacao, type TabelaDeFinalidades } from './finalidades';

export const OUTRA = 'outra';
/** Área do item que não está entre as opções de hoje: a janela a mantém enquanto a pessoa não escolher outra. */
export const AREA_ATUAL = 'atual';
const NENHUM_SERVE = 'Nenhum código indicado serve: ';
export const avisoDeNenhum = (porque: string) => NENHUM_SERVE + porque.trim();

/** O que a pessoa escolheu na busca: um material (PDM) ou serviço do catálogo, com a orientação da CGLIC se houver. */
export type Escolha = Pick<ItemOrientado, 'tipo' | 'nome' | 'codigoPdm' | 'codigo' | 'orientacoes'>;
export const areasDe = (os: Orientacao[]) => new Set(os.flatMap((o) => o.inst));
export const finalidadesDe = (os: Orientacao[], area: string): Finalidade[] => [...new Map(os.filter((o) => o.inst.includes(area)).map((o) => [o.finalidade.id, o.finalidade])).values()];

/** Com a finalidade orientada pela CGLIC, só os códigos indicados e as alternativas (decisão 51). Sem ela, todos. */
export const codigosVisiveis = (codigos: CodigoParaEscolher[], orientada: boolean) =>
  orientada ? codigos.filter((c) => c.classe === 'Indicado' || c.classe === 'Alternativa') : codigos;

export interface InicioDoItem { escolha: Escolha | 'livre' | null; area: string; finalidade: string; outra: string; codigo: string; nenhumServe: boolean; porque: string }
export const ITEM_NOVO: InicioDoItem = { escolha: null, area: '', finalidade: '', outra: '', codigo: '', nenhumServe: false, porque: '' };

/** Como a janela abre para editar: tudo como está gravado, achando na tabela da CGLIC o que ainda existir nela. */
export function inicioDaEdicao(i: ItemDemanda, tabela: TabelaDeFinalidades | undefined): InicioDoItem {
  const pdm = pdmDoPedido(i.pedidoCatalogo ?? '');
  if (!i.codigo && pdm === null) return { ...ITEM_NOVO, escolha: 'livre', area: areaDe(i, tabela), finalidade: OUTRA, outra: finalidadeEscrita(i.finalidade) };
  const doTipo = (tabela ? itensOrientados(tabela) : []).filter((o) => o.tipo === i.tipo);
  const naTabela = (i.codigo && doTipo.find((o) => o.orientacoes.some((x) => x.item.codigo === i.codigo)))
    || (i.tipo === 'Material' && doTipo.find((o) => (pdm !== null && !i.codigo ? o.codigoPdm === pdm : semAcento(o.nome) === semAcento(i.pdm))));
  const escolha: Escolha = naTabela ? { ...naTabela, nome: i.pdm } : { tipo: i.tipo, nome: i.pdm, codigoPdm: i.tipo === 'Material' ? pdm : null, codigo: i.tipo === 'Serviço' ? i.codigo : '', orientacoes: [] };
  const area = areaDe(i, tabela, escolha.orientacoes);
  const f = finalidadesDe(escolha.orientacoes, area).find((x) => x.nome === i.finalidade);
  const nenhumServe = !i.codigo && Boolean(i.aviso?.startsWith(NENHUM_SERVE));
  return { escolha, area, finalidade: f?.id ?? OUTRA, outra: f ? '' : finalidadeEscrita(i.finalidade), codigo: i.codigo, nenhumServe, porque: nenhumServe ? (i.aviso as string).slice(NENHUM_SERVE.length) : '' };
}
function areaDe(i: ItemDemanda, tabela: TabelaDeFinalidades | undefined, os: Orientacao[] = []): string {
  const id = tabela?.instituicoes.find((x) => x.nome === i.area)?.id;
  return id && (!os.length || areasDe(os).has(id)) ? id : AREA_ATUAL;
}

type Identidade = Pick<ItemDemanda, 'tipo' | 'pdm' | 'codigo' | 'area' | 'finalidade' | 'aviso'>;
/** A mesma regra do banco: mudar isto cancela o pedido pendente do item. Com código, é ele que vale, não o nome. */
export const trocouOItem = (antes: Identidade, depois: Identidade) =>
  antes.tipo !== depois.tipo || antes.codigo !== depois.codigo || (!depois.codigo && antes.pdm !== depois.pdm)
  || antes.area !== depois.area || antes.finalidade !== depois.finalidade || (antes.aviso ?? '') !== (depois.aviso ?? '');
