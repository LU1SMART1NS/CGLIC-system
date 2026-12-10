import { describe, expect, it } from 'vitest';
import { etapaDoCiclo } from '../pcaCiclo';

describe('etapaDoCiclo (manual de PCA, seção 5)', () => {
  it('janeiro e fevereiro: elaboração do PCA do ano seguinte, até o fim de fevereiro (bissexto também)', () => {
    const e = etapaDoCiclo('2027-01-10');
    expect(e.id).toBe('ELABORACAO');
    expect(e.pcaEmElaboracao).toBe(2028);
    expect(e.proximoMarco.data).toBe('2027-02-28');
    expect(etapaDoCiclo('2028-02-29').proximoMarco.data).toBe('2028-02-29');
  });

  it('março a maio: devolução, reenvio, consolidação e aprovação, com os prazos do Decreto', () => {
    expect(etapaDoCiclo('2027-03-01')).toMatchObject({ id: 'DEVOLUCAO', diasAteOMarco: 19 });
    expect(etapaDoCiclo('2027-03-25').proximoMarco.data).toBe('2027-04-01');
    expect(etapaDoCiclo('2027-04-02').id).toBe('CONSOLIDACAO');
    expect(etapaDoCiclo('2027-05-15')).toMatchObject({ id: 'APROVACAO', diasAteOMarco: 0 });
  });

  it('depois da aprovação: execução do PCA do ano, com o relatório de riscos de julho', () => {
    const e = etapaDoCiclo('2027-06-01');
    expect(e).toMatchObject({ id: 'EXECUCAO', pcaEmExecucao: 2027 });
    expect(e.proximoMarco.rotulo).toContain('julho');
  });

  it('15/9 a 15/11: 1ª revisão; depois, as não realizadas no fim do ano', () => {
    expect(etapaDoCiclo('2026-09-15').id).toBe('REVISAO');
    expect(etapaDoCiclo('2026-11-10').proximoMarco.data).toBe('2026-11-15');
    const dez = etapaDoCiclo('2026-12-10');
    expect(dez.id).toBe('EXECUCAO');
    expect(dez.proximoMarco).toMatchObject({ data: '2026-12-31' });
    expect(dez.diasAteOMarco).toBe(21);
  });
});
