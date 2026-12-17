import type { StatusBadgeVariant } from '../../design-system/components/StatusBadge';
import type { EtapaPagamento, PagamentoCarteiraRow } from '../../services/financeiroCarteiraService';
import { getPaymentStatusDisplay } from '../../utils/paymentStatusDisplay';
import { dataBR, diasDesde } from './financeiroFormat';
import { COR_DA_SITUACAO } from '../../design-system/coresDaSituacao';

/** Ordem das etapas (para ordenar pela coluna Etapa). */
export const ORDEM_ETAPA: Record<EtapaPagamento, number> = {
  NA_CGLIC: 0,
  DEVOLVIDO_CORRECAO: 1,
  NA_CGOFI: 1,
  EM_ANDAMENTO: 2,
  ERRO_SIAFI: 3,
  AGUARDANDO_OB: 4,
  SEM_CONFIRMACAO: 5,
  PAGA: 6,
  CANCELADA: 7
};

export interface LinhaPagamento {
  /** Identificação da cobrança: nota fiscal/fatura ou, no ciclo, o atesto. */
  documento: string;
  referencia: string | null;
  empenho: string | null;
  valor: number;
  etapa: { label: string; variant: StatusBadgeVariant; detalhe: string | null };
  prazo: { texto: string; detalhe: string | null; atrasado: boolean; ordem: string | null };
  /** Ano da cobrança (emissão da fatura ou recebimento do ciclo), para o filtro de ano. */
  ano: string | null;
  /** Texto pesquisável da linha (sem o contrato, que a página junta). */
  busca: string;
}

const ETAPA_DO_CICLO = { CONFERENCIA: 'Conferir até', ENVIO: 'Enviar à CGOFI até', COBRANCA_CGOFI: 'Cobrar a CGOFI em' } as const;

/**
 * Aviso na fatura "sem como confirmar", pelo saldo contábil do Tesouro dos empenhos dela (migration 132). Não confirma
 * a fatura: o Tesouro diz quanto o empenho pagou, não qual fatura.
 */
const AVISO_DO_TESOURO: Record<'PAGO' | 'PARCIAL' | 'NAO_PAGO' | 'SEM', string> = {
  PAGO: 'empenho pago no Tesouro',
  PARCIAL: 'empenho pago em parte no Tesouro',
  NAO_PAGO: 'empenho sem pagamento no Tesouro',
  SEM: 'confira o pagamento no SIAFI'
};

const diasUteis = (n: number) => `${n} ${n === 1 ? 'dia útil' : 'dias úteis'}`;
const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

/** O que a tabela mostra de cada linha (ciclo da CGLIC ou fatura do Contratos.gov.br). */
export function descreverLinha(row: PagamentoCarteiraRow, hoje: Date = new Date()): LinhaPagamento {
  if (row.tipo === 'CICLO') {
    const { ciclo, faturas } = row;
    const status = getPaymentStatusDisplay(ciclo.status);
    const etapaAtual = ciclo.etapaAtual;
    const atraso = etapaAtual?.atrasado ? Math.abs(etapaAtual.diasUteisRestantes) : 0;
    const nfs =
      faturas.length > 0
        ? faturas.map((f) => f.numero ?? f.idFatura).join(', ')
        : (ciclo.itens ?? []).length > 0
          ? (ciclo.itens ?? []).map((i) => i.notaFiscal).join(', ')
          : null;
    const liquidado = ciclo.status === 'LIQUIDADO';
    // sem a data (a fonte pública não a informa, migration 353) não há como contar os dias até a OB
    const diasLiquidado = liquidado && ciclo.input.dataLiquidacao ? diasDesde(ciclo.input.dataLiquidacao, hoje) : null;
    return {
      documento: nfs ? `NF ${nfs}` : `Atesto ${ciclo.input.documentoAtestoSei || 'sem SEI'}`,
      referencia: faturas[0]?.referencia ?? null,
      empenho: faturas.find((f) => f.empenhos)?.empenhos ?? (ciclo.input.empenhoCanonicalKey?.split('-').pop() || null),
      valor: ciclo.input.valorAtesto,
      etapa: {
        label: status.label,
        variant: status.variant,
        detalhe: liquidado
          ? ciclo.input.numeroNp ?? null
          : ciclo.input.responsavelNome
            ? `Resp.: ${ciclo.input.responsavelNome}`
            : null
      },
      prazo: liquidado
        ? {
            texto: ciclo.input.dataLiquidacao ? `Liquidada em ${dataBR(ciclo.input.dataLiquidacao)}` : 'Liquidada (data não informada)',
            detalhe: diasLiquidado === null ? 'aguardando OB' : `aguardando OB há ${dias(diasLiquidado)}`,
            atrasado: (diasLiquidado ?? 0) > 5,
            ordem: ciclo.input.dataLiquidacao ?? null
          }
        : etapaAtual
        ? {
            texto: `${ETAPA_DO_CICLO[etapaAtual.etapa]} ${dataBR(etapaAtual.dataAlvo)}`,
            detalhe: etapaAtual.atrasado ? `atrasado ${diasUteis(atraso)}` : diasUteis(etapaAtual.diasUteisRestantes),
            atrasado: etapaAtual.atrasado,
            ordem: etapaAtual.dataAlvo
          }
        : { texto: '—', detalhe: null, atrasado: false, ordem: null },
      ano: ciclo.input.dataRecebimento?.slice(0, 4) ?? null,
      busca: [ciclo.input.documentoAtestoSei, ciclo.input.numeroProcessoPagamentoSei, ciclo.input.responsavelNome, ciclo.input.empenhoCanonicalKey, ciclo.input.numeroNp, nfs]
        .filter(Boolean)
        .join(' ')
    };
  }

  const f = row.fatura;
  const documento = `${f.tipo === 'Nota Fiscal' || !f.tipo ? 'NF' : f.tipo} ${f.numero ?? f.idFatura}`;
  const base = {
    documento,
    referencia: f.referencia,
    empenho: f.empenhos,
    valor: f.valorLiquido,
    ano: f.emissao?.slice(0, 4) ?? null,
    busca: [f.numero, f.np, f.ordensBancarias, f.obsAConferir, f.empenhos, f.referencia, f.situacaoTesouro ? AVISO_DO_TESOURO[f.situacaoTesouro] : null]
      .filter(Boolean)
      .join(' ')
  };
  const npCompartilhada = f.npContratos > 1 ? ` · paga também ${f.npContratos - 1} outro(s) contrato(s)` : '';
  const vencimento = f.vencimento
    ? { texto: `Vence em ${dataBR(f.vencimento)}`, detalhe: null, atrasado: false, ordem: f.vencimento }
    : { texto: `Emitida em ${dataBR(f.emissao)}`, detalhe: null, atrasado: false, ordem: f.emissao };

  switch (row.etapa) {
    case 'PAGA':
      return {
        ...base,
        etapa: { label: 'Paga', variant: COR_DA_SITUACAO.CONCLUIDO, detalhe: f.ordensBancarias ? `${f.ordensBancarias}${npCompartilhada}` : null },
        prazo: { texto: `OB em ${dataBR(f.obEmissao)}`, detalhe: null, atrasado: false, ordem: f.obEmissao }
      };
    case 'AGUARDANDO_OB': {
      const n = f.dataLiquidacao ? diasDesde(f.dataLiquidacao, hoje) : null;
      return {
        ...base,
        etapa: {
          label: 'Liquidada',
          variant: COR_DA_SITUACAO.ANDAMENTO,
          detalhe: f.np ? `${f.np}${npCompartilhada}` : 'sem NP · pagamento procurado no Portal da Transparência'
        },
        prazo: f.dataLiquidacao
          ? { texto: `Liquidada em ${dataBR(f.dataLiquidacao)}`, detalhe: `aguardando OB há ${dias(n ?? 0)}`, atrasado: (n ?? 0) > 5, ordem: f.dataLiquidacao }
          : { texto: 'Liquidada (data não informada)', detalhe: `${f.situacao ?? 'situação não informada'} no Contratos.gov.br`, atrasado: false, ordem: f.emissao }
      };
    }
    case 'SEM_CONFIRMACAO':
      return {
        ...base,
        etapa: {
          label: 'Sem como confirmar',
          variant: COR_DA_SITUACAO.NEUTRO,
          detalhe: f.pagamentoAConferir
            ? f.np
              ? `a OB da ${f.np} é de outra despesa: ${f.obsAConferir}`
              : // sem NP: o motivo vem pronto do banco (migration 352)
                (f.obsAConferir ?? 'a conferir no Portal')
            : 'a fonte não informa a NP'
        },
        prazo: {
          texto: f.dataLiquidacao ? `Liquidada em ${dataBR(f.dataLiquidacao)}` : `Emitida em ${dataBR(f.emissao)}`,
          detalhe: AVISO_DO_TESOURO[f.situacaoTesouro ?? 'SEM'],
          atrasado: false,
          ordem: f.dataLiquidacao ?? f.emissao
        }
      };
    case 'ERRO_SIAFI':
      return { ...base, etapa: { label: 'Erro no SIAFI', variant: COR_DA_SITUACAO.URGENTE, detalhe: null }, prazo: vencimento };
    case 'CANCELADA':
      return { ...base, etapa: { label: 'Cancelada', variant: COR_DA_SITUACAO.NEUTRO, detalhe: null }, prazo: vencimento };
    default:
      return { ...base, etapa: { label: f.situacao || 'Em andamento', variant: COR_DA_SITUACAO.ANDAMENTO, detalhe: null }, prazo: vencimento };
  }
}
