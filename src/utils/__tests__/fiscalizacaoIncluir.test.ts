import { describe, expect, it } from 'vitest';
import { faltamNoContrato, resumoDaInclusao, totalQueFalta } from '../fiscalizacaoIncluir';
import type { ItemDaAtaDoContrato } from '../../services/fiscalizacaoService';

const item = (numero: string, contratado: number | null, nome: string | null = null): ItemDaAtaDoContrato => ({
  itemKey: `00044/2024-200331-${numero}`, ata: '00044/2024', numero, nome, descricao: null, contratado
});

describe('faltamNoContrato', () => {
  it('desconta o que a Fiscalização já acompanha (ex.: 11 drones, 4 de emenda)', () => {
    const es = [1, 2, 3, 4].map(() => ({ itemKey: '00044/2024-200331-00003', quantidade: 1 }));
    const [f] = faltamNoContrato([item('00003', 11, 'Drone')], es);
    expect(f).toMatchObject({ nome: 'Drone', contratado: 11, acompanhados: 4, faltam: 7 });
  });

  it('ignora item sem quantidade e não deixa negativo', () => {
    const fs = faltamNoContrato([item('00001', null), item('00002', 2)], [{ itemKey: '00044/2024-200331-00002', quantidade: 3 }]);
    expect(fs).toHaveLength(1);
    expect(fs[0]).toMatchObject({ nome: 'item 00002 da Ata 00044/2024', faltam: 0 });
    expect(totalQueFalta(fs)).toBe(0);
  });
});

describe('resumoDaInclusao', () => {
  it('soma só as partes com quantidade e avisa o que fica sem beneficiário', () => {
    const r = resumoDaInclusao([{ beneficiarioId: 'a', qtd: '4' }, { beneficiarioId: 'b', qtd: '' }], 7);
    expect(r).toMatchObject({ soma: 4, passa: false, comQtd: 1 });
    expect(r.texto).toBe('4 de 7 un que faltam · ficam 3 sem beneficiário');
    expect(r.paraGravar).toEqual([{ beneficiarioId: 'a', quantidade: 4 }]);
  });

  it('trava quando passa do que falta', () => {
    const r = resumoDaInclusao([{ beneficiarioId: 'a', qtd: '6' }, { beneficiarioId: 'b', qtd: '2' }], 7);
    expect(r.passa).toBe(true);
    expect(r.texto).toBe('8 un · passa 1 do que falta (7)');
  });
});
