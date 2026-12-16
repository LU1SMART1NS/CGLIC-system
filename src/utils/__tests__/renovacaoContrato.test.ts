import { describe, it, expect } from 'vitest';
import { dataBr, nomeDoTermo, proximoTermo, renovadoPorUnidade } from '../renovacaoContrato';
import { summarizeContractExecution, summarizeItemExecution } from '../itemExecutionSummary';

describe('renovação na prorrogação do contrato', () => {
  it('nomeia o termo e sugere o próximo número', () => {
    expect(nomeDoTermo(1)).toBe('1º termo aditivo');
    expect(proximoTermo([])).toBe(1);
    expect(proximoTermo([1, 3])).toBe(4);
    expect(dataBr('2025-12-31')).toBe('31/12/2025');
  });

  it('uma unidade fica com todo o renovado', () => {
    const m = renovadoPorUnidade([{ renovado: 98, quantidadeUsada: 98, unidades: [{ unidade: 'DGFNSP', quantidade: 98 }] }]);
    expect(m.get('dgfnsp')).toBe(98);
  });

  it('várias unidades: na proporção da divisão, fechando o inteiro pelo maior resto', () => {
    const m = renovadoPorUnidade([
      { renovado: 10, quantidadeUsada: 3, unidades: [{ unidade: 'A', quantidade: 1 }, { unidade: 'B', quantidade: 1 }, { unidade: 'C', quantidade: 1 }] }
    ]);
    const soma = [...m.values()].reduce((s, v) => s + v, 0);
    expect(soma).toBe(10);
    expect([...m.values()].every((v) => Number.isInteger(v))).toBe(true);
  });

  it('a parte do contrato sem unidade não vai a nenhuma unidade', () => {
    const m = renovadoPorUnidade([{ renovado: 100, quantidadeUsada: 100, unidades: [{ unidade: 'A', quantidade: 40 }] }]);
    expect(m.get('a')).toBe(40);
  });

  it('sem renovação ou sem divisão, nada', () => {
    expect(renovadoPorUnidade([{ renovado: 0, quantidadeUsada: 5, unidades: [{ unidade: 'A', quantidade: 5 }] }]).size).toBe(0);
    expect(renovadoPorUnidade([{ renovado: 5, quantidadeUsada: 5, unidades: [] }]).size).toBe(0);
  });

  it('o renovado soma no a empenhar do item, não no contratado (consumo da ata)', () => {
    const empenho = { porContrato: new Map(), empenhado: 822, aVincular: [], contratosSemItens: 0 } as any;
    empenho.porContrato.set('c1', { contractKey: 'c1', empenhado: 822, aVincular: [], deOutroItem: [], semItens: false, valorSemDivisao: 0 });
    const s = summarizeItemExecution({ homologado: 411, contratados: [411], empenho, renovado: 411 });
    expect(s.contratado).toBe(411);
    expect(s.saldoAta).toBe(0);
    expect(s.renovado).toBe(411);
    expect(s.aEmpenhar).toBe(0);
    expect(summarizeContractExecution(411 + 411, empenho.porContrato.get('c1')).aEmpenhar).toBe(0);
  });
});
