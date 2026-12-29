import { describe, expect, it } from 'vitest';
import { mapearCodigos, type ItemBruto } from '../../../../services/catalogoComprasService';
import { aplicarMudanca, buscarOrientados, codigosParaEscolher, erroDoNome, itensOrientados, type ItemDaTabela, type TabelaDeFinalidades } from '../finalidades';

const item = (id: string, codigo: string, extra: Partial<ItemDaTabela> = {}): ItemDaTabela => ({ id, tipo: 'Material', codigo, codigoPdm: 14419, pdm: 'Veículo Pick-up', descricao: `Pick-up ${codigo}`, observacao: '', palavras: 'caminhonete, picape', ...extra });
const T: TabelaDeFinalidades = {
  instituicoes: [{ id: 'pm', nome: 'Polícias Militares', sigla: 'PM' }, { id: 'cbm', nome: 'Bombeiros', sigla: 'CBM' }],
  itens: [item('a', '100001'), item('b', '100002'), item('c', '', { pdm: 'Sem código', codigoPdm: null, palavras: '' }), item('s', '3565', { tipo: 'Serviço', pdm: 'Manutenção de veículos', codigoPdm: null, palavras: '' })],
  finalidades: [
    { id: 'f1', nome: 'Patrulhamento', uso: '', ok: true, itens: [
      { id: 'a', inst: ['pm'], papel: 'Indicado', adaptacoes: [] }, { id: 'b', inst: ['cbm'], papel: 'Alternativa', adaptacoes: [] },
      { id: 'c', inst: ['pm'], papel: 'Código em avaliação', adaptacoes: [] }, { id: 's', inst: [], papel: 'Indicado', adaptacoes: [] }] },
    { id: 'f2', nome: 'Rural', uso: '', ok: false, itens: [{ id: 'b', inst: ['pm'], papel: 'Indicado', adaptacoes: [] }] }
  ]
};

describe('tabela de finalidades', () => {
  it('só orienta com finalidade confirmada, código e instituição', () => {
    const [pick, ...resto] = itensOrientados(T);
    expect(resto).toEqual([]);
    expect(pick.orientacoes.map((o) => `${o.finalidade.id}|${o.item.id}`)).toEqual(['f1|a', 'f1|b']);
    expect(itensOrientados(T, false)[0].orientacoes).toHaveLength(3);
  });

  it('entende a palavra comum, o código e a finalidade', () => {
    const lista = itensOrientados(T);
    for (const q of ['Caminhonete', '100002', 'patrulha']) expect(buscarOrientados(lista, q)).toHaveLength(1);
    expect(buscarOrientados(lista, 'zzz')).toEqual([]);
  });

  it('a sugestão vale para a finalidade e a instituição escolhidas; o que o catálogo suspendeu some', () => {
    const os = itensOrientados(T)[0].orientacoes;
    const catalogo = { nome: 'Veículo Pick-up', suspensos: 1, codigos: [{ codigo: '100003', caracteristicas: 'Cor: Branca' }, { codigo: '100001', caracteristicas: '' }] };
    expect(codigosParaEscolher('Veículo Pick-up', os, 'f1', 'pm', catalogo).map((c) => [c.codigo, c.classe, c.descricao])).toEqual([
      ['100001', 'Indicado', 'Pick-up 100001'], ['100003', 'Sem avaliação', 'Veículo Pick-up, Cor: Branca']]);
    // Sem resposta do catálogo, ficam os da tabela
    expect(codigosParaEscolher('x', os, 'f1', 'pm', undefined).map((c) => c.classe)).toEqual(['Indicado', 'Outra finalidade']);
  });

  it('mudar o item volta a finalidade para a revisar, sem mexer nas outras', () => {
    const n = aplicarMudanca(T, { finalidade: 'f1', itens: ['a', 'b'], instituicao: 'cbm', marcar: true });
    expect([n.finalidades[0].ok, n.finalidades[0].itens[0].inst, n.finalidades[0].itens[1].inst]).toEqual([false, ['pm', 'cbm'], ['cbm']]);
    expect(n.finalidades[1]).toBe(T.finalidades[1]);
    expect(erroDoNome(T.finalidades, ' RURAL ')).toContain('Já existe');
    expect(erroDoNome(T.finalidades, 'Rural', 'f2')).toBe('');
  });

  it('do catálogo, só os códigos em uso, com as características na ordem', () => {
    const b = (codigoItem: number, itemSuspenso: boolean, statusItem = true): ItemBruto => ({ codigoItem, nomePdm: 'Item', itemSuspenso, statusItem, buscaItemCaracteristica: [
      { nomeCaracteristica: 'Potência', nomeValorCaracteristica: '180', siglaUnidadeMedida: 'CV', numeroCaracteristica: 2 }, { nomeCaracteristica: 'Cor', nomeValorCaracteristica: 'Branca', siglaUnidadeMedida: null, numeroCaracteristica: 1 }] });
    expect(mapearCodigos([b(2, false), b(3, true), b(4, false, false)])).toEqual({ nome: 'Item', suspensos: 2, codigos: [{ codigo: '2', caracteristicas: 'Cor: Branca, Potência: 180 CV' }] });
  });
});
