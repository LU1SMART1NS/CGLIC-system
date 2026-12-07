import { supabase, isSupabaseConfigured } from './supabaseClient';
import { rpcInexistente } from './empenhoSyncService';
import type { UnidadeItemRecord } from '../types';

/**
 * Órgão que deixou de vir na consulta 3 do Compras.gov.br (migration 329). Enquanto a ausência está aberta, o
 * registrado do órgão é o último número conhecido: a fonte é instável e o participante não sai da ata por sumir dela.
 */
export interface AusenciaDoOrgao {
  uasg: string;
  nomeOrgao: string | null;
  tipoUnidade: string | null;
  quantidade: number;
  atualizadoEm: string | null;
  ausenteDesde: string;
  ultimaLeituraSem: string;
  leiturasSem: number;
}

/** Depois de tantos dias sem o órgão na fonte, a tela sugere conferir pelo relatório do Contratos.gov.br. */
export const DIAS_AUSENTE_PARA_CONFERIR = 30;

/** Ausências abertas do item. Sem a migration 329 no banco, a lista fica vazia (como antes). */
export async function lerAusenciasDoItem(itemKey: string): Promise<AusenciaDoOrgao[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('itens_ata_unidades_ausencias')
    .select('uasg, nome_orgao, tipo_unidade, quantidade, atualizado_em, ausente_desde, ultima_leitura_sem, leituras_sem')
    .eq('item_key', itemKey)
    .is('voltou_em', null);
  if (error) {
    if (rpcInexistente(error) || /itens_ata_unidades_ausencias/.test(String(error.message))) return [];
    throw new Error(String(error.message || 'Erro ao ler os órgãos ausentes do Compras.gov.br.'));
  }
  return (data ?? []).map((r: any) => ({
    uasg: String(r.uasg),
    nomeOrgao: r.nome_orgao ?? null,
    tipoUnidade: r.tipo_unidade ?? null,
    quantidade: Number(r.quantidade) || 0,
    atualizadoEm: r.atualizado_em ?? null,
    ausenteDesde: String(r.ausente_desde),
    ultimaLeituraSem: String(r.ultima_leitura_sem),
    leiturasSem: Number(r.leituras_sem) || 0
  }));
}

const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

/**
 * Mesma regra do banco (registrado_efetivo, migration 329): o órgão com ausência aberta que não está na lista
 * entra com o último número. Se a lista já o traz (a fonte voltou a devolvê-lo), vale a lista. Órgão excluído na
 * fonte (dataHoraExclusao) não volta.
 */
export function aplicarAusencias(unidades: UnidadeItemRecord[], ausencias: AusenciaDoOrgao[]): UnidadeItemRecord[] {
  if (ausencias.length === 0) return unidades;
  const naLista = new Set(unidades.map((u) => digitos(u.codigoUnidade)));
  const modelo = unidades[0];
  const extras: UnidadeItemRecord[] = ausencias
    .filter((a) => !naLista.has(a.uasg))
    .map((a) => ({
      numeroAta: modelo?.numeroAta ?? '',
      unidadeGerenciadora: modelo?.unidadeGerenciadora ?? '',
      numeroItem: modelo?.numeroItem ?? '',
      codigoPdm: modelo?.codigoPdm ?? '',
      descricaoItem: modelo?.descricaoItem ?? '',
      fornecedor: modelo?.fornecedor ?? '',
      quantidadeRegistrada: a.quantidade,
      saldoAdesoes: modelo?.saldoAdesoes ?? 0,
      saldoRemanejamentoEmpenho: a.quantidade,
      qtdLimiteAdesao: modelo?.qtdLimiteAdesao ?? 0,
      qtdLimiteInformadoCompra: modelo?.qtdLimiteInformadoCompra ?? 0,
      aceitaAdesao: modelo?.aceitaAdesao ?? false,
      dataHoraInclusao: a.atualizadoEm ?? a.ausenteDesde,
      dataHoraAtualizacao: a.atualizadoEm ?? a.ausenteDesde,
      dataHoraExclusao: null,
      codigoUnidade: a.uasg,
      nomeUnidade: a.nomeOrgao ?? `UASG ${a.uasg}`,
      tipoUnidade: (a.tipoUnidade ?? 'PARTICIPANTE').toUpperCase(),
      ausenteDesde: a.ausenteDesde
    }));
  return extras.length ? [...unidades, ...extras] : unidades;
}

/** Dias inteiros desde a data (para o aviso de ausência longa). */
export function diasDesde(iso: string, agora: Date = new Date()): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.floor((agora.getTime() - t) / 86_400_000);
}
