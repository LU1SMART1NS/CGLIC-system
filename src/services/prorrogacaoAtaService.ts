import { isSupabaseConfigured, supabase } from './supabaseClient';
import type { SeverityLevel } from '../design-system/tokens';
import { formatDateBR } from './temporalEngineService';

/**
 * Pergunta "Vai prorrogar?" das atas gerenciadas (migration 357, D1–D5 aprovadas em 21/12/2026).
 * A ata vale 1 ano e pode ser prorrogada uma vez (Lei 14.133, art. 84): o sistema pergunta ao gestor
 * a partir de 180 dias do fim, em vez de pôr sozinho as 13 tarefas da prorrogação.
 */
export type EstadoProrrogacaoAta =
  /** Vigência acima de 1 ano ou termo de prorrogação no PNCP: já prorrogada, não pode de novo. */
  | 'NAO_PRORROGAVEL'
  | 'SIM'
  | 'NAO'
  /** Já tem o módulo de prorrogação deste ciclo (posto antes da pergunta ou à mão). */
  | 'MODULO'
  /** O módulo deste ciclo foi dispensado com justificativa. */
  | 'DISPENSADO'
  /** Prorrogável, mas faltam mais de 180 dias. */
  | 'FORA_DA_JANELA'
  /** "Ainda não sei" e a data de perguntar de novo não chegou. */
  | 'AGUARDANDO'
  | 'PERGUNTAR';

export type RespostaProrrogacao = 'SIM' | 'NAO' | 'DEPOIS';

export interface ProrrogacaoDaAta {
  ataKey: string;
  numeroAta: string;
  codigoUasg: string;
  /** "90010/2025": as atas do mesmo pregão respondem juntas. */
  compra: string;
  inicio: string | null;
  fim: string;
  /** D−120: consulta ao fornecedor. */
  consultaFornecedorEm: string;
  estado: EstadoProrrogacaoAta;
  resposta: RespostaProrrogacao | null;
  motivo: string | null;
  justificativa: string | null;
  processoSei: string | null;
  perguntarEm: string | null;
  respondidoPorNome: string | null;
  respondidoEm: string | null;
  moduloId: string | null;
}

export const MOTIVOS_NAO_PRORROGAR = [
  'Nova licitação já planejada ou em andamento',
  'Saldo da ata esgotado',
  'Fornecedor não aceita prorrogar',
  'Preço registrado deixou de ser vantajoso',
  'Não há mais demanda',
  'Outro motivo'
] as const;

/** Estados em que a pergunta ainda pode ser respondida. */
export const ESTADOS_COM_PERGUNTA: ReadonlySet<EstadoProrrogacaoAta> = new Set(['PERGUNTAR', 'AGUARDANDO', 'FORA_DA_JANELA']);

/**
 * Estados em que o aviso de fim da vigência (90d) não cabe: a ata ainda vai ser prorrogada ou o gestor
 * vai responder. Nos outros (não prorrogável, Não, dispensado) ele avisa para planejar a nova compra.
 */
export const ESTADOS_SEM_AVISO_DE_FIM: ReadonlySet<EstadoProrrogacaoAta> = new Set(['PERGUNTAR', 'AGUARDANDO', 'SIM', 'MODULO']);

/** Mesma chave das atas na central de prazos ("NÚMERO-UASG"). */
export const chaveDaProrrogacao = (numeroAta: string, uasg: string) => `${numeroAta}-${uasg}`;

/** Dias corridos entre hoje e a data (AAAA-MM-DD), no fuso local. */
export function diasAte(dataIso: string, hoje: Date = new Date()): number {
  const [y, m, d] = dataIso.slice(0, 10).split('-').map(Number);
  const alvo = new Date(y, m - 1, d).getTime();
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  return Math.round((alvo - base) / 86400000);
}

/** Urgente a 30 dias do fim; atenção depois da consulta ao fornecedor (D−120); antes, informativa. */
export function nivelDaPergunta(fim: string, hoje: Date = new Date()): SeverityLevel {
  const dias = diasAte(fim, hoje);
  if (dias <= 30) return 'URGENTE';
  if (dias <= 120) return 'ATENCAO';
  return 'INFO';
}

const COLUNAS =
  'ata_key, numero_ata, codigo_uasg, numero_compra, ano_compra, inicio, fim, consulta_fornecedor_em, estado, resposta, motivo, justificativa, processo_sei, perguntar_em, respondido_por_nome, respondido_em, modulo_id';

export function mapearProrrogacao(r: any): ProrrogacaoDaAta {
  return {
    ataKey: String(r.ata_key),
    numeroAta: String(r.numero_ata),
    codigoUasg: String(r.codigo_uasg),
    compra: r.numero_compra && r.ano_compra ? `${r.numero_compra}/${r.ano_compra}` : '',
    inicio: r.inicio ?? null,
    fim: String(r.fim),
    consultaFornecedorEm: String(r.consulta_fornecedor_em),
    estado: r.estado as EstadoProrrogacaoAta,
    resposta: (r.resposta as RespostaProrrogacao | null) ?? null,
    motivo: r.motivo ?? null,
    justificativa: r.justificativa ?? null,
    processoSei: r.processo_sei ?? null,
    perguntarEm: r.perguntar_em ?? null,
    respondidoPorNome: r.respondido_por_nome ?? null,
    respondidoEm: r.respondido_em ?? null,
    moduloId: r.modulo_id ?? null
  };
}

/** Situação da prorrogação de todas as atas gerenciadas vigentes (~140 linhas). */
export async function fetchProrrogacaoDasAtas(): Promise<ProrrogacaoDaAta[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase.from('v_ata_prorrogacao').select(COLUNAS).order('fim');
  if (error) throw error;
  return (data ?? []).map(mapearProrrogacao);
}

const UASGS_DA_MESMA_ATA = ['200330', '200331'];

/**
 * Mapa por "NÚMERO-UASG", o formato que a central de prazos e as filas usam. A view traz uma linha por ata (a da
 * 200331 quando está nas duas UASGs da CGLIC); `nasDuasUasgs` repete a linha na outra UASG, para a Ata 360 aberta
 * por ela. O Início não repete: cada UASG tem o seu painel e a pergunta sairia duas vezes.
 */
export function mapaDaProrrogacao(lista: readonly ProrrogacaoDaAta[], nasDuasUasgs = false): Map<string, ProrrogacaoDaAta> {
  const mapa = new Map<string, ProrrogacaoDaAta>();
  for (const p of lista) {
    mapa.set(chaveDaProrrogacao(p.numeroAta, p.codigoUasg), p);
    if (nasDuasUasgs && UASGS_DA_MESMA_ATA.includes(p.codigoUasg)) {
      for (const outra of UASGS_DA_MESMA_ATA) {
        const chave = chaveDaProrrogacao(p.numeroAta, outra);
        if (!mapa.has(chave)) mapa.set(chave, p);
      }
    }
  }
  return mapa;
}

/** Atas do mesmo pregão (mesma compra e UASG) ainda com a pergunta aberta, da que vence primeiro. */
export function atasDoPregaoComPergunta(lista: readonly ProrrogacaoDaAta[], ata: ProrrogacaoDaAta): ProrrogacaoDaAta[] {
  const doPregao = ata.compra
    ? lista.filter((p) => p.compra === ata.compra && p.codigoUasg === ata.codigoUasg && ESTADOS_COM_PERGUNTA.has(p.estado))
    : [];
  const grupo = doPregao.some((p) => p.ataKey === ata.ataKey) ? doPregao : [ata, ...doPregao];
  return [...grupo].sort((a, b) => a.fim.localeCompare(b.fim) || a.numeroAta.localeCompare(b.numeroAta));
}

export interface ResponderProrrogacaoInput {
  atas: string[];
  resposta: RespostaProrrogacao;
  motivo?: string;
  justificativa?: string;
  processoSei?: string;
}

export async function responderProrrogacaoRpc(input: ResponderProrrogacaoInput): Promise<unknown> {
  if (!supabase) throw new Error('Banco indisponível.');
  const { data, error } = await supabase.rpc('responder_prorrogacao_ata', {
    p_atas: input.atas,
    p_resposta: input.resposta,
    p_motivo: input.motivo ?? null,
    p_justificativa: input.justificativa ?? null,
    p_processo_sei: input.processoSei ?? null
  });
  if (error) throw error;
  return data;
}

export async function desfazerRespostaProrrogacaoRpc(ataKey: string): Promise<unknown> {
  if (!supabase) throw new Error('Banco indisponível.');
  const { data, error } = await supabase.rpc('desfazer_resposta_prorrogacao_ata', { p_ata_key: ataKey });
  if (error) throw error;
  return data;
}

/** Texto da resposta dada, para a faixa da Ata 360. */
export function textoDaResposta(p: ProrrogacaoDaAta): string | null {
  const quem = [p.respondidoPorNome, p.respondidoEm ? formatDateBR(p.respondidoEm.slice(0, 10)) : null].filter(Boolean).join(' em ');
  const por = quem ? ` (${quem})` : '';
  if (p.estado === 'SIM') return `Vai prorrogar${por}: o módulo Prorrogação e reajuste está no plano.`;
  if (p.estado === 'NAO') return `Não vai prorrogar${por}: ${p.motivo ?? ''}${p.justificativa ? `. ${p.justificativa}` : ''}`;
  if (p.estado === 'AGUARDANDO' && p.perguntarEm) return `Ainda não sabia${por}: a pergunta volta em ${formatDateBR(p.perguntarEm)}.`;
  return null;
}
