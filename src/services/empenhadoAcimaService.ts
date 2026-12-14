import { supabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Contrato × item em que a soma da quantidade REAL das notas (informada pelo gestor ou lida da nota no SIAFI) passa da
 * quantidade contratada (v_contrato_itens_empenhado_acima, migration 133). Só aviso: a gravação nunca é bloqueada. A
 * quantidade calculada pelo valor não entra (reajuste e aditivo sobem o valor sem mudar a quantidade). Item de serviço
 * conta por período de 12 meses da vigência e mostra o pior período (migration 137). Quantidade contratada quebrada
 * (valor com desconto ÷ preço da ata): compara pelo valor (migration 138).
 */
export interface EmpenhadoAcima {
  contractKey: string;
  numeroItem: number;
  descricao: string | null;
  quantidadeContratada: number;
  quantidadeEmpenhada: number;
  quantidadeAcima: number;
  notas: number;
  ultimaNota: string | null;
  /** GESTOR (quantidade informada) ou a origem do vínculo da última nota (SIAFI, VALOR, AUTO, USUARIO). */
  ultimaOrigem: string | null;
  /** Item de serviço: o excesso é do período de 12 meses da vigência abaixo (AAAA-MM-DD); nulos quando conta o total. */
  periodoInicio: string | null;
  periodoFim: string | null;
  /** Quantidade contratada quebrada: o excesso é em valor (R$), e não em quantidade. */
  peloValor: boolean;
  valorContratado: number;
  valorEmpenhado: number;
  valorAcima: number;
  /** Quantidade renovada nos termos aditivos (migration 349): já está somada em quantidadeContratada. */
  quantidadeRenovada: number;
  /** Vigência do contrato com mais de um ano: o aviso sugere registrar a renovação na prorrogação. */
  prorrogado: boolean;
}

const COLUNAS =
  'contract_key, numero_item, descricao, quantidade_contratada, quantidade_empenhada, quantidade_acima, notas, ultima_nota, ultima_origem';
const COLUNAS_NOVAS = 'periodo_inicio, periodo_fim, pelo_valor, valor_contratado, valor_empenhado, valor_acima';
const COLUNAS_RENOVACAO = 'quantidade_renovada, prorrogado';

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function empenhadoAcimaDaLinha(r: any): EmpenhadoAcima {
  return {
    contractKey: String(r.contract_key),
    numeroItem: num(r.numero_item),
    descricao: r.descricao ?? null,
    quantidadeContratada: num(r.quantidade_contratada),
    quantidadeEmpenhada: num(r.quantidade_empenhada),
    quantidadeAcima: num(r.quantidade_acima),
    notas: num(r.notas),
    ultimaNota: r.ultima_nota ?? null,
    ultimaOrigem: r.ultima_origem ?? null,
    periodoInicio: r.periodo_inicio ?? null,
    periodoFim: r.periodo_fim ?? null,
    peloValor: r.pelo_valor === true,
    valorContratado: num(r.valor_contratado),
    valorEmpenhado: num(r.valor_empenhado),
    valorAcima: num(r.valor_acima),
    quantidadeRenovada: num(r.quantidade_renovada),
    prorrogado: r.prorrogado === true
  };
}

/** Quem pôs a quantidade da última nota, em palavras ("informada pelo gestor", "pela nota no SIAFI"). */
export function textoDaOrigem(origem: string | null): string | null {
  switch (origem) {
    case 'GESTOR':
      return 'informada pelo gestor';
    case 'SIAFI':
      return 'vinculada pela nota no SIAFI';
    case 'VALOR':
      return 'vinculada pelo valor';
    case 'AUTO':
      return 'vinculada automaticamente';
    case 'USUARIO':
      return 'vinculada pela equipe';
    default:
      return null;
  }
}

type Filtro = (q: any) => any;

async function lerEmpenhadoAcima(filtro: Filtro): Promise<EmpenhadoAcima[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const ler = (colunas: string) => filtro(supabase!.from('v_contrato_itens_empenhado_acima').select(colunas));
  let { data, error } = await ler(`${COLUNAS}, ${COLUNAS_NOVAS}, ${COLUNAS_RENOVACAO}`);
  const semColunasAntigas = (e: { code?: string; message?: string } | null) => /periodo_|pelo_valor|valor_(contratado|empenhado|acima)/.test(e?.message ?? '');
  // Banco sem a migration 349: sem as colunas da renovação.
  if (error && !semColunasAntigas(error) && (error.code === '42703' || /quantidade_renovada|prorrogado/.test(error.message ?? ''))) {
    ({ data, error } = await ler(`${COLUNAS}, ${COLUNAS_NOVAS}`));
  }
  // Banco sem as migrations 137/138: lê só as colunas da 133.
  if (error && (error.code === '42703' || semColunasAntigas(error))) {
    ({ data, error } = await ler(COLUNAS));
  }
  if (error) {
    // Banco sem a migration 133: sem a pendência.
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw error;
  }
  return ((data ?? []) as any[]).map(empenhadoAcimaDaLinha);
}

export function fetchEmpenhadoAcima(): Promise<EmpenhadoAcima[]> {
  return lerEmpenhadoAcima((q) => q);
}

/** Só os itens de um contrato (Contrato 360 › Itens). */
export function fetchEmpenhadoAcimaDoContrato(contractKey: string): Promise<EmpenhadoAcima[]> {
  if (!contractKey) return Promise.resolve([]);
  return lerEmpenhadoAcima((q) => q.eq('contract_key', contractKey));
}
