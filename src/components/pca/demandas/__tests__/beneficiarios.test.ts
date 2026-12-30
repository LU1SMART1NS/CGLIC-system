import { describe, expect, it } from 'vitest';
import type { BeneficiarioDaColeta } from '../../../../services/demandasColetaService';
import { conjuntosDaDemanda, erroDosBeneficiarios, grupoDaArea, pesquisarBeneficiarios, repetido, type LinhaDeBeneficiario } from '../beneficiarios';
import type { BeneficiarioDoItem, ItemDemanda } from '../demandasEstado';

const b = (id: string | null, nome: string, quantidade: number): BeneficiarioDoItem => ({ beneficiarioId: id, nome, sigla: null, municipio: null, uf: 'BA', quantidade });
const linha = (id: string | null, nome: string, quantidade: string): LinhaDeBeneficiario => ({ ...b(id, nome, 1), quantidade });
const item = (id: string, quantidade: number, beneficiarios?: BeneficiarioDoItem[]) => ({ id, pdm: id, quantidade, beneficiarios }) as ItemDemanda;

describe('quem vai receber', () => {
  it('cada beneficiário com o conjunto dele, e o que falta definir', () => {
    const { conjuntos, aDefinir } = conjuntosDaDemanda([item('Colete', 10, [b('1', 'PM A', 6), b(null, 'Unidade nova', 4)]), item('Areia', 5, [b('1', 'PM A', 2), b(null, 'UNIDADE NOVA', 1)]), item('Bola', 3)]);
    expect(conjuntos.map((c) => [c.beneficiario.nome, c.itens.map((i) => `${i.nome} ${i.quantidade}`)])).toEqual([['PM A', ['Colete 6', 'Areia 2']], ['Unidade nova', ['Colete 4', 'Areia 1']]]);
    expect(aDefinir.map((i) => `${i.nome} ${i.quantidade}`)).toEqual(['Areia 2', 'Bola 3']);
  });

  it('é opcional e pode ser parcial, mas não passa da quantidade', () => {
    expect(erroDosBeneficiarios([], 5)).toBe('');
    expect(erroDosBeneficiarios([linha('1', 'A', '3')], 5)).toBe('');
    expect(erroDosBeneficiarios([linha('1', 'A', '3'), linha('2', 'B', '3')], 5)).toContain('somam 6');
    expect(erroDosBeneficiarios([linha('1', 'A', '')], 5)).toContain('Informe quanto');
    expect(repetido([linha(null, 'Órgão X', '1')], b(null, 'orgao x', 1))).toBe(true);
  });

  it('a área filtra pelo grupo confirmado ou, sem ele, pelo sugerido', () => {
    expect(['Polícias Militares', 'Corpos de Bombeiros Militares', 'Polícias Civis', 'Polícias Científicas', 'Secretarias de Segurança', 'Outra'].map(grupoDaArea)).toEqual(['CNCG', 'LIGABOM', 'CNPC', 'CONDPCI', 'CONSESP', null]);
    const o = (id: string, nome: string, grupo: string | null = null): BeneficiarioDaColeta => ({ id, nome, sigla: null, municipio: 'Salvador', uf: 'BA', natureza: null, grupo });
    const lista = [o('1', 'Polícia Militar da Bahia'), o('2', 'Corpo de Bombeiros'), o('3', 'Departamento', 'CNCG')];
    expect(pesquisarBeneficiarios(lista, '', 'CNCG', []).map((x) => x.id)).toEqual(['1', '3']);
    expect(pesquisarBeneficiarios(lista, 'salvador bahia', null, [linha('1', '', '')]).map((x) => x.id)).toEqual(['2', '3']);
  });
});
