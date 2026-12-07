import { describe, expect, it } from 'vitest';
import { aplicarAusencias, diasDesde, type AusenciaDoOrgao } from '../ausenciasOrgaosService';
import { aplicarRelatorio } from '../relatorioAtaContratosService';
import type { UnidadeItemRecord } from '../../types';

const orgao = (codigoUnidade: string, quantidadeRegistrada: number, extra: Partial<UnidadeItemRecord> = {}): UnidadeItemRecord => ({
  numeroAta: '00052/2024', unidadeGerenciadora: '200331', numeroItem: '00001', codigoPdm: '1', descricaoItem: 'ESPARGIDOR',
  fornecedor: 'CONDOR', quantidadeRegistrada, saldoAdesoes: 0, saldoRemanejamentoEmpenho: quantidadeRegistrada, qtdLimiteAdesao: 0,
  qtdLimiteInformadoCompra: 0, aceitaAdesao: true, dataHoraInclusao: '2024-12-12T10:00:00', dataHoraAtualizacao: '2026-08-21T10:00:00',
  dataHoraExclusao: null, codigoUnidade, nomeUnidade: `UASG ${codigoUnidade}`, tipoUnidade: 'PARTICIPANTE', ...extra
});

const ausencia = (uasg: string, quantidade: number, extra: Partial<AusenciaDoOrgao> = {}): AusenciaDoOrgao => ({
  uasg, nomeOrgao: 'SSP PIAUI', tipoUnidade: 'PARTICIPANTE', quantidade, atualizadoEm: '2025-01-10T09:00:00',
  ausenteDesde: '2026-12-04T07:43:00Z', ultimaLeituraSem: '2026-12-07T07:43:00Z', leiturasSem: 4, ...extra
});

describe('aplicarAusencias', () => {
  it('põe de volta o órgão que sumiu da fonte com o último número e a data da ausência', () => {
    const lista = [orgao('200331', 995, { tipoUnidade: 'GERENCIADORA' }), orgao('931465', 3000)];
    const r = aplicarAusencias(lista, [ausencia('927119', 3000)]);
    expect(r).toHaveLength(3);
    expect(r[2]).toMatchObject({ codigoUnidade: '927119', quantidadeRegistrada: 3000, nomeUnidade: 'SSP PIAUI', tipoUnidade: 'PARTICIPANTE', ausenteDesde: '2026-12-04T07:43:00Z', dataHoraExclusao: null });
  });

  it('vale a lista quando a fonte voltou a trazer o órgão', () => {
    const lista = [orgao('927119', 2500)];
    expect(aplicarAusencias(lista, [ausencia('927119', 3000)])).toBe(lista);
  });

  it('sem ausências devolve a mesma lista', () => {
    const lista = [orgao('200331', 1)];
    expect(aplicarAusencias(lista, [])).toBe(lista);
  });

  it('o relatório mais novo vence o último número e tira a marca de ausente', () => {
    const lista = aplicarAusencias([orgao('200331', 995)], [ausencia('927119', 3000)]);
    const r = aplicarRelatorio(lista, [{ uasg: '927119', nomeOrgao: 'SSP PIAUI', tipoUnidade: 'Participante', quantidade: 2800, saldo: 2800, geradoEm: '2026-12-07T10:16:51', importadoEm: '2026-12-07T13:00:00Z', importadoPorNome: null }]);
    const pi = r.unidades.find((u) => u.codigoUnidade === '927119');
    expect(pi).toMatchObject({ quantidadeRegistrada: 2800, ausenteDesde: null, doRelatorio: true });
  });
});

describe('diasDesde', () => {
  it('conta dias inteiros', () => {
    expect(diasDesde('2026-11-01T00:00:00Z', new Date('2026-12-07T12:00:00Z'))).toBe(36);
    expect(diasDesde('data ruim')).toBe(0);
  });
});
