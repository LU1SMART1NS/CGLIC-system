/**
 * Documentos novos das atas no PNCP (recurso 'documentos_ata', UASG 000000, migration 327).
 *
 * O aditivo de valor de uma ata de outro órgão em que a SENASP é participante (atas 00005/2025 e 00008/2025 da UASG
 * 200342, relato de 03/12/2026) passou sem aviso: a fila do reajuste só lê atas GERENCIADORA e o parser só reconhece
 * reajuste por índice. O PNCP marca todo arquivo da ata como "Ata de Registro de Preços", então só o título livre
 * distingue um aditivo de preço de uma prorrogação. Quem diz o que o documento faz é o gestor da ata.
 *
 * Este recurso só detecta. De 3 em 3 horas ele pega no banco as atas vigentes (qualquer papel: gerenciadora,
 * participante ou adesão) ainda não conferidas nas últimas 5 horas (atas_para_documentos), lista os arquivos da ata
 * no PNCP (uma consulta por ata, sem baixar PDF) e grava cada documento de sequencial maior que 1
 * (gravar_documentos_da_ata). O banco decide se o documento pede classificação (publicado a partir da data de corte) e
 * nunca refaz uma classificação.
 */
import { supabase } from './supabaseClient';
import { executarComReserva, mensagemDeErro, UASG_TODAS, type ResultadoSincronizacao } from './sincronizacaoFontesService';
import { partesDoControle, pedirLista } from './reajusteAtasSyncService';

export const RECURSO_DOCUMENTOS_ATA = 'documentos_ata' as const;
export const FONTE_PNCP_DOCUMENTOS_ATA = 'PNCP (documentos das atas)';
/** Tempo máximo lendo o PNCP numa execução (a Edge Function tem 150 s). */
export const ORCAMENTO_DOCUMENTOS_ATA_MS = 95_000;
/** Agendamento de 3 em 3 horas (migration 327): a validade é menor para nenhuma execução ser pulada. */
const VALIDADE_DOCUMENTOS_ATA = '2 hours';
/** O PNCP bloqueia pedidos seguidos demais (medido em 23/10/2026, ver reajusteAtasSyncService). */
const PAUSA_ENTRE_PEDIDOS_MS = 700;
const TEMPO_MINIMO_POR_ATA_MS = 6_000;
const FALHAS_SEGUIDAS_PARA_PARAR = 4;
const TAMANHO_DO_LOTE = 80;
const URL_PNCP = '/api-pncp/api/pncp/v1/orgaos';

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface AtaDaFilaDeDocumentos {
  ata_id: string;
  numero_ata: string;
  codigo_uasg: string;
  numero_controle_pncp: string;
  papel_senasp: string;
}

interface ArquivoDaAta {
  sequencialDocumento: number;
  titulo?: string;
  tipoDocumentoNome?: string;
  dataPublicacaoPncp?: string;
}

export interface DocumentoParaGravar {
  sequencial: number;
  titulo: string;
  publicado_em: string | null;
}

/** O arquivo 1 é a própria ata; os seguintes são aditivos, apostilamentos e termos. */
export function documentosDaListagem(arquivos: ArquivoDaAta[]): DocumentoParaGravar[] {
  const vistos = new Set<number>();
  const documentos: DocumentoParaGravar[] = [];
  for (const a of [...arquivos].sort((x, y) => x.sequencialDocumento - y.sequencialDocumento)) {
    const sequencial = Number(a.sequencialDocumento);
    if (!Number.isInteger(sequencial) || sequencial <= 1 || vistos.has(sequencial)) continue;
    vistos.add(sequencial);
    documentos.push({
      sequencial,
      titulo: String(a.titulo ?? a.tipoDocumentoNome ?? '').trim().slice(0, 300),
      publicado_em: a.dataPublicacaoPncp ? a.dataPublicacaoPncp.slice(0, 10) : null
    });
  }
  return documentos;
}

export interface OpcoesDocumentosAta {
  forcar?: boolean;
  orcamentoMs?: number;
  fetcher?: typeof fetch;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}

async function filaDoBanco(limite = TAMANHO_DO_LOTE): Promise<AtaDaFilaDeDocumentos[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('atas_para_documentos', { p_limite: limite });
  if (error) throw error;
  return (data ?? []) as AtaDaFilaDeDocumentos[];
}

/** Teste do servidor, sem gravar: quantas atas estão na fila e quantas por papel. */
export async function contarDocumentosDasAtasPendentes(): Promise<Record<string, unknown>> {
  const fila = await filaDoBanco(500);
  const porPapel: Record<string, number> = {};
  for (const a of fila) porPapel[a.papel_senasp] = (porPapel[a.papel_senasp] ?? 0) + 1;
  return { naFila: fila.length, porPapel };
}

export async function sincronizarDocumentosDasAtas(opts: OpcoesDocumentosAta = {}): Promise<ResultadoSincronizacao> {
  const agora = opts.agora ?? (() => Date.now());
  const esperar = opts.esperar ?? dormir;
  const fetcher = opts.fetcher ?? fetch;
  const orcamento = opts.orcamentoMs ?? ORCAMENTO_DOCUMENTOS_ATA_MS;

  return executarComReserva(RECURSO_DOCUMENTOS_ATA, UASG_TODAS, { forcar: opts.forcar, validade: VALIDADE_DOCUMENTOS_ATA }, async () => {
    const inicio = agora();
    const restaMs = () => orcamento - (agora() - inicio);
    const fila = await filaDoBanco();
    let conferidas = 0;
    let novos = 0;
    let falhas = 0;
    let seguidas = 0;
    let pendentes = 0;
    let primeiroErro: string | null = null;

    for (let i = 0; i < fila.length; i++) {
      if (restaMs() < TEMPO_MINIMO_POR_ATA_MS) {
        pendentes = fila.length - i;
        break;
      }
      const ata = fila[i];
      const p = partesDoControle(ata.numero_controle_pncp);
      if (!p || !supabase) continue;
      try {
        if (i > 0) await esperar(PAUSA_ENTRE_PEDIDOS_MS);
        const arquivos = await pedirLista<ArquivoDaAta>(
          `${URL_PNCP}/${p.cnpj}/compras/${p.ano}/${p.sequencial}/atas/${p.sequencialAta}/arquivos`,
          fetcher,
          esperar
        );
        const documentos = documentosDaListagem(arquivos);
        const { data, error } = await supabase.rpc('gravar_documentos_da_ata', { p_payload: { ata_id: ata.ata_id, documentos } });
        if (error) throw error;
        novos += Number(data) || 0;
        conferidas++;
        seguidas = 0;
      } catch (err) {
        falhas++;
        seguidas++;
        primeiroErro ??= mensagemDeErro(err);
        console.warn(`[documentos_ata] ata ${ata.numero_ata} (UASG ${ata.codigo_uasg}) não pôde ser conferida:`, mensagemDeErro(err));
        if (seguidas >= FALHAS_SEGUIDAS_PARA_PARAR) {
          pendentes = fila.length - i - 1;
          break;
        }
      }
    }

    const problemas: string[] = [];
    if (falhas > 0) problemas.push(`${falhas} ${falhas === 1 ? 'ata não pôde ser conferida' : 'atas não puderam ser conferidas'} (${primeiroErro})`);
    if (pendentes > 0) problemas.push(`${pendentes} ${pendentes === 1 ? 'ata ficou' : 'atas ficaram'} para a próxima execução`);
    return problemas.length > 0
      ? { status: 'PARCIAL', total: novos, fontesComFalha: falhas > 0 ? [FONTE_PNCP_DOCUMENTOS_ATA] : [], mensagem: `${conferidas} atas conferidas, ${novos} documentos novos; ${problemas.join(' e ')}.` }
      : { status: 'SUCESSO', total: novos, fontesComFalha: [], mensagem: `${conferidas} atas conferidas, ${novos} documentos novos.` };
  });
}
