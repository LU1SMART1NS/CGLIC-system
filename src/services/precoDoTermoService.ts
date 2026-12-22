/**
 * Preço do item nas atas de outros órgãos (migration 359): o que o termo publicado no PNCP mudou e a correção pelo
 * gestor da ata. O preço em vigor já está em itens_ata.valor_unitario; aqui vem de onde ele saiu.
 */
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { ConflitoEdicaoError, erroDeConflito } from '../utils/conflitoEdicao';

export interface PrecoDoTermo {
  /** Preço de antes do termo; nulo quando não se sabe. */
  precoAntes: number | null;
  tipo: 'REEQUILIBRIO' | 'REAJUSTE' | null;
  percentual: number | null;
  indice: string | null;
  efeitoInicio: string | null;
  sei: string;
  origem: 'GESTOR' | 'PNCP';
  informadoPorNome: string | null;
}

export interface TermoSemPreco {
  titulo: string | null;
  tipo: 'REEQUILIBRIO' | 'REAJUSTE';
  efeitoInicio: string | null;
  sei: string | null;
}

export interface PrecoDoItem {
  /** Termo de onde veio o preço em vigor; nulo: vale o preço do Compras.gov.br. */
  vigente: PrecoDoTermo | null;
  /** Termo que muda preço da ata, mas nenhum valor pôde ser lido: o gestor confere e informa. */
  semLeitura: TermoSemPreco | null;
}

export const PRECO_DO_ITEM_VAZIO: PrecoDoItem = { vigente: null, semLeitura: null };

interface LinhaTermo {
  documento_titulo: string | null;
  tipo: 'REEQUILIBRIO' | 'REAJUSTE';
  percentual: number | string | null;
  indice: string | null;
  efeito_inicio: string | null;
  sei_documento: string | null;
  itens: Array<{ numero_item: string; preco_antes: number; preco: number }> | null;
}
interface LinhaPreco {
  preco_antes: number | string | null;
  sei_apostilamento: string;
  origem: 'GESTOR' | 'PNCP';
  informado_por_nome: string | null;
  informado_em: string;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/** Junta o preço em vigor com o termo de mesmo SEI e aponta o termo que ficou sem preço lido. */
export function montarPrecoDoItem(numeroItem: string, preco: LinhaPreco | null, termos: LinhaTermo[]): PrecoDoItem {
  const termo = preco ? termos.find((t) => t.sei_documento === preco.sei_apostilamento) : undefined;
  const doItem = termo?.itens?.find((i) => Number(i.numero_item) === Number(numeroItem));
  const vigente: PrecoDoTermo | null = preco
    ? {
        precoAntes: num(doItem?.preco_antes ?? preco.preco_antes),
        tipo: termo?.tipo ?? null,
        percentual: num(termo?.percentual),
        indice: termo?.indice ?? null,
        efeitoInicio: termo?.efeito_inicio ?? null,
        sei: preco.sei_apostilamento,
        origem: preco.origem,
        informadoPorNome: preco.origem === 'GESTOR' ? preco.informado_por_nome : null
      }
    : null;
  // O gestor já informou o preço por este termo ou depois dele: não precisa mais conferir.
  const pendente = termos.find(
    (t) =>
      (t.itens ?? []).length === 0 &&
      t.sei_documento !== preco?.sei_apostilamento &&
      !(preco?.origem === 'GESTOR' && (!t.efeito_inicio || preco.informado_em.slice(0, 10) >= t.efeito_inicio))
  );
  return {
    vigente,
    semLeitura: pendente ? { titulo: pendente.documento_titulo, tipo: pendente.tipo, efeitoInicio: pendente.efeito_inicio, sei: pendente.sei_documento } : null
  };
}

const ausente = (e: { code?: string } | null) => e?.code === '42P01' || e?.code === 'PGRST205';

export async function fetchPrecoDoItem(numeroAta: string, uasg: string, numeroItem: string): Promise<PrecoDoItem> {
  if (!isSupabaseConfigured || !supabase) return PRECO_DO_ITEM_VAZIO;
  const ata = await supabase.from('atas_registro_preco').select('id').eq('numero_ata', numeroAta).eq('codigo_uasg', uasg).limit(1);
  if (ata.error) throw new Error(ata.error.message);
  const ataId = ata.data?.[0]?.id as string | undefined;
  if (!ataId) return PRECO_DO_ITEM_VAZIO;
  const [termos, preco] = await Promise.all([
    supabase
      .from('ata_termos_preco')
      .select('documento_titulo, tipo, percentual, indice, efeito_inicio, sei_documento, itens')
      .eq('ata_id', ataId)
      .order('efeito_inicio', { ascending: false }),
    supabase
      .from('itens_ata_preco_apostilado')
      .select('preco_antes, sei_apostilamento, origem, informado_por_nome, informado_em')
      .eq('ata_id', ataId)
      .eq('numero_item', numeroItem.padStart(5, '0'))
      .maybeSingle()
  ]);
  // Antes da migration 359 a tabela não existe: o cartão segue só com o preço.
  if (ausente(termos.error)) return PRECO_DO_ITEM_VAZIO;
  if (termos.error) throw new Error(termos.error.message);
  if (preco.error) throw new Error(preco.error.message);
  return montarPrecoDoItem(numeroItem, (preco.data as LinhaPreco | null) ?? null, (termos.data ?? []) as LinhaTermo[]);
}

/** Gestor da ata ou coordenador informa ou corrige o preço pelo termo. */
export async function informarPrecoDoItem(p: { itemKey: string; preco: number; sei: string; precoVisto: number }): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { error } = await supabase.rpc('informar_preco_ata_outro_orgao', {
    p_item_key: p.itemKey,
    p_preco: p.preco,
    p_sei: p.sei.trim(),
    p_preco_visto: p.precoVisto
  });
  if (!error) return;
  if (erroDeConflito(error)) throw new ConflitoEdicaoError();
  // As RPCs mandam "CÓDIGO: texto para a pessoa".
  throw new Error(String(error.message ?? 'Não foi possível gravar o preço.').replace(/^[A-Z_]+:\s*/, ''));
}
