import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BeneficiarioEmenda } from '../../../services/emendasService';
import { EscolherOrgaoQueRecebe, pesquisarOrgaos } from '../EscolherOrgaoQueRecebe';

const orgao = (id: string, nome: string, municipio: string, uf: string, extra: Partial<BeneficiarioEmenda> = {}) =>
  ({ id, nome, sigla: null, razaoSocial: null, entregaMunicipio: municipio, entregaUf: uf, outrosNomes: [], ativo: true, ...extra }) as unknown as BeneficiarioEmenda;
const lista = [
  orgao('z', 'Polícia Militar', 'Maceió', 'AL', { sigla: 'PMAL' }),
  orgao('g', 'Guarda Civil Municipal', 'São Miguel dos Campos', 'AL'),
  orgao('b', 'Corpo de Bombeiros', 'Maceió', 'AL'),
  orgao('s', 'Guarda Municipal', 'Santos', 'SP'),
  orgao('i', 'Órgão desativado', 'Maceió', 'AL', { ativo: false })
];
const nada = new Set<string>();

describe('pesquisarOrgaos', () => {
  it('traz os do pedido primeiro e os outros da UF em ordem alfabética, em grupos', () => {
    expect(pesquisarOrgaos(lista, '', { doPedido: new Set(['z']), uf: 'AL' }).map((o) => [o.id, o.grupo])).toEqual([
      ['z', 'Já neste pedido'], ['b', 'Outros órgãos de AL'], ['g', 'Outros órgãos de AL']
    ]);
  });
  it('acha por cidade, sigla e sem acento', () => {
    expect(pesquisarOrgaos(lista, 'sao miguel', { doPedido: nada, uf: 'AL' }).map((o) => o.id)).toEqual(['g']);
    expect(pesquisarOrgaos(lista, 'pmal', { doPedido: nada, uf: 'AL' }).map((o) => o.id)).toEqual(['z']);
  });
  it('outra UF só sem o filtro; desativado e o atual da troca nunca', () => {
    expect(pesquisarOrgaos(lista, 'guarda', { doPedido: nada, uf: 'AL' }).map((o) => o.id)).toEqual(['g']);
    expect(pesquisarOrgaos(lista, 'guarda', { doPedido: nada, uf: null, menos: 'g' }).map((o) => o.id)).toEqual(['s']);
    expect(pesquisarOrgaos(lista, 'desativado', { doPedido: nada, uf: null })).toEqual([]);
  });
});

describe('EscolherOrgaoQueRecebe', () => {
  it('fechado, mostra o órgão escolhido mesmo que seja de outra UF', () => {
    const html = renderToStaticMarkup(
      <EscolherOrgaoQueRecebe label="Órgão" valor="s" lista={lista} doPedido={nada} ufDoAutor="AL" todasUfs={false} onTodasUfs={vi.fn()} onEscolher={vi.fn()} />
    );
    expect(html).toContain('Santos');
    expect(html).toContain('aria-expanded="false"');
  });
});
