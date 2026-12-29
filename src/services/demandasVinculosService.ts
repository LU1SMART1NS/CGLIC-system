import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';

/**
 * Pessoas da coleta de demandas: cada uma ligada a uma unidade interna (migration 366). A unidade diz o papel: em qualquer uma a
 * pessoa é Demandante; na unidade requisitante, também é Requisitante.
 */
export interface VinculoDaColeta {
  userId: string;
  nome: string;
  email: string;
  unidadeId: string;
  ativo: boolean;
}

export interface MeuVinculo {
  sigla: string;
  nome: string;
  requisitante: boolean;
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

interface LinhaVinculo { user_id: string; nome: string; email: string; unidade_id: string; ativo: boolean }

export async function listarVinculosDemandas(): Promise<VinculoDaColeta[]> {
  const linhas = await chamar<LinhaVinculo[] | null>('demandas_vinculos_lista');
  return (linhas ?? []).map((l) => ({ userId: l.user_id, nome: l.nome, email: l.email, unidadeId: l.unidade_id, ativo: l.ativo }));
}

export async function listarMeusVinculos(): Promise<MeuVinculo[]> {
  return (await chamar<MeuVinculo[] | null>('meus_vinculos_demandas')) ?? [];
}

/** Só o administrador. Unidade nula desliga a pessoa; o perfil dela não muda. */
export async function definirUnidadeNaColeta(p: { userId: string; unidadeId: string | null }): Promise<void> {
  await chamar('definir_unidade_na_coleta', { p_user_id: p.userId, p_unidade_id: p.unidadeId });
}
