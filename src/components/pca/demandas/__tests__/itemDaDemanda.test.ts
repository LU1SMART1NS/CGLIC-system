import { describe, expect, it } from 'vitest';
import type { ItemDemanda } from '../demandasEstado';
import { somaDosItens } from '../demandasEstado';
import type { CodigoParaEscolher, TabelaDeFinalidades } from '../finalidades';
import { AREA_ATUAL, avisoDeNenhum, codigosVisiveis, inicioDaEdicao, OUTRA, trocouOItem } from '../itemDaDemanda';

const T: TabelaDeFinalidades = {
  instituicoes: [{ id: 'pm', nome: 'Polícias Militares', sigla: 'PM' }, { id: 'cbm', nome: 'Bombeiros', sigla: 'CBM' }],
  itens: [{ id: 'a', tipo: 'Material', codigo: '100001', codigoPdm: 14419, pdm: 'Veículo Pick-up', descricao: 'Pick-up', observacao: '', palavras: '' }],
  finalidades: [{ id: 'f1', nome: 'Patrulhamento', uso: '', ok: true, itens: [{ id: 'a', inst: ['pm'], papel: 'Indicado', adaptacoes: [] }] }]
};
const item = (extra: Partial<ItemDemanda> = {}): ItemDemanda => ({
  id: 'i', tipo: 'Material', pdm: 'Veículo Pick-up', area: 'Polícias Militares', finalidade: 'Patrulhamento', codigo: '100001', descricao: 'Pick-up',
  quantidade: 2, valorUnitario: 100, mes: '2028-06', prioridade: 'Média', adaptacoes: [], ...extra
});

describe('abrir o item para editar', () => {
  it('orientado: acha o item, a área e a finalidade na tabela', () => {
    const x = inicioDaEdicao(item(), T);
    expect(x).toMatchObject({ area: 'pm', finalidade: 'f1', outra: '', codigo: '100001', nenhumServe: false });
    expect(x.escolha).toMatchObject({ codigoPdm: 14419 });
  });

  it('o que saiu da tabela fica como está gravado', () => {
    expect(inicioDaEdicao(item({ area: 'Bombeiros', finalidade: 'Outra: Resgate' }), T)).toMatchObject({ area: AREA_ATUAL, finalidade: OUTRA, outra: 'Resgate' });
    const semTabela = inicioDaEdicao(item(), undefined);
    expect(semTabela).toMatchObject({ area: AREA_ATUAL, finalidade: OUTRA, outra: 'Patrulhamento', codigo: '100001' });
    expect(semTabela.escolha).toMatchObject({ nome: 'Veículo Pick-up', codigoPdm: null });
  });

  it('sem orientação, o PDM vem do pedido; sem PDM nem código, é o item descrito', () => {
    expect(inicioDaEdicao(item({ pdm: 'Notebook', codigo: '444444', pedidoCatalogo: 'Material · PDM 862' }), T).escolha).toMatchObject({ codigoPdm: 862, orientacoes: [] });
    expect(inicioDaEdicao(item({ codigo: '', pedidoCatalogo: 'Não encontrado na tabela nem no catálogo' }), T).escolha).toBe('livre');
  });

  it('nenhum código servia: volta com a explicação', () => {
    const x = inicioDaEdicao(item({ codigo: '', pedidoCatalogo: 'Material · PDM 14419', aviso: avisoDeNenhum(' cabine dupla ') }), T);
    expect(x).toMatchObject({ nenhumServe: true, porque: 'cabine dupla', finalidade: 'f1' });
  });
});

it('só o que identifica o item conta como troca', () => {
  const a = item();
  expect(trocouOItem(a, { ...a, pdm: 'VEÍCULO PICK-UP' })).toBe(false);
  expect(trocouOItem(a, { ...a, codigo: '100002' })).toBe(true);
  expect(trocouOItem(a, { ...a, area: 'Bombeiros' })).toBe(true);
  expect(trocouOItem(item({ codigo: '' }), { ...a, codigo: '', pdm: 'Van' })).toBe(true);
});

it('com a finalidade orientada, só os indicados e as alternativas', () => {
  const cs = (['Indicado', 'Alternativa', 'Outra finalidade', 'Sem avaliação', 'Atenção'] as const).map((classe): CodigoParaEscolher => ({ codigo: classe, classe, descricao: '', observacao: '' }));
  expect(codigosVisiveis(cs, true).map((c) => c.codigo)).toEqual(['Indicado', 'Alternativa']);
  expect(codigosVisiveis(cs, false)).toHaveLength(5);
});

it('a soma da demanda conta quantos itens estão sem valor', () => {
  expect(somaDosItens([item(), item({ valorUnitario: 0 }), item({ quantidade: 1 })])).toEqual({ total: 300, semValor: 1 });
});
