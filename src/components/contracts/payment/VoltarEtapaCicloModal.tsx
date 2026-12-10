import React, { useState } from 'react';
import { useToast } from '../../../design-system';
import { VoltarEtapaJanela } from '../../mesa/VoltarEtapaJanela';
import type { PaymentFollowUpCycle } from '../../../types/paymentFollowUp';
import { getPaymentStatusDisplay } from '../../../utils/paymentStatusDisplay';
import { voltaDoCiclo } from './voltarEtapaCiclo';
import { errorMessage } from './cicloPagamentoShared';
import { formatCurrency } from '../../../utils/format';

/** Mínimo de letras do motivo, o mesmo da Fiscalização (o banco confere). */
const MOTIVO_MINIMO = 10;

/**
 * Voltar etapa do ciclo de pagamento: a mesma janela da Fiscalização e do pedido de emenda. Desfaz só o último
 * marco; depois o usuário refaz o passo com as informações certas.
 */
export const VoltarEtapaCicloModal: React.FC<{
  cycle: PaymentFollowUpCycle | null;
  registradoPorNome?: string;
  onClose: () => void;
  onSubmit: (input: { cycleKey: string; motivo: string; registradoPorNome?: string }) => Promise<void>;
}> = ({ cycle, registradoPorNome, onClose, onSubmit }) => {
  const toast = useToast();
  const [salvando, setSalvando] = useState(false);
  if (!cycle) return null;
  const v = voltaDoCiclo(cycle);
  const voltar = async (motivo: string) => {
    setSalvando(true);
    try {
      await onSubmit({ cycleKey: cycle.cycleKey, motivo, registradoPorNome });
      toast.success(`O ciclo voltou para "${v.para}". Refaça o passo com as informações certas.`);
      onClose();
    } catch (err) {
      toast.error(`Não foi possível voltar: ${errorMessage(err, 'erro desconhecido')}`);
    } finally {
      setSalvando(false);
    }
  };
  return (
    <VoltarEtapaJanela
      testId="payment-voltar-modal"
      para={v.para}
      contexto={`Ciclo de ${formatCurrency(cycle.input.valorAtesto)} · hoje em "${getPaymentStatusDisplay(cycle.status).label}"`}
      apaga={v.apaga}
      impede={v.impede}
      ondeFica="histórico do ciclo, riscado"
      exemplo="Ex.: informei o SEI do despacho errado; conferi o ciclo errado"
      minimo={MOTIVO_MINIMO}
      salvando={salvando}
      onClose={onClose}
      onVoltar={(motivo) => void voltar(motivo)}
    />
  );
};
