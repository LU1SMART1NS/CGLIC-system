/**
 * Preço novo das atas de outros órgãos (SENASP participante ou adesão) pelos termos publicados no PNCP, migration 359.
 *
 * O Compras.gov.br continua com o preço homologado depois do reequilíbrio ou do reajuste. O servidor lê os arquivos
 * novos da ata no PNCP, acha o preço de cada item no termo e o banco aplica (aplicar_termos_de_preco). Roda no começo
 * do recurso 'reajuste_atas', antes da fila das atas da CGLIC: são poucas atas, uma vez por dia.
 */
import { supabase } from './supabaseClient';
import { mensagemDeErro } from './sincronizacaoFontesService';
import {
  baixar,
  FonteBloqueada,
  partesDoControle,
  PAUSA_ENTRE_PEDIDOS_MS,
  pedirLista,
  textosDoArquivo,
  URL_PNCP,
  type ArquivoPncp,
  type LeitorDeArquivos
} from './reajusteAtasSyncService';
import { lerTermoDePreco, precosDoTermo } from './termoDePrecoParser';

/** Só começa a ler uma ata com este tempo de sobra na execução: a fila das atas da CGLIC vem depois. */
const TEMPO_MINIMO_MS = 45_000;

interface AtaDeOutroOrgao {
  ata_id: string;
  numero_ata: string;
  codigo_uasg: string;
  numero_controle_pncp: string;
  documentos_pncp_lidos: number[];
  itens: Array<{ numero_item: string; preco: number }>;
}

interface Contexto {
  leitor: LeitorDeArquivos;
  fetcher: typeof fetch;
  esperar: (ms: number) => Promise<void>;
  restaMs: () => number;
}

export interface ResumoDosTermos {
  lidas: number;
  falhas: number;
  pendentes: number;
  primeiroErro: string | null;
}

const funcaoAusente = (error: { code?: string; message?: string }) =>
  error.code === 'PGRST202' || error.code === '42883' || /Could not find the function/i.test(String(error.message ?? ''));

async function lerAta(ata: AtaDeOutroOrgao, ctx: Contexto): Promise<{ lidos: number[]; termos: Array<Record<string, unknown>>; faltou: boolean }> {
  const p = partesDoControle(ata.numero_controle_pncp);
  if (!p) return { lidos: [], termos: [], faltou: false };
  const arquivos = await pedirLista<ArquivoPncp>(
    `${URL_PNCP}/${p.cnpj}/compras/${p.ano}/${p.sequencial}/atas/${p.sequencialAta}/arquivos`,
    ctx.fetcher,
    ctx.esperar
  );
  const jaLidos = new Set(ata.documentos_pncp_lidos ?? []);
  // O preço de cada item anda de termo em termo: o segundo parte do preço que o primeiro deixou.
  const itens = ata.itens.map((i) => ({ numeroItem: i.numero_item, precoAtual: Number(i.preco) }));
  const lidos: number[] = [];
  const termos: Array<Record<string, unknown>> = [];
  for (const a of [...arquivos].sort((x, y) => x.sequencialDocumento - y.sequencialDocumento)) {
    if (jaLidos.has(a.sequencialDocumento)) continue;
    // O arquivo 1 é a própria ata.
    if (a.sequencialDocumento > 1) {
      if (ctx.restaMs() < TEMPO_MINIMO_MS) return { lidos, termos, faltou: true };
      await ctx.esperar(PAUSA_ENTRE_PEDIDOS_MS);
      const bytes = await baixar(a.url, ctx.fetcher, ctx.esperar);
      const termo = bytes ? lerTermoDePreco((await textosDoArquivo(bytes, ctx.leitor)).join('\n')) : null;
      if (termo) {
        const precos = precosDoTermo(termo, itens);
        for (const novo of precos) {
          const item = itens.find((i) => i.numeroItem === novo.numeroItem);
          if (item) item.precoAtual = novo.preco;
        }
        termos.push({
          documento_pncp_sequencial: a.sequencialDocumento,
          documento_titulo: String(a.titulo ?? a.tipoDocumentoNome ?? '').slice(0, 300),
          documento_publicado_em: a.dataPublicacaoPncp?.slice(0, 10) ?? null,
          tipo: termo.tipo,
          percentual: termo.percentual,
          indice: termo.indice,
          efeito_inicio: termo.efeitoInicio,
          sei_documento: termo.sei,
          itens: precos.map((x) => ({ numero_item: x.numeroItem, preco_antes: x.precoAntes, preco: x.preco }))
        });
      }
    }
    lidos.push(a.sequencialDocumento);
  }
  return { lidos, termos, faltou: false };
}

export async function sincronizarTermosDePreco(ctx: Contexto): Promise<ResumoDosTermos> {
  const resumo: ResumoDosTermos = { lidas: 0, falhas: 0, pendentes: 0, primeiroErro: null };
  if (!supabase) return resumo;
  const { data, error } = await supabase.rpc('atas_para_termos_de_preco', { p_limite: 50 });
  if (error) {
    // Antes da migration 359, nada a ler.
    if (funcaoAusente(error)) return resumo;
    return { ...resumo, falhas: 1, primeiroErro: mensagemDeErro(error) };
  }
  const fila = (data ?? []) as AtaDeOutroOrgao[];
  for (let i = 0; i < fila.length; i++) {
    if (ctx.restaMs() < TEMPO_MINIMO_MS) {
      resumo.pendentes = fila.length - i;
      break;
    }
    const ata = fila[i];
    try {
      const { lidos, termos, faltou } = await lerAta(ata, ctx);
      const { error: erro } = await supabase.rpc('gravar_termos_de_preco', { p_payload: { ata_id: ata.ata_id, documentos_lidos: lidos, completo: !faltou, termos } });
      if (erro) throw erro;
      if (faltou) resumo.pendentes++;
      else resumo.lidas++;
    } catch (err) {
      resumo.falhas++;
      resumo.primeiroErro ??= mensagemDeErro(err);
      console.warn(`[termos de preço] ata ${ata.numero_ata} (${ata.codigo_uasg}) não pôde ser lida:`, mensagemDeErro(err));
      if (err instanceof FonteBloqueada) {
        resumo.pendentes = fila.length - i - 1;
        break;
      }
    }
  }
  return resumo;
}
