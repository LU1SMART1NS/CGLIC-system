import type { MudancaNosItens, TabelaDeFinalidades, ItemDaTabela } from '../components/pca/demandas/finalidades';
import { chamar } from './demandasVinculosService';

/** Tabela de finalidades da coleta (migration 364). O banco só entrega o que ainda está a revisar para a CGLIC, e só ela muda. */
export const lerFinalidades = () => chamar<TabelaDeFinalidades>('finalidades_da_coleta');
export const salvarFinalidade = (p: { id: string | null; nome: string; uso: string }) => chamar<string>('salvar_finalidade', { p_id: p.id, p_nome: p.nome, p_uso: p.uso });
export const confirmarFinalidade = (p: { id: string; confirmada: boolean }) => chamar<void>('confirmar_finalidade', { p_id: p.id, p_confirmada: p.confirmada });
export const excluirFinalidade = (id: string) => chamar<void>('excluir_finalidade', { p_id: id });
export const incluirInstituicao = (p: { nome: string; sigla: string }) => chamar<string>('incluir_instituicao_demandas', { p_nome: p.nome, p_sigla: p.sigla });
export const excluirInstituicao = (id: string) => chamar<void>('excluir_instituicao_demandas', { p_id: id });
export type NovoItemDaTabela = Pick<ItemDaTabela, 'tipo' | 'codigo' | 'codigoPdm' | 'pdm' | 'descricao'>;
export const incluirItemNaFinalidade = (p: { finalidade: string; item: NovoItemDaTabela }) => chamar<string>('incluir_item_finalidade', { p_finalidade: p.finalidade, p_item: p.item });
export const mudarItens = (m: MudancaNosItens) =>
  chamar<void>('mudar_itens_finalidade', { p_finalidade: m.finalidade, p_itens: m.itens, p_papel: m.papel ?? null, p_instituicao: m.instituicao ?? null, p_marcar: m.marcar ?? false });
export const levarItens = (p: { itens: { finalidade: string; item: string }[]; destino: string; mover: boolean }) =>
  chamar<void>('levar_itens_finalidade', { p_itens: p.itens, p_destino: p.destino, p_mover: p.mover });
export const retirarItem = (p: { finalidade: string; item: string }) => chamar<void>('retirar_item_finalidade', { p_finalidade: p.finalidade, p_item: p.item });
export const detalharItem = (p: { finalidade: string; item: string; observacao: string; palavras: string; adaptacoes: string[] }) =>
  chamar<void>('detalhar_item_finalidade', { p_finalidade: p.finalidade, p_item: p.item, p_observacao: p.observacao, p_palavras: p.palavras, p_adaptacoes: p.adaptacoes });
