import type { PaymentCycleEvent, PaymentCycleEventTipo, PaymentFollowUpCycle, PaymentWorkflowStatus } from '../../../types/paymentFollowUp';
import { getPaymentStatusDisplay } from '../../../utils/paymentStatusDisplay';
import { isoToBR } from './paymentFormUtils';

/**
 * Voltar etapa do ciclo de pagamento (migration 335): desfaz só o último marco, como na Fiscalização e no pedido de
 * emenda. A regra é a da função voltar_etapa_ciclo_pagamento; aqui só se monta o que a janela mostra.
 */

/** Marcos que mudam a situação do ciclo e a situação que cada um deixa. */
const SITUACAO_APOS: Partial<Record<PaymentCycleEventTipo, PaymentWorkflowStatus>> = {
  RECEBIDO: 'RECEBIDO',
  CONFERIDO: 'CONFERIDO',
  PENDENCIA: 'COM_PENDENCIA',
  RETORNO: 'RECEBIDO',
  ENVIADO_CGOFI: 'ENVIADO_CGOFI',
  DEVOLVIDO: 'DEVOLVIDO',
  LIQUIDADO: 'LIQUIDADO',
  PAGO: 'PAGO',
  OB_CANCELADA: 'LIQUIDADO',
  CANCELADO: 'CANCELADO'
};

export interface VoltaDoCiclo {
  /** Rótulo da situação para onde volta; nulo quando não volta. */
  para: string | null;
  /** O que sai ("o envio à CGOFI de 05/12/2026, SEI 1234567"). */
  apaga: string | null;
  /** Por que não volta. */
  impede: string | null;
  /** O botão aparece: no Recebido também, com a explicação de que não há etapa antes. */
  mostrar: boolean;
}

const marcosEmVigor = (eventos: PaymentCycleEvent[]) =>
  [...eventos].filter((e) => !e.desfeito && SITUACAO_APOS[e.tipo]).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

function descricao(e: PaymentCycleEvent, cycle: PaymentFollowUpCycle, eventos: PaymentCycleEvent[]): string {
  const data = isoToBR(e.dataEvento);
  switch (e.tipo) {
    case 'CONFERIDO':
      return `a conclusão da conferência de ${data} (as respostas do checklist ficam para a nova conferência)`;
    case 'PENDENCIA':
      return `a devolução para correção de ${data}${e.motivo ? ` (${e.motivo})` : ''}`;
    case 'RETORNO':
      return `o recebimento de volta de ${data}`;
    case 'ENVIADO_CGOFI': {
      const partes = [`o envio à CGOFI de ${data}${e.sei ? `, SEI ${e.sei}` : ''}`];
      const faturas = (cycle.faturas ?? []).length;
      if (faturas > 0) partes.push(faturas === 1 ? 'a fatura ligada ao ciclo' : `as ${faturas} faturas ligadas ao ciclo`);
      if (eventos.some((x) => !x.desfeito && x.tipo === 'ENVIADO_COLOG' && x.criadoEm === e.criadoEm)) partes.push('o envio à COLOG feito junto');
      return partes.join(', ');
    }
    case 'DEVOLVIDO':
      return `a devolução da CGOFI de ${data}${e.motivo ? ` (${e.motivo})` : ''}`;
    case 'PAGO':
      return `o pagamento de ${data}${e.numeroOb ? `, OB ${e.numeroOb}` : ''}`;
    case 'CANCELADO':
      return `o cancelamento de ${data}`;
    default:
      return `o registro de ${data}`;
  }
}

/** Para onde o ciclo volta, o que sai e, quando não volta, por quê. */
export function voltaDoCiclo(cycle: PaymentFollowUpCycle): VoltaDoCiclo {
  const eventos = cycle.eventos ?? [];
  const marcos = marcosEmVigor(eventos);
  const ultimo = marcos[marcos.length - 1];
  const nao = (impede: string): VoltaDoCiclo => ({ para: null, apaga: null, impede, mostrar: true });
  if (!ultimo) return { para: null, apaga: null, impede: null, mostrar: false };
  if (ultimo.tipo === 'RECEBIDO') {
    return nao(
      'Este é o primeiro passo do ciclo: não há etapa para voltar. Para corrigir o processo SEI, as datas, o vencimento, o prazo de conferência ou as notas, use "Corrigir dados do recebimento". Se o ciclo foi aberto por engano, cancele-o.'
    );
  }
  if (ultimo.automatico) {
    return nao(
      'Este passo foi registrado pelo sistema a partir do SIAFI/Tesouro (liquidação ou ordem bancária) e não volta por aqui. Se a CGOFI devolveu o processo, use "Registrar resultado da CGOFI".'
    );
  }
  if (SITUACAO_APOS[ultimo.tipo] !== cycle.status) {
    return nao('O histórico do ciclo não bate com a situação atual. Peça ao coordenador para conferir.');
  }
  const anterior = marcos[marcos.length - 2];
  const status = (anterior && SITUACAO_APOS[anterior.tipo]) || 'RECEBIDO';
  let apaga = descricao(ultimo, cycle, eventos);
  if (ultimo.tipo === 'CANCELADO' && ['ENVIADO_CGOFI', 'LIQUIDADO'].includes(status)) {
    apaga += '. As faturas que estavam ligadas não voltam sozinhas: o sistema liga de novo a única candidata, ou use Escolher fatura';
  }
  return { para: getPaymentStatusDisplay(status).label, apaga, impede: null, mostrar: true };
}
