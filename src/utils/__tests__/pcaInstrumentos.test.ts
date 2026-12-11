import { describe, it, expect } from 'vitest';
import type { AtaDoItemPca } from '../pcaDetector';
import { chaveDoItemPca, instrumentosPorDfd, instrumentosPorItem, type ContratoDoItemPca } from '../pcaInstrumentos';

const ata = (p: Partial<AtaDoItemPca>): AtaDoItemPca => ({
  uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL', numeroItem: 1, comparadoPor: 'CODIGO',
  numeroAta: '00042/2026', uasgAta: '200330', numeroItemAta: '00003', saldoDisponivel: 10, vigenciaFim: '2027-08-31', ...p
});
const contrato = (p: Partial<ContratoDoItemPca>): ContratoDoItemPca => ({
  uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL', numeroItem: 1, contractKey: '200331-00051-2021',
  uasgContrato: '200331', numeroContrato: '00051/2021', fornecedor: null, numeroItemContrato: 1, vigenciaFim: '2027-07-26', ...p
});

describe('atas e contratos dos itens do PCA', () => {
  it('por DFD: um instrumento por linha; ata, contrato e item parecido, nessa ordem; links certos', () => {
    const m = instrumentosPorDfd(
      [
        ata({ numeroItem: 1 }),
        ata({ numeroItem: 2 }), // mesma ata e mesmo item da ata em outro item do DFD: uma linha, abre no item
        ata({ numeroAta: '00007/2025', uasgAta: '200331', comparadoPor: 'PDM', numeroItemAta: '00001' })
      ],
      [contrato({})]
    );
    const l = m.get('1/2026')!;
    expect(l.map((i) => [i.rotulo, i.parecido])).toEqual([['Ata 00042/2026', false], ['Contrato 00051/2021', false], ['Ata 00007/2025', true]]);
    expect(l[0].rota).toBe('/atas/detalhe/00042%2F2026-200330/itens/00003');
    expect(l[0].itens).toEqual(['material 1', 'material 2']);
    expect(l[1].rota).toBe('/contratos/200331-00051-2021');
  });

  it('por DFD: a ata ligada a itens diferentes dela abre a Ata 360', () => {
    const m = instrumentosPorDfd([ata({ numeroItem: 1, numeroItemAta: '00003' }), ata({ numeroItem: 2, numeroItemAta: '00004' })], []);
    expect(m.get('1/2026')![0].rota).toBe('/atas/detalhe/00042%2F2026-200330');
  });

  it('a mesma ata pelo código e pelo PDM: vale o código (não é só parecido)', () => {
    const m = instrumentosPorDfd([ata({ comparadoPor: 'PDM' }), ata({ numeroItem: 2 })], []);
    expect(m.get('1/2026')![0].parecido).toBe(false);
  });

  it('por item: cada item com os seus, e a ata abre no item dela', () => {
    const m = instrumentosPorItem([ata({ numeroItem: 1 }), ata({ numeroItem: 2, numeroItemAta: '00009' })], [contrato({ numeroItem: 2, classificacao: 'MATERIAL' })]);
    expect(m.get(chaveDoItemPca('1/2026', 'MATERIAL', 1))!.map((i) => i.rotulo)).toEqual(['Ata 00042/2026']);
    const dois = m.get(chaveDoItemPca('1/2026', 'MATERIAL', 2))!;
    expect(dois.map((i) => i.rota)).toEqual(['/atas/detalhe/00042%2F2026-200330/itens/00009', '/contratos/200331-00051-2021']);
    expect(m.get(chaveDoItemPca('1/2026', 'SERVICO', 1))).toBeUndefined();
  });
});
