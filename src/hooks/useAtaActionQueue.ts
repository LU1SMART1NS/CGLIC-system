import { useMemo } from 'react';
import type { ArpRecord, AtaTaskPlan } from '../types';
import { buildAtaActionQueue, type AtaActionQueue, type AtaItemSaldoInput } from '../services/ataActionQueueService';
import type { RegistroFornecedorPncp } from '../services/fornecedorAtaPncpService';
import { useAvisosResolvidos } from './useAvisosResolvidos';
import { useVinculosAConferir } from './useVinculosAConferir';
import { useProrrogacaoAtas } from './useProrrogacaoAtas';

const EMPTY_QUEUE: AtaActionQueue = {
  items: [],
  counts: { CRITICA: 0, URGENTE: 0, ATENCAO: 0, INFO: 0 },
  tarefasSemPrazo: 0,
  dispensados: []
};

export function useAtaActionQueue(
  arp: ArpRecord | null | undefined,
  saldos: AtaItemSaldoInput[],
  plan: AtaTaskPlan | null,
  fornecedor: { registro?: RegistroFornecedorPncp | null; itensNoBanco?: number; nomeDoItem?: (numeroItem: string) => string | undefined } = {}
): AtaActionQueue {
  const { porChave } = useAvisosResolvidos();
  const resolvidos = useMemo(() => new Set(porChave.keys()), [porChave]);
  const { registro = null, itensNoBanco = 0, nomeDoItem } = fornecedor;
  const { vinculos } = useVinculosAConferir();
  // Pergunta "Vai prorrogar?" (migration 357): só entra depois de lida; antes, os lembretes ficam como estavam.
  const { porChave: prorrogacao, consulta: consultaProrrogacao } = useProrrogacaoAtas();
  const prorrogacaoDasAtas = consultaProrrogacao.isSuccess ? prorrogacao : undefined;

  return useMemo(
    () => (arp ? buildAtaActionQueue({ arp, saldos, plan, avisosResolvidos: resolvidos, fornecedorPncp: registro, itensNoBanco, vinculosAConferir: vinculos, nomeDoItem, prorrogacaoDasAtas }) : EMPTY_QUEUE),
    [arp, saldos, plan, resolvidos, registro, itensNoBanco, vinculos, nomeDoItem, prorrogacaoDasAtas]
  );
}
