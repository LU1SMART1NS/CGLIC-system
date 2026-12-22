import { describe, expect, it } from 'vitest';
import { ajustesFeitos, linhaSemEmpenho, linhasParaSalvar, precoUnitarioEmpenhado, travaDoBeneficiario, trocouBeneficiario } from '../emendasConferenciaOficio';

const linha = (id: string, extra: Record<string, unknown> = {}) => ({ id, tipo: 'ITEM' as const, itemKey: '00031/2025-200331-00002', kitComposicao: null, ...extra });

describe('preço do que já foi empenhado (migration 336)', () => {
  it('a nota da linha vem primeiro, mesmo com a minuta guardada', () => {
    const r = precoUnitarioEmpenhado(linha('l1'), { minutaPrecos: { '00031/2025-200331-00002': 5319.07 } }, { notaDaLinha: new Map([['l1', { nota: '2026NE000063', unitario: 5057.48 }]]) });
    expect(r).toEqual({ unitario: 5057.48, fonte: 'NOTA', detalhe: '2026NE000063' });
  });

  it('sem nota lida, a minuta; sem minuta, o informado; sem nada, pede o preço (nunca o de hoje)', () => {
    expect(precoUnitarioEmpenhado(linha('l1'), { minutaPrecos: { '00031/2025-200331-00002': 5000 } }, {}).fonte).toBe('MINUTA');
    expect(precoUnitarioEmpenhado(linha('l1'), { minutaPrecos: null }, { informadoDaLinha: new Map([['l1', { unitario: 4999.9, sei: '41234567' }]]) })).toEqual({
      unitario: 4999.9,
      fonte: 'INFORMADO',
      detalhe: '41234567'
    });
    expect(precoUnitarioEmpenhado(linha('l1'), { minutaPrecos: null }, {})).toEqual({ unitario: null, fonte: 'INFORMAR', detalhe: null });
  });

  it('a nota é por linha: o mesmo item em duas linhas pode ter notas diferentes', () => {
    const pistas = { notaDaLinha: new Map([['l1', { nota: 'NE1', unitario: 10 }], ['l2', { nota: 'NE2', unitario: 12 }]]) };
    expect(precoUnitarioEmpenhado(linha('l1'), { minutaPrecos: null }, pistas).unitario).toBe(10);
    expect(precoUnitarioEmpenhado(linha('l2'), { minutaPrecos: null }, pistas).unitario).toBe(12);
  });

  it('kit: pela minuta dos itens (a nota não traz o preço do kit)', () => {
    const kit = { id: 'k', tipo: 'KIT' as const, itemKey: null, kitComposicao: [{ itemKey: 'a', quantidade: 2 }, { itemKey: 'b', quantidade: 1 }] };
    expect(precoUnitarioEmpenhado(kit, { minutaPrecos: { a: 10, b: 5 } }, {})).toEqual({ unitario: 25, fonte: 'MINUTA', detalhe: null });
    expect(precoUnitarioEmpenhado(kit, { minutaPrecos: { a: 10 } }, {}).fonte).toBe('INFORMAR');
  });
});

describe('linhaSemEmpenho (migration 356)', () => {
  const n = (nota: string | null, motivo: string | null) => ({ nota, empenhoId: nota ? 'e1' : null, motivo });
  it('fora da nota da ata ou complementar sem nota: sem empenho', () => {
    expect(linhaSemEmpenho({ complementar: false }, n(null, 'FORA_DA_NOTA'))).toBe(true);
    expect(linhaSemEmpenho({ complementar: true }, undefined)).toBe(true);
  });
  it('com nota, ou ata sem nota achada: continua empenhada', () => {
    expect(linhaSemEmpenho({ complementar: true }, n('2026NE000001', null))).toBe(false);
    expect(linhaSemEmpenho({ complementar: false }, n(null, 'SEM_CONTRATO'))).toBe(false);
    expect(linhaSemEmpenho({ complementar: false }, n(null, 'VARIAS'))).toBe(false);
    expect(linhaSemEmpenho({ complementar: false }, undefined)).toBe(false);
  });
});

describe('beneficiário no retificador (migration 358)', () => {
  const base = { chave: 'l1', id: 'l1', tipo: 'ITEM' as const, itemKey: 'k', kitId: null, kitNome: null, kitComposicao: null, quantidade: 2, original: 2, retirada: false, confere: true };
  it('troca e item informado contam como ajuste e vão nas linhas', () => {
    const trocado = { ...base, beneficiarioId: 'b2', beneficiarioOriginal: 'b1' };
    const informado = { ...base, chave: 'l2', id: 'l2', beneficiarioId: 'b3', beneficiarioOriginal: null };
    expect(trocouBeneficiario(trocado)).toBe(true);
    expect(trocouBeneficiario({ ...trocado, beneficiarioId: 'b1' })).toBe(false);
    const sigla = (id: string | null) => (id ? id.toUpperCase() : '?');
    expect(ajustesFeitos([trocado, informado], (l) => `Item ${l.chave} → x`, sigla)).toEqual(['Item l1: B1 → B2', 'Item l2: beneficiário informado → B3']);
    expect(linhasParaSalvar([trocado])?.[0].beneficiarioId).toBe('b2');
  });
  it('item entregue não troca; Ordem de Fornecimento enviada avisa', () => {
    expect(travaDoBeneficiario(undefined)).toEqual({ trava: null, ordemEnviada: false, temEntrega: false });
    expect(travaDoBeneficiario([{ etapa: 'ORDEM' }])).toEqual({ trava: null, ordemEnviada: true, temEntrega: true });
    expect(travaDoBeneficiario([{ etapa: 'TRD' }]).trava).toContain('recebimento definitivo');
  });
});
