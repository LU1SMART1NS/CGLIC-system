import { describe, expect, it } from 'vitest';
import type { ItemDoDfd } from '../../services/pcaService';
import { dfdDaChaveAceita, qualidadePorArea } from '../pcaQualidadeAreas';

const item = (area: string, sigla: string | null, ano: number, dfd: string, nivel: ItemDoDfd['nivel'], valorTotal = 100): ItemDoDfd => ({
  uasg: '200331', numeroDfd: dfd, classificacao: 'MATERIAL', numeroItem: 1, anoPca: ano, area, siglaArea: sigla,
  prioridade: 'Alto', dataConclusaoDfd: null, numeroContratacao: '1/2027', tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: null, codigoPdm: null, nomePdm: null, codigoItem: nivel === 'ITEM' ? '1' : null,
  descricao: null, unidade: null, valorUnitario: null, quantidade: null, valorTotal, nivel, carregadoEm: ''
});

describe('qualidade por área', () => {
  const itens = [
    item('DIRETORIA A', 'DA', 2026, '1/2026', 'PDM'),
    item('DIRETORIA A', 'DA', 2026, '1/2026', 'CLASSE'),
    item('DIRETORIA A', 'DA', 2026, '2/2026', 'ITEM'),
    item('DIRETORIA A', 'DA', 2026, '2/2026', 'ITEM'),
    item('DIRETORIA A', 'DA', 2027, '5/2027', 'ITEM', 300),
    item('DIRETORIA A', 'DA', 2027, '5/2027', 'PDM', 200),
    item('DIRETORIA B', null, 2027, '6/2027', 'CLASSE')
  ];

  it('conta DFDs, itens, genéricos e valor por área e PCA, e a variação do penúltimo para o último', () => {
    const { areas, anos } = qualidadePorArea(itens, [], []);
    expect(anos).toEqual([2026, 2027]);
    const a = areas.find((x) => x.area === 'DA')!;
    expect(a.porAno.get(2026)).toMatchObject({ dfds: 2, itens: 4, genericos: 2, percentualGenericos: 50, valor: 400 });
    expect(a.porAno.get(2027)).toMatchObject({ dfds: 1, itens: 2, genericos: 1, percentualGenericos: 50, valor: 500 });
    expect(a.variacao).toBe(0);
    const b = areas.find((x) => x.areaPgc === 'DIRETORIA B')!;
    expect(b.area).toBe('DIRETORIA B');
    expect(b.variacao).toBeNull();
    // Ordem: maior percentual de genéricos no último PCA primeiro.
    expect(areas.map((x) => x.area)).toEqual(['DIRETORIA B', 'DA']);
  });

  it('soma devoluções e achados aceitos ao DFD da área e do PCA certos', () => {
    const { areas } = qualidadePorArea(itens,
      [{ uasg: '200331', numeroDfd: '1/2026' }, { uasg: '200331', numeroDfd: '1/2026' }, { uasg: '200331', numeroDfd: '9/2026' }],
      ['PCA::200331::5/2027::Q1::MATERIAL-1::abc', 'PCA::200331::6/2027::Q2::x', 'EMPENHO::1::2', 'PCA::200330::5/2027::Q1::x']);
    const a = areas.find((x) => x.area === 'DA')!;
    expect(a.porAno.get(2026)?.devolucoes).toBe(2);
    expect(a.porAno.get(2027)?.aceitos).toBe(1);
    expect(areas.find((x) => x.areaPgc === 'DIRETORIA B')!.porAno.get(2027)?.aceitos).toBe(1);
  });

  it('lê o DFD da chave do achado aceito', () => {
    expect(dfdDaChaveAceita('PCA::200331::12/2026::Q1::MATERIAL-3::x')).toEqual({ uasg: '200331', numeroDfd: '12/2026' });
    expect(dfdDaChaveAceita('PCA::200331::abc::Q1')).toBeNull();
    expect(dfdDaChaveAceita('ATA::1::2::3')).toBeNull();
  });
});
