import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';

/** Pessoas da coleta de demandas (migration 362): a Coordenação de cada Demandante e o Requisitante de cada Diretoria. */
export type PapelNaColeta = 'COORDENACAO' | 'TITULAR' | 'SUBSTITUTO';

export interface VinculoDaColeta {
  userId: string;
  nome: string;
  email: string;
  unidadeId: string;
  papel: PapelNaColeta;
  ativo: boolean;
}

export interface MeuVinculo {
  papel: PapelNaColeta;
  sigla: string;
  nome: string;
  superior: string | null;
}

export async function chamar<T>(funcao: string, args?: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured || !supabase) throw new Error('O banco não está configurado neste ambiente.');
  const { data, error } = await supabase.rpc(funcao, args);
  if (error) {
    // As funções já escrevem a recusa em português depois do código.
    const recusa = /^(?:INVALID_PAYLOAD|UNAUTHORIZED):\s*(.+)$/s.exec(error.message ?? '')?.[1];
    throw new Error(recusa ?? mapPostgresErrorToAppError(error).message);
  }
  return data as T;
}

interface LinhaVinculo { user_id: string; nome: string; email: string; unidade_id: string; papel: PapelNaColeta; ativo: boolean }

export async function listarVinculosDemandas(): Promise<VinculoDaColeta[]> {
  const linhas = await chamar<LinhaVinculo[] | null>('demandas_vinculos_lista');
  return (linhas ?? []).map((l) => ({ userId: l.user_id, nome: l.nome, email: l.email, unidadeId: l.unidade_id, papel: l.papel, ativo: l.ativo }));
}

export async function listarMeusVinculos(): Promise<MeuVinculo[]> {
  return (await chamar<MeuVinculo[] | null>('meus_vinculos_demandas')) ?? [];
}

export async function definirCoordenacaoDoDemandante(userId: string, unidadeId: string): Promise<void> {
  await chamar('definir_coordenacao_do_demandante', { p_user_id: userId, p_unidade_id: unidadeId });
}

export async function definirPontoFocal(p: { unidadeId: string; titular: string | null; substituto: string | null }): Promise<void> {
  await chamar('definir_ponto_focal', { p_unidade_id: p.unidadeId, p_titular: p.titular, p_substituto: p.substituto });
}
