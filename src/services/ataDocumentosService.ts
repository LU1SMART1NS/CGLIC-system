/**
 * Aditivos das atas no PNCP (migration 327): documentos novos detectados pelo servidor (recurso 'documentos_ata'), a
 * classificação feita pelo gestor da ata ou coordenador e o lançamento do preço informado pelo documento.
 *
 * O PNCP marca todo arquivo da ata como "Ata de Registro de Preços": só o título livre distingue um aditivo de preço de
 * uma prorrogação. Por isso o documento chega A_CLASSIFICAR e quem diz o que ele altera é o usuário. Vale para atas de
 * qualquer papel (gerenciadora, participante e adesão). Sem a migration aplicada, as leituras voltam vazias.
 */
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { ConflitoEdicaoError, erroDeConflito } from '../utils/conflitoEdicao';

export type EfeitoDoAditivo = 'PRECO' | 'QUANTIDADE' | 'DESCRICAO';
export type SituacaoDoDocumento = 'A_CLASSIFICAR' | 'CLASSIFICADO' | 'ANTERIOR_A_CARGA';

export const EFEITOS_DO_ADITIVO: readonly EfeitoDoAditivo[] = ['PRECO', 'QUANTIDADE', 'DESCRICAO'];
export const ROTULO_EFEITO: Record<EfeitoDoAditivo, string> = {
  PRECO: 'Preço unitário',
  QUANTIDADE: 'Quantitativo',
  DESCRICAO: 'Descrição do item'
};

export interface DocumentoDaAta {
  ataId: string;
  sequencial: number;
  titulo: string;
  publicadoEm: string | null;
  situacao: SituacaoDoDocumento;
  efeitos: EfeitoDoAditivo[];
  efeitosTratados: EfeitoDoAditivo[];
  origem: 'GESTOR' | 'AUTOMATICA' | null;
  classificadoPorNome: string | null;
  classificadoEm: string | null;
  observacao: string | null;
}

/** Documento com a ata a que pertence, para os avisos do Início. */
export interface DocumentoPendente extends DocumentoDaAta {
  numeroAta: string;
  codigoUasg: string;
}

/** Efeitos já classificados que ainda não foram lançados no sistema. */
export const efeitosPendentes = (d: Pick<DocumentoDaAta, 'situacao' | 'efeitos' | 'efeitosTratados'>): EfeitoDoAditivo[] =>
  d.situacao === 'CLASSIFICADO' ? d.efeitos.filter((e) => !d.efeitosTratados.includes(e)) : [];

export const pedeClassificacao = (d: Pick<DocumentoDaAta, 'situacao'>): boolean => d.situacao === 'A_CLASSIFICAR';
export const temPendencia = (d: DocumentoDaAta): boolean => pedeClassificacao(d) || efeitosPendentes(d).length > 0;
/** Quantos documentos pedem ação: a classificar, ou classificados com algum efeito ainda sem lançamento. */
export const contarPendencias = (documentos: DocumentoDaAta[]): number => documentos.filter(temPendencia).length;

const tabelaAusente = (error: any) =>
  error?.code === '42P01' || error?.code === 'PGRST205' || error?.code === 'PGRST202' || error?.code === '42883' ||
  /does not exist|Could not find the (table|function)/i.test(String(error?.message ?? ''));

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.');
  return supabase;
}

const lista = (v: unknown): EfeitoDoAditivo[] => (Array.isArray(v) ? v.filter((e): e is EfeitoDoAditivo => (EFEITOS_DO_ADITIVO as readonly string[]).includes(e)) : []);

export function paraDocumento(r: any): DocumentoDaAta {
  return {
    ataId: r.ata_id,
    sequencial: Number(r.documento_sequencial),
    titulo: String(r.titulo ?? ''),
    publicadoEm: r.publicado_em ? String(r.publicado_em).slice(0, 10) : null,
    situacao: r.situacao,
    efeitos: lista(r.efeitos),
    efeitosTratados: lista(r.efeitos_tratados),
    origem: r.origem_classificacao ?? null,
    classificadoPorNome: r.classificado_por_nome ?? null,
    classificadoEm: r.classificado_em ?? null,
    observacao: r.observacao ?? null
  };
}

/** Os documentos de uma ata, do mais novo ao mais antigo. Qualquer papel da SENASP (a ata é achada pelo número e a UASG). */
export async function fetchDocumentosDaAta(numeroAta: string, uasg: string): Promise<DocumentoDaAta[]> {
  if (!isSupabaseConfigured || !supabase || !numeroAta || !uasg) return [];
  const ata = await supabase.from('atas_registro_preco').select('id').eq('numero_ata', numeroAta).eq('codigo_uasg', uasg).limit(1);
  if (ata.error) throw new Error(ata.error.message);
  const ataId = ata.data?.[0]?.id as string | undefined;
  if (!ataId) return [];
  const { data, error } = await supabase.from('ata_documentos_pncp').select('*').eq('ata_id', ataId).order('documento_sequencial', { ascending: false });
  if (error) {
    if (tabelaAusente(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map(paraDocumento);
}

/** O que pede ação em todas as atas (Início): a classificar, ou classificado e ainda sem o efeito lançado. */
export async function fetchDocumentosPendentes(): Promise<DocumentoPendente[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('ata_documentos_pncp')
    .select('*, atas_registro_preco!inner(numero_ata, codigo_uasg)')
    .in('situacao', ['A_CLASSIFICAR', 'CLASSIFICADO']);
  if (error) {
    if (tabelaAusente(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? [])
    .map((r: any) => {
      const ata = Array.isArray(r.atas_registro_preco) ? r.atas_registro_preco[0] : r.atas_registro_preco;
      return { ...paraDocumento(r), numeroAta: String(ata?.numero_ata ?? ''), codigoUasg: String(ata?.codigo_uasg ?? '') };
    })
    .filter(temPendencia);
}

function erroDaGravacao(error: any): Error {
  if (erroDeConflito(error)) return new ConflitoEdicaoError();
  const msg = String(error?.message ?? 'Não foi possível gravar.');
  // As RPCs mandam "CÓDIGO: texto para a pessoa"; a tela mostra só o texto.
  return new Error(msg.replace(/^[A-Z_]+:\s*/, ''));
}

/** Efeitos vazios = o documento não altera valor (prorrogação, por exemplo). Gestor da ata ou coordenador. */
export async function classificarDocumentoAta(p: { ataId: string; sequencial: number; efeitos: EfeitoDoAditivo[]; observacao?: string }): Promise<void> {
  const { error } = await requireSupabase().rpc('classificar_documento_ata', {
    p_ata_id: p.ataId,
    p_sequencial: p.sequencial,
    p_efeitos: p.efeitos,
    p_observacao: p.observacao?.trim() || null
  });
  if (error) throw erroDaGravacao(error);
}

/** Quantitativo e descrição ainda não têm campo próprio: o gestor lança onde já faz hoje e marca como tratado. */
export async function marcarEfeitoTratado(p: { ataId: string; sequencial: number; efeito: EfeitoDoAditivo }): Promise<void> {
  const { error } = await requireSupabase().rpc('marcar_efeito_tratado_ata', { p_ata_id: p.ataId, p_sequencial: p.sequencial, p_efeito: p.efeito });
  if (error) throw erroDaGravacao(error);
}

/** Preço unitário de cada item que o aditivo mudou (número do item → R$). */
export async function informarPrecoAditivo(p: { ataId: string; sequencial: number; precos: Record<string, number> }): Promise<void> {
  const { error } = await requireSupabase().rpc('informar_preco_aditivo', { p_ata_id: p.ataId, p_sequencial: p.sequencial, p_precos: p.precos });
  if (error) throw erroDaGravacao(error);
}
