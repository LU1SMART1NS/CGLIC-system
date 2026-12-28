import { supabase, isSupabaseConfigured } from './supabaseClient';
import { mapPostgresErrorToAppError } from '../adapters/rpcErrorAdapter';
import type { AtividadeLicitacao, Epc, EtapaLicitacao, ModeloCronograma, PapelNaEpc, PortariaDaEpc, UsoDaAtividade } from '../utils/licitacao';

/** Licitação (migration 360): leitura das etapas, dos modelos e das EPCs; a gravação é só pelas RPCs. */

function cliente() {
  if (!isSupabaseConfigured || !supabase) throw new Error('NETWORK_OR_CONFIG_ERROR: Supabase não está configurado');
  return supabase;
}

async function ler<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw mapPostgresErrorToAppError(error);
  return (data ?? []) as T[];
}

async function chamar<T>(rpc: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await cliente().rpc(rpc, params);
  if (error) throw mapPostgresErrorToAppError(error);
  return data as T;
}

export interface CronogramaDeReferencia {
  atividades: AtividadeLicitacao[];
  modelos: ModeloCronograma[];
  etapas: EtapaLicitacao[];
}

export async function lerCronogramaDeReferencia(): Promise<CronogramaDeReferencia> {
  type Atividade = Omit<AtividadeLicitacao, 'comQuem'> & { com_quem: string | null };
  type Modelo = { id: string; nome: string; quando: string; direta: boolean; atualizado_por_nome: string | null; atualizado_em: string | null; licitacao_modelo_atividades: { atividade_id: string; dias: number }[] };
  const c = cliente();
  const [atividades, modelos, etapas] = await Promise.all([
    ler<Atividade>(c.from('licitacao_atividades').select('id, ordem, fase, nome, documento, papel, com_quem, opcional, automatica, final, uso').order('ordem')),
    ler<Modelo>(c.from('licitacao_modelos').select('id, nome, quando, direta, atualizado_por_nome, atualizado_em, licitacao_modelo_atividades(atividade_id, dias)').order('ordem')),
    ler<{ id: string; nome: string; atividade_id: string }>(c.from('licitacao_etapas').select('id, nome, atividade_id'))
  ]);
  return {
    atividades: atividades.map(({ com_quem, ...a }) => ({ ...a, comQuem: com_quem })),
    modelos: modelos.map((m) => ({
      id: m.id, nome: m.nome, quando: m.quando, direta: m.direta, atualizadoPorNome: m.atualizado_por_nome, atualizadoEm: m.atualizado_em,
      dias: Object.fromEntries(m.licitacao_modelo_atividades.map((x) => [x.atividade_id, x.dias]))
    })),
    etapas: etapas.map((e) => ({ id: e.id, nome: e.nome, atividadeId: e.atividade_id }))
  };
}

export const salvarModelo = (i: { modeloId: string; dias: Record<string, number> }) =>
  chamar<void>('salvar_modelo_licitacao', { p_modelo_id: i.modeloId, p_dias: i.dias });

export interface AtividadeNova { nome: string; depoisDe: string; papel: PapelNaEpc; dias: number; uso: UsoDaAtividade; opcional: boolean }

export const salvarEtapa = (i: { id: string | null; nome: string; atividadeId: string | null; nova: AtividadeNova | null }) =>
  chamar<string>('salvar_etapa_licitacao', {
    p_id: i.id, p_nome: i.nome, p_atividade_id: i.atividadeId,
    p_nova: i.nova && { nome: i.nova.nome, depois_de: i.nova.depoisDe, papel: i.nova.papel, dias: i.nova.dias, uso: i.nova.uso, opcional: i.nova.opcional }
  });

export const retirarEtapa = (id: string) => chamar<void>('retirar_etapa_licitacao', { p_id: id });

export async function listarEpcs(): Promise<Epc[]> {
  type Linha = {
    id: string; numero: number; ano: number; portaria_numero: string | null; portaria_data: string | null; portaria_sei: string | null;
    licitacao_epc_membros: { user_id: string; nome: string; papel: PapelNaEpc }[];
    licitacao_epc_portarias: { id: number; data: string; sei: string | null; texto: string; registrado_por_nome: string | null }[];
  };
  const linhas = await ler<Linha>(
    cliente()
      .from('licitacao_epcs')
      .select('id, numero, ano, portaria_numero, portaria_data, portaria_sei, licitacao_epc_membros(user_id, nome, papel), licitacao_epc_portarias(id, data, sei, texto, registrado_por_nome)')
      .order('ano', { ascending: false })
      .order('numero', { ascending: false })
  );
  const ordem: PapelNaEpc[] = ['LIDER', 'TECNICO', 'ADMIN', 'CONTRATOS', 'REQUISITANTE'];
  return linhas.map((l) => ({
    id: l.id, numero: l.numero, ano: l.ano,
    portaria: l.portaria_numero && l.portaria_data && l.portaria_sei ? { numero: l.portaria_numero, data: l.portaria_data, sei: l.portaria_sei } : null,
    membros: l.licitacao_epc_membros.map((m) => ({ userId: m.user_id, nome: m.nome, papel: m.papel }))
      .sort((a, b) => ordem.indexOf(a.papel) - ordem.indexOf(b.papel) || a.nome.localeCompare(b.nome, 'pt-BR')),
    historico: l.licitacao_epc_portarias.map((h) => ({ id: h.id, data: h.data, sei: h.sei, texto: h.texto, registradoPorNome: h.registrado_por_nome })).sort((a, b) => a.id - b.id)
  }));
}

export const salvarEpc = (i: { id: string | null; portaria: PortariaDaEpc | null; membros: { userId: string; papel: PapelNaEpc }[] }) =>
  chamar<string>('salvar_epc_licitacao', { p_epc_id: i.id, p_portaria: i.portaria, p_membros: i.membros.map((m) => ({ user_id: m.userId, papel: m.papel })) });

export const excluirEpc = (id: string) => chamar<void>('excluir_epc_licitacao', { p_epc_id: id });
