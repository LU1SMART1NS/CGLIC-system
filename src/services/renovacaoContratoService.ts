import { supabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Renovação das quantidades na prorrogação do contrato (migration 349). O termo aditivo prorroga o contrato e renova
 * as quantidades: a renovação entra na execução do contrato (a empenhar, empenhado acima), mas não consome a ata.
 */
export interface RenovacaoItem {
  numeroItem: number;
  quantidade: number;
}

export interface RenovacaoDoContrato {
  id: string;
  contractKey: string;
  numeroTermo: number;
  numeroSei: string;
  periodoInicio: string;
  periodoFim: string;
  justificativa: string;
  criadoPorNome: string | null;
  criadoEm: string;
  itens: RenovacaoItem[];
}

/** Quantidade renovada de um item num contrato (soma das renovações ativas) e os termos que a compõem. */
export interface RenovadoNoItem {
  contractKey: string;
  numeroItem: number;
  quantidade: number;
  termos: Array<{ numeroTermo: number; numeroSei: string; quantidade: number }>;
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** Banco sem a migration 349: sem renovações (a tela segue como antes). */
const semTabela = (error: { code?: string } | null) => error?.code === '42P01' || error?.code === 'PGRST205';

export function renovacaoDaLinha(r: any): RenovacaoDoContrato {
  return {
    id: String(r.id),
    contractKey: String(r.contract_key),
    numeroTermo: num(r.numero_termo),
    numeroSei: String(r.numero_sei ?? ''),
    periodoInicio: String(r.periodo_inicio ?? ''),
    periodoFim: String(r.periodo_fim ?? ''),
    justificativa: String(r.justificativa ?? ''),
    criadoPorNome: r.criado_por_nome ?? null,
    criadoEm: String(r.criado_em ?? ''),
    itens: ((r.contrato_renovacao_itens ?? []) as any[])
      .map((i) => ({ numeroItem: num(i.numero_item), quantidade: num(i.quantidade) }))
      .sort((a, b) => a.numeroItem - b.numeroItem)
  };
}

export function renovadoDaLinha(r: any): RenovadoNoItem {
  return {
    contractKey: String(r.contract_key),
    numeroItem: num(r.numero_item),
    quantidade: num(r.quantidade_renovada),
    termos: ((r.termos ?? []) as any[]).map((t) => ({ numeroTermo: num(t.numero_termo), numeroSei: String(t.numero_sei ?? ''), quantidade: num(t.quantidade) }))
  };
}

/** Renovações ativas do contrato, da mais antiga à mais nova. */
export async function fetchRenovacoesDoContrato(contractKey: string): Promise<RenovacaoDoContrato[]> {
  if (!isSupabaseConfigured || !supabase || !contractKey) return [];
  const { data, error } = await supabase
    .from('contrato_renovacoes')
    .select('id, contract_key, numero_termo, numero_sei, periodo_inicio, periodo_fim, justificativa, criado_por_nome, criado_em, contrato_renovacao_itens(numero_item, quantidade)')
    .eq('contract_key', contractKey)
    .is('desfeita_em', null)
    .order('numero_termo');
  if (error) {
    if (semTabela(error)) return [];
    throw error;
  }
  return (data ?? []).map(renovacaoDaLinha);
}

/** Renovado no item da ata (pelo número do item) em cada contrato vinculado. */
export async function fetchRenovadoDoItem(contractKeys: string[], numeroItem: number): Promise<Map<string, RenovadoNoItem>> {
  const mapa = new Map<string, RenovadoNoItem>();
  if (!isSupabaseConfigured || !supabase || contractKeys.length === 0 || !Number.isFinite(numeroItem)) return mapa;
  const { data, error } = await supabase
    .from('v_contrato_itens_renovado')
    .select('contract_key, numero_item, quantidade_renovada, termos')
    .in('contract_key', contractKeys)
    .eq('numero_item', numeroItem);
  if (error) {
    if (semTabela(error)) return mapa;
    throw error;
  }
  for (const r of data ?? []) {
    const l = renovadoDaLinha(r);
    mapa.set(l.contractKey, l);
  }
  return mapa;
}

export interface RegistrarRenovacaoInput {
  contractKey: string;
  numeroTermo: number;
  numeroSei: string;
  periodoInicio: string;
  periodoFim: string;
  itens: RenovacaoItem[];
  justificativa: string;
}

export async function registrarRenovacao(input: RegistrarRenovacaoInput): Promise<void> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Banco não configurado.');
  const { error } = await supabase.rpc('registrar_renovacao_contrato', {
    p_contract_key: input.contractKey,
    p_numero_termo: input.numeroTermo,
    p_numero_sei: input.numeroSei,
    p_periodo_inicio: input.periodoInicio,
    p_periodo_fim: input.periodoFim,
    p_itens: input.itens.map((i) => ({ numero_item: i.numeroItem, quantidade: i.quantidade })),
    p_justificativa: input.justificativa
  });
  if (error) throw new Error(mensagemDoErro(error.message));
}

export async function desfazerRenovacao(id: string, motivo: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Banco não configurado.');
  const { error } = await supabase.rpc('desfazer_renovacao_contrato', { p_id: id, p_motivo: motivo });
  if (error) throw new Error(mensagemDoErro(error.message));
}

/** "DUPLICATE: Este termo..." → "Este termo..." (o código antes dos dois-pontos é para o log). */
export function mensagemDoErro(message: string | undefined): string {
  const m = /^[A-Z_]+:\s*(.+)$/s.exec(message ?? '');
  return m ? m[1] : message || 'Não foi possível gravar.';
}
