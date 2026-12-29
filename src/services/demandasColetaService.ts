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
        ...i, aviso: i.aviso ?? undefined, motivoPrioridade: i.motivoPrioridade ?? undefined, pedido: i.pedido ?? undefined,
        pedidoSituacao: i.pedidoSituacao ? SITUACAO_PEDIDO[i.pedidoSituacao] : undefined
      }))
    })),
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

export type NovoItem = Omit<ItemDemanda, 'id' | 'pedido' | 'pedidoSituacao'>;
export const incluirItem = (p: { demanda: string; item: NovoItem; pedido?: NovoPedido }) =>
  chamar<string>('incluir_item_demanda', { p_demanda: p.demanda, p_item: p.item, p_pedido: p.pedido ?? null });

export type AjusteDoItem = Pick<ItemDemanda, 'quantidade' | 'valorUnitario' | 'mes' | 'prioridade' | 'motivoPrioridade'>;
export const alterarItem = (p: { id: string; dados: AjusteDoItem }) =>
  chamar<void>('alterar_item_demanda', { p_item: p.id, p_quantidade: p.dados.quantidade, p_valor_unitario: p.dados.valorUnitario, p_mes: p.dados.mes, p_prioridade: p.dados.prioridade, p_motivo: p.dados.motivoPrioridade ?? null });
export const removerItem = (id: string) => chamar<void>('remover_item_demanda', { p_item: id });
/** Devolve o nº do pedido. */
export const pedirArea = (p: { demanda: string; pedido: NovoPedido }) => chamar<string>('pedir_area_demanda', { p_demanda: p.demanda, p_pedido: p.pedido });
export const enviarDemanda = (id: string) => chamar<void>('enviar_demanda', { p_demanda: id });
export const excluirDemanda = (id: string) => chamar<void>('excluir_demanda', { p_demanda: id });
export const analisarDemanda = (p: { id: string; aceitar: boolean; motivo?: string }) => chamar<void>('analisar_demanda', { p_demanda: p.id, p_aceitar: p.aceitar, p_motivo: p.motivo ?? null });
export const decidirPedido = (p: { id: string; aprovar: boolean; resposta: string; codigo: string }) =>
  chamar<void>('decidir_pedido_demanda', { p_pedido: p.id, p_aprovar: p.aprovar, p_resposta: p.resposta, p_codigo: p.codigo });
