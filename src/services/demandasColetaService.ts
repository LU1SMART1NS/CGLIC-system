import type { Demanda, ItemDemanda, NovoPedido, Pedido, SituacaoBase, SituacaoPedido } from '../components/pca/demandas/demandasEstado';
import { chamar } from './demandasVinculosService';

/** Demandas e pedidos à CGLIC (migration 363). O banco confere quem pode, com quem está a demanda e o prazo da coleta. */
export interface DemandaDaColeta extends Omit<Demanda, 'historico'> {
  id: string;
  dirId: string;
  coordId: string;
  /** Muda a cada gravação do texto da demanda: quem grava com a versão antiga é recusado. */
  versao: number;
}
export interface PedidoDaColeta extends Pedido { id: string; coordId: string }
/** DFD montado pelo Requisitante (migration 367). Os itens dele são os que têm `dfd` igual ao id. */
export interface DfdDaColeta {
  id: string;
  unidadeId: string;
  dir: string;
  /** Lançado no PGC: só muda se for reaberto. */
  registrado: boolean;
  reaberto: boolean;
  /** Vazio até o primeiro lançamento. */
  numero: string;
  /** Nula enquanto vale o texto das demandas de origem. */
  justificativa: string | null;
  numeros: Record<string, string>;
  /** Muda a cada gravação: quem grava com a versão antiga é recusado. */
  versao: number;
}
export interface CoordenacaoDaColeta { id: string; sigla: string; nome: string }
/** Unidade requisitante (o nome no banco ainda é o da Diretoria) e as unidades que enviam para ela. */
export interface DiretoriaDaColeta extends CoordenacaoDaColeta { pontoFocal: string | null; coordenacoes: CoordenacaoDaColeta[] }

export interface Coleta {
  /** Nulo, ou com as datas nulas, quando a CGLIC ainda não definiu o período. */
  periodo: { abre: string | null; fecha: string | null } | null;
  hoje: string;
  aberta: boolean;
  cglic: boolean;
  /** Unidade da pessoa: nela coloca demandas. */
  coordenacao: (CoordenacaoDaColeta & { ativa: boolean; diretoriaId: string | null }) | null;
  /** A mesma unidade, quando é requisitante: a pessoa também recebe as demandas. */
  pontoFocalDe: string | null;
  diretorias: DiretoriaDaColeta[];
  demandas: DemandaDaColeta[];
  pedidos: PedidoDaColeta[];
  /** Só para a unidade requisitante e a CGLIC. */
  dfds: DfdDaColeta[];
  /** Depois da publicação, o DFD lançado não reabre. */
  pcaPublicado: boolean;
}

const SITUACAO: Record<string, SituacaoBase> = { RASCUNHO: 'Rascunho', ENVIADA: 'Enviada', DEVOLVIDA: 'Devolvida', ACEITA: 'Aceita' };
const SITUACAO_PEDIDO: Record<string, SituacaoPedido> = { PENDENTE: 'Pendente', APROVADO: 'Aprovado', RECUSADO: 'Recusado', CANCELADO: 'Cancelado' };

export function mapearColeta(bruta: Coleta): Coleta {
  return {
    ...bruta,
    demandas: bruta.demandas.map((d) => ({
      ...d,
      situacao: SITUACAO[d.situacao],
      ajuste: d.ajuste ?? undefined,
      itens: d.itens.map((i) => ({
        ...i, aviso: i.aviso ?? undefined, motivoPrioridade: i.motivoPrioridade ?? undefined, pedido: i.pedido ?? undefined, pedidoCatalogo: i.pedidoCatalogo ?? undefined, valorComplementos: i.valorComplementos ?? 0,
        dfd: i.dfd ?? undefined, dfdNumero: i.dfdNumero ?? undefined,
        pedidoSituacao: i.pedidoSituacao ? SITUACAO_PEDIDO[i.pedidoSituacao] : undefined
      }))
    })),
    dfds: bruta.dfds ?? [],
    pcaPublicado: bruta.pcaPublicado ?? false,
    pedidos: bruta.pedidos.map((p) => ({ ...p, situacao: SITUACAO_PEDIDO[p.situacao] }))
  };
}

export const lerColeta = async (ano: number): Promise<Coleta> => mapearColeta(await chamar<Coleta>('demandas_da_coleta', { p_ano: ano }));

export interface EventoDaDemanda { evento: string; quem: string; em: string }
export const lerHistorico = async (demanda: string): Promise<EventoDaDemanda[]> => (await chamar<EventoDaDemanda[] | null>('demandas_historico_de', { p_demanda: demanda })) ?? [];

export const definirPeriodo = (p: { ano: number; abre: string | null; fecha: string | null }) => chamar<void>('definir_periodo_da_coleta', { p_ano: p.ano, p_abre: p.abre, p_fecha: p.fecha });
export const criarDemanda = (ano: number) => chamar<string>('criar_demanda', { p_ano: ano });

export type TextoDaDemanda = Pick<Demanda, 'porta' | 'politica' | 'justificativa'>;
/** Devolve a versão nova. */
export const salvarDemanda = (p: { id: string; versao: number; texto: TextoDaDemanda }) =>
  chamar<number>('salvar_demanda', { p_demanda: p.id, p_porta: p.texto.porta, p_politica: p.texto.politica, p_justificativa: p.texto.justificativa, p_versao: p.versao });

export type NovoItem = Omit<ItemDemanda, 'id' | 'pedido' | 'pedidoSituacao' | 'pedidoCatalogo'>;
export const incluirItem = (p: { demanda: string; item: NovoItem; pedido?: NovoPedido }) =>
  chamar<string>('incluir_item_demanda', { p_demanda: p.demanda, p_item: p.item, p_pedido: p.pedido ?? null });

/** `antes` é o item como a tela o abriu: se alguém o trocou nesse meio tempo, o banco recusa. O pedido só vale se o item, a área ou a finalidade mudarem (migration 370). */
export const editarItem = (p: { antes: ItemDemanda; item: NovoItem; pedido?: NovoPedido }) => {
  const { tipo, pdm, codigo, area, finalidade } = p.antes;
  return chamar<void>('editar_item_demanda', { p_item_id: p.antes.id, p_item: { ...p.item, antes: { tipo, pdm, codigo, area, finalidade } }, p_pedido: p.pedido ?? null });
};
/** Do cadastro de Emendas, só o que identifica o órgão: sem endereço nem contato. */
export interface BeneficiarioDaColeta { id: string; nome: string; sigla: string | null; municipio: string | null; uf: string | null; natureza: string | null; grupo: string | null }
export const lerBeneficiarios = () => chamar<BeneficiarioDaColeta[]>('beneficiarios_da_coleta');
/** Os que as unidades escreveram e não estão no cadastro; `linhas` são os lugares em que cada um aparece. */
export interface BeneficiarioPedido { nome: string; municipio: string | null; uf: string; linhas: string[]; unidades: string[]; itens: string[] }
export const lerBeneficiariosPedidos = () => chamar<BeneficiarioPedido[]>('beneficiarios_pedidos_na_coleta');
export const ligarBeneficiario = (p: { linhas: string[]; beneficiario: string }) => chamar<number>('ligar_beneficiario_da_coleta', { p_linhas: p.linhas, p_beneficiario: p.beneficiario });
export const removerItem = (id: string) => chamar<void>('remover_item_demanda', { p_item: id });
/** Devolve o nº do pedido. */
export const pedirArea = (p: { demanda: string; pedido: NovoPedido }) => chamar<string>('pedir_area_demanda', { p_demanda: p.demanda, p_pedido: p.pedido });
export const enviarDemanda = (id: string) => chamar<void>('enviar_demanda', { p_demanda: id });
export const excluirDemanda = (id: string) => chamar<void>('excluir_demanda', { p_demanda: id });
export const analisarDemanda = (p: { id: string; aceitar: boolean; motivo?: string }) => chamar<void>('analisar_demanda', { p_demanda: p.id, p_aceitar: p.aceitar, p_motivo: p.motivo ?? null });
export const decidirPedido = (p: { id: string; aprovar: boolean; resposta: string; codigo: string }) =>
  chamar<void>('decidir_pedido_demanda', { p_pedido: p.id, p_aprovar: p.aprovar, p_resposta: p.resposta, p_codigo: p.codigo });
/** O item certo, escolhido pela CGLIC; quantidade, valor, prazo e área continuam os da unidade. */
export type ItemAjustado = Pick<ItemDemanda, 'tipo' | 'pdm' | 'codigo' | 'descricao' | 'finalidade'> & { codigoPdm: number | null };
/** Inclui o item e a área na finalidade da tabela, criando-a se for nova; confirmada, ela já vale para as unidades (migration 369). */
export interface InclusaoNaTabela { nova: boolean; uso: string; confirmar: boolean }
export const aprovarComAjuste = (p: { id: string; item: ItemAjustado; resposta: string; tabela?: InclusaoNaTabela }) =>
  chamar<void>('aprovar_pedido_com_ajuste', { p_pedido: p.id, p_item: p.item, p_resposta: p.resposta, ...(p.tabela ? { p_tabela: p.tabela } : {}) });

export const criarDfd = (p: { ano: number; itens: string[] }) => chamar<string>('criar_dfd_da_coleta', { p_ano: p.ano, p_itens: p.itens });
export const incluirNoDfd = (p: { dfd: string; itens: string[] }) => chamar<void>('incluir_itens_no_dfd', { p_dfd: p.dfd, p_itens: p.itens });
export const retirarDoDfd = (p: { dfd: string; item: string }) => chamar<void>('retirar_item_do_dfd', { p_dfd: p.dfd, p_item: p.item });
export type TextoDoDfd = Pick<DfdDaColeta, 'justificativa' | 'numeros'>;
/** Devolve a versão nova. */
export const salvarDfd = (p: { id: string; versao: number; texto: TextoDoDfd }) =>
  chamar<number>('salvar_dfd_da_coleta', { p_dfd: p.id, p_justificativa: p.texto.justificativa, p_numeros: p.texto.numeros, p_versao: p.versao });
/** Registra o nº que o PGC deu, com o texto e os números como foram lançados. */
export const lancarDfd = (p: { id: string; numero: string; versao: number; texto: TextoDoDfd }) =>
  chamar<void>('lancar_dfd_da_coleta', { p_dfd: p.id, p_numero: p.numero, p_justificativa: p.texto.justificativa, p_numeros: p.texto.numeros, p_versao: p.versao });
export const reabrirDfd = (id: string) => chamar<void>('reabrir_dfd_da_coleta', { p_dfd: id });
export const desfazerDfd = (id: string) => chamar<void>('desfazer_dfd_da_coleta', { p_dfd: id });
