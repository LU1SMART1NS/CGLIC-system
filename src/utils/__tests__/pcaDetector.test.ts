import { describe, it, expect } from 'vitest';
import type { ItemDoDfd } from '../../services/pcaService';
import { detectarAchadosPca, situacaoDoDfd, textoDoDespacho, type AchadoPca, type DevolucaoPca } from '../pcaDetector';

const base: ItemDoDfd = {
  uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL', numeroItem: 1, anoPca: 2027,
  area: 'DIRETORIA A', siglaArea: 'DA', prioridade: 'Média', dataConclusaoDfd: '2027-06-15',
  numeroContratacao: '1/2027', tituloContratacao: 'X', statusContratacao: null, situacaoExecucao: null,
  codigoClasse: '7110', nomeClasse: 'MOBILIÁRIO', codigoPdm: '313', nomePdm: 'CADEIRA', codigoItem: '150913',
  descricao: 'Cadeira', unidade: 'UN', valorUnitario: 10, quantidade: 1, valorTotal: 10, nivel: 'ITEM', carregadoEm: ''
};
const it_ = (p: Partial<ItemDoDfd>): ItemDoDfd => ({ ...base, ...p });

describe('detector do PCA', () => {
  it('Q1 e Q2 por item genérico; Q3 quando o DFD só tem genéricos', () => {
    const itens = [
      it_({ numeroDfd: '1/2026', numeroItem: 1, nivel: 'CLASSE', codigoPdm: null, codigoItem: null }),
      it_({ numeroDfd: '1/2026', numeroItem: 2, nivel: 'PDM', codigoItem: null }),
      it_({ numeroDfd: '2/2026', numeroItem: 1, nivel: 'PDM', codigoItem: null }),
      it_({ numeroDfd: '2/2026', numeroItem: 2 })
    ];
    const a = detectarAchadosPca(itens);
    const regras = (dfd: string) => a.filter((x) => x.numeroDfd === dfd).map((x) => x.regra);
    expect(regras('1/2026')).toEqual(expect.arrayContaining(['Q3', 'Q1', 'Q2']));
    expect(regras('2/2026')).toContain('Q2');
    expect(regras('2/2026')).not.toContain('Q3');
    expect(a.find((x) => x.regra === 'Q1')?.chave).toBe('PCA::200331::1/2026::Q1::MATERIAL-1::CLASSE-7110');
    expect(a.every((x) => x.chave.length <= 300)).toBe(true);
  });

  it('Q7: virada do ano e 5 DFDs da mesma área na mesma data (4 não bastam)', () => {
    const virada = detectarAchadosPca([it_({ dataConclusaoDfd: '2027-12-31' })]);
    expect(virada.find((x) => x.regra === 'Q7')?.detalhe).toContain('31/12/2027');

    const quatro = Array.from({ length: 4 }, (_, k) => it_({ numeroDfd: `${k + 1}/2026` }));
    expect(detectarAchadosPca(quatro).some((x) => x.regra === 'Q7')).toBe(false);
    const cinco = Array.from({ length: 5 }, (_, k) => it_({ numeroDfd: `${k + 1}/2026` }));
    const q7 = detectarAchadosPca(cinco).filter((x) => x.regra === 'Q7');
    expect(q7).toHaveLength(5);
    expect(q7[0].detalhe).toContain('5 DFDs da mesma área');
    // Outra área na mesma data não conta.
    const misturado = [...quatro, it_({ numeroDfd: '9/2026', area: 'OUTRA', siglaArea: 'OU' })];
    expect(detectarAchadosPca(misturado).some((x) => x.regra === 'Q7')).toBe(false);
  });

  it('Q8: item com ata vigente; a chave muda se mudar a ata', () => {
    const atas = [
      { uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL' as const, numeroItem: 1, comparadoPor: 'CODIGO' as const, numeroAta: '00042/2026', uasgAta: '200331', numeroItemAta: '00002', saldoDisponivel: 50 },
      { uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL' as const, numeroItem: 1, comparadoPor: 'CODIGO' as const, numeroAta: '00010/2026', uasgAta: '200331', numeroItemAta: '00001', saldoDisponivel: 5 }
    ];
    const q8 = detectarAchadosPca([it_({})], atas).find((x) => x.regra === 'Q8')!;
    expect(q8.detalhe).toBe('tem item 2 da ata 00042/2026, vigente e com saldo (e mais 1 ata)');
    expect(q8.chave).toBe('PCA::200331::1/2026::Q8::MATERIAL-1::00042/2026-200331-00002');
  });

  it('Q9: mesmo código ou mesmo PDM em áreas diferentes; na mesma área, não', () => {
    const itens = [
      it_({ numeroDfd: '1/2026' }),
      it_({ numeroDfd: '2/2026', area: 'DIRETORIA B', siglaArea: 'DB' }),
      it_({ numeroDfd: '3/2026', area: 'DIRETORIA A', codigoItem: '999', codigoPdm: '500' }),
      it_({ numeroDfd: '4/2026', area: 'DIRETORIA C', siglaArea: 'DC', nivel: 'PDM', codigoItem: null, codigoPdm: '500' })
    ];
    const q9 = detectarAchadosPca(itens).filter((x) => x.regra === 'Q9');
    expect(q9.find((x) => x.numeroDfd === '1/2026')?.detalhe).toBe('mesmo código pedido também por DB');
    expect(q9.find((x) => x.numeroDfd === '2/2026')?.detalhe).toBe('mesmo código pedido também por DA');
    // O item 3 tem código próprio (999): compara pelo código, não pelo PDM.
    expect(q9.find((x) => x.numeroDfd === '3/2026')).toBeUndefined();
    expect(q9.find((x) => x.numeroDfd === '4/2026')).toBeUndefined();
    expect(q9.every((x) => x.gravidade === 'SUGESTAO')).toBe(true);
  });
});

describe('situação do DFD', () => {
  const achado = (p: Partial<AchadoPca>): AchadoPca => ({ chave: 'k', regra: 'Q2', gravidade: 'DEVOLVER', uasg: '200331', numeroDfd: '1/2026', item: null, detalhe: '', ...p });
  const dev = (p: Partial<DevolucaoPca>): DevolucaoPca => ({
    id: 'd', uasg: '200331', numeroDfd: '1/2026', devolvidoEm: '2027-03-02', prazoReenvio: '2027-03-20', despacho: 'x',
    achados: [], registradoPorNome: null, registradoEm: '2027-03-02T12:00:00Z', reenviadoEm: null, ...p
  });

  it('devolver, atenção e apto pelos achados abertos; aceito com motivo não conta', () => {
    expect(situacaoDoDfd([achado({})], [], new Set(), '2027-03-01').situacao).toBe('DEVOLVER');
    expect(situacaoDoDfd([achado({ gravidade: 'ALERTA' })], [], new Set(), '2027-03-01').situacao).toBe('ATENCAO');
    expect(situacaoDoDfd([achado({})], [], new Set(['k']), '2027-03-01').situacao).toBe('APTO');
  });

  it('devolvido até o reenvio; prazo vencido; reenviado volta a ser avaliado', () => {
    const aguardando = situacaoDoDfd([achado({})], [dev({})], new Set(), '2027-03-21');
    expect(aguardando.situacao).toBe('DEVOLVIDO');
    expect(aguardando.prazoVencido).toBe(true);
    const reenviado = situacaoDoDfd([], [dev({ reenviadoEm: '2027-03-10T10:00:00Z' })], new Set(), '2027-03-21');
    expect(reenviado.situacao).toBe('APTO');
    expect(reenviado.reenviado).toBe(true);
    expect(reenviado.prazoVencido).toBe(false);
  });
});

describe('texto do despacho', () => {
  it('segue o modelo do manual: critério, o que corrigir e prazo; sugestões não entram', () => {
    const d = { dataConclusaoDfd: '2027-12-31' };
    const itens = [
      it_({ ...d, numeroItem: 1, nivel: 'CLASSE', codigoPdm: null, codigoItem: null }),
      it_({ ...d, numeroItem: 2, nivel: 'CLASSE', codigoPdm: null, codigoItem: null }),
      it_({ ...d, numeroItem: 3, nivel: 'PDM', codigoItem: null }),
      it_({ ...d, numeroItem: 1, classificacao: 'SERVICO', nivel: 'PDM', codigoItem: null }),
      it_({ numeroDfd: '7/2026', area: 'OUTRA', siglaArea: 'OU', nivel: 'PDM', codigoItem: null })
    ];
    const achados = detectarAchadosPca(itens).filter((a) => a.numeroDfd === '1/2026');
    expect(achados.some((a) => a.regra === 'Q9')).toBe(true);
    expect(textoDoDespacho({ numeroDfd: '1/2026', achados, prazoReenvio: '2027-04-01' })).toBe(
      'DFD 1/2026 devolvido para ajuste.\n\n' +
        'Todos os 4 itens estão em nível genérico. Os itens 1 e 2 (material) estão registrados apenas no nível da classe ou do grupo; ' +
        'o item 3 (material) e o item 1 (serviço) estão registrados apenas no nível do PDM. Inclua cada item no nível do item CATMAT/CATSER, ' +
        'com unidade, quantidade e valor unitário, ou registre no acompanhamento o motivo de manter o nível genérico (Portaria MJSP nº 405/2020, art. 14).\n\n' +
        'A data pretendida para a conclusão parece concentrada (data pretendida em 31/12/2027, na virada do ano). ' +
        'Informe a data em que a contratação é de fato necessária ou registre o fundamento (Decreto nº 10.947/2022, art. 8º, V).\n\n' +
        'Reenvie até 01/04/2027.'
    );
  });

  it('sem prazo, pede o reenvio após os ajustes', () => {
    expect(textoDoDespacho({ numeroDfd: '5/2026', achados: [], prazoReenvio: null })).toBe('DFD 5/2026 devolvido para ajuste.\n\nReenvie após os ajustes.');
  });
});
