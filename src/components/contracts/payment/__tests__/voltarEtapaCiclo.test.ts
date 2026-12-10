import { describe, expect, it } from 'vitest';
import { voltaDoCiclo } from '../voltarEtapaCiclo';
import type { PaymentCycleEvent, PaymentFollowUpCycle } from '../../../../types/paymentFollowUp';

const ev = (id: string, tipo: PaymentCycleEvent['tipo'], criadoEm: string, over: Partial<PaymentCycleEvent> = {}): PaymentCycleEvent => ({
  id, tipo, dataEvento: criadoEm.slice(0, 10), criadoEm, ...over
});

const ciclo = (status: PaymentFollowUpCycle['status'], eventos: PaymentCycleEvent[], over: Partial<PaymentFollowUpCycle> = {}) =>
  ({ cycleKey: 'k', contractKey: 'c', competencia: '2026-12', status, eventos, input: { valorAtesto: 100 }, alerts: [], ...over }) as unknown as PaymentFollowUpCycle;

const recebido = ev('e1', 'RECEBIDO', '2026-12-01T10:00:00Z');
const conferido = ev('e2', 'CONFERIDO', '2026-12-02T10:00:00Z');
const enviado = ev('e3', 'ENVIADO_CGOFI', '2026-12-03T10:00:00Z', { sei: '1234567' });

describe('voltaDoCiclo', () => {
  it('no Recebido o botão aparece e explica que não há etapa antes', () => {
    const v = voltaDoCiclo(ciclo('RECEBIDO', [recebido]));
    expect(v.mostrar).toBe(true);
    expect(v.para).toBeNull();
    expect(v.impede).toContain('Corrigir dados do recebimento');
  });

  it('depois de voltar até o Recebido, o botão continua com a explicação', () => {
    const v = voltaDoCiclo(ciclo('RECEBIDO', [recebido, { ...conferido, desfeito: true }, ev('e5', 'VOLTA', '2026-12-04T10:00:00Z')]));
    expect(v.mostrar).toBe(true);
    expect(v.para).toBeNull();
  });

  it('conferido volta para a conferência', () => {
    const v = voltaDoCiclo(ciclo('CONFERIDO', [recebido, conferido]));
    expect(v.para).toBe('Em conferência');
    expect(v.apaga).toContain('conclusão da conferência de 02/12/2026');
  });

  it('enviado volta para Conferido e diz que sai o SEI, a fatura e a COLOG feita junto', () => {
    const colog = ev('e4', 'ENVIADO_COLOG', enviado.criadoEm);
    const v = voltaDoCiclo(ciclo('ENVIADO_CGOFI', [recebido, conferido, enviado, colog], { faturas: [{ idFatura: 1, vinculadoPor: 'USUARIO' }] }));
    expect(v.para).toBe('Conferido');
    expect(v.apaga).toContain('SEI 1234567');
    expect(v.apaga).toContain('a fatura ligada ao ciclo');
    expect(v.apaga).toContain('COLOG');
  });

  it('passo desfeito não conta: depois de voltar, o anterior é o último', () => {
    const v = voltaDoCiclo(ciclo('CONFERIDO', [recebido, conferido, { ...enviado, desfeito: true }, ev('e5', 'VOLTA', '2026-12-04T10:00:00Z')]));
    expect(v.para).toBe('Em conferência');
  });

  it('conferido depois da devolução da CGOFI volta para Devolvido pela CGOFI', () => {
    const devolvido = ev('e6', 'DEVOLVIDO', '2026-12-05T10:00:00Z');
    const reconf = ev('e7', 'CONFERIDO', '2026-12-06T10:00:00Z');
    expect(voltaDoCiclo(ciclo('CONFERIDO', [recebido, conferido, enviado, devolvido, reconf])).para).toBe('Devolvido pela CGOFI');
  });

  it('pago à mão volta; liquidado ou pago pelo sistema não', () => {
    const pago = ev('e8', 'PAGO', '2026-12-08T10:00:00Z', { numeroOb: '2026OB000001' });
    expect(voltaDoCiclo(ciclo('PAGO', [recebido, conferido, enviado, pago])).para).toBe('Na CGOFI');

    const liquidado = ev('e9', 'LIQUIDADO', '2026-12-07T10:00:00Z', { automatico: true });
    const v = voltaDoCiclo(ciclo('LIQUIDADO', [recebido, conferido, enviado, liquidado]));
    expect(v.para).toBeNull();
    expect(v.mostrar).toBe(true);
    expect(v.impede).toContain('sistema');
  });

  it('histórico que não bate com a situação não volta', () => {
    const v = voltaDoCiclo(ciclo('ENVIADO_CGOFI', [recebido, conferido]));
    expect(v.para).toBeNull();
    expect(v.impede).toContain('não bate');
  });
});
