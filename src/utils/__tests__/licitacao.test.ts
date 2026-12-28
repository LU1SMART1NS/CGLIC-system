import { describe, expect, it } from 'vitest';
import { atividadesLivres, atividadesQueCabem, diasValidos, erroDaEquipe, errosDaPortaria, etapasEmOrdem, linhasDoModelo, type AtividadeLicitacao, type ModeloCronograma } from '../licitacao';

const atividade = (id: string, ordem: number, x: Partial<AtividadeLicitacao> = {}): AtividadeLicitacao => ({
  id, ordem, fase: 'PREPARACAO', nome: id.toUpperCase(), documento: 'Doc', papel: 'ADMIN', comQuem: null, opcional: false, automatica: false, final: false, uso: 'TODOS', ...x
});
const ATIVIDADES = [atividade('homologacao', 40, { final: true, uso: 'PREGAO' }), atividade('dfd', 10), atividade('etp', 20, { uso: 'PREGAO' }), atividade('conjur', 30, { uso: 'PREGAO' }), atividade('autorizacao', 40, { final: true, uso: 'DIRETA' })];
const ETAPAS = [{ id: 'e2', nome: 'Homologação', atividadeId: 'homologacao' }, { id: 'e1', nome: 'Demanda', atividadeId: 'dfd' }];
const modelo = (id: string, direta: boolean, dias: Record<string, number>): ModeloCronograma => ({ id, nome: id, quando: '', direta, dias, atualizadoPorNome: null, atualizadoEm: null });
const MODELOS = [modelo('simples', false, { dfd: 5, conjur: 10, homologacao: 3 }), modelo('direta', true, { dfd: 5, autorizacao: 2 })];

describe('modelos de cronograma', () => {
  it('põe as atividades em ordem, soma os dias e mostra a etapa que cada uma conclui', () => {
    expect(linhasDoModelo(ATIVIDADES, ETAPAS, false, MODELOS[0].dias).map((l) => [l.atividade.id, l.dias, l.acumulado, l.etapa?.nome ?? null])).toEqual([
      ['dfd', 5, 5, 'Demanda'], ['conjur', 10, 15, null], ['homologacao', 3, 18, 'Homologação']
    ]);
  });
  it('só cabe no modelo a atividade do tipo de contratação dele', () => {
    expect(atividadesQueCabem(ATIVIDADES, true).map((a) => a.id)).toEqual(['dfd', 'autorizacao']);
  });
  it('dias úteis: inteiro de 1 a 999', () => {
    expect(['1', '999', ' 5 '].every(diasValidos)).toBe(true);
    expect(['', '0', '-1', '1,5', '1000', 'x'].some(diasValidos)).toBe(false);
  });
});

describe('etapas de acompanhamento', () => {
  it('seguem a ordem das atividades e dizem em que modelos valem', () => {
    expect(etapasEmOrdem(ETAPAS, ATIVIDADES, MODELOS).map((l) => [l.etapa.nome, l.vale])).toEqual([['Demanda', 'Todos os modelos'], ['Homologação', 'Pregão']]);
  });
  it('só oferece atividade de algum modelo que ainda não é de outra etapa, além da própria', () => {
    expect(atividadesLivres(ETAPAS, ATIVIDADES, MODELOS).map((a) => a.id)).toEqual(['conjur', 'autorizacao']);
    expect(atividadesLivres(ETAPAS, ATIVIDADES, MODELOS, 'dfd').map((a) => a.id)).toEqual(['dfd', 'conjur', 'autorizacao']);
  });
});

describe('EPC', () => {
  const m = (userId: string, papel: 'LIDER' | 'TECNICO' | 'ADMIN' | 'CONTRATOS') => ({ userId, nome: `Pessoa ${userId}`, papel });
  it('exige os três papéis, um agente só e pessoas diferentes', () => {
    expect(erroDaEquipe([m('1', 'LIDER'), m('2', 'TECNICO'), m('3', 'ADMIN')])).toBeNull();
    expect(erroDaEquipe([m('1', 'LIDER'), m('', 'TECNICO'), m('3', 'ADMIN')])).toContain('integrante técnico');
    expect(erroDaEquipe([m('1', 'LIDER'), m('2', 'TECNICO'), m('3', 'ADMIN'), m('4', 'LIDER')])).toContain('um agente de contratação só');
    expect(erroDaEquipe([m('1', 'LIDER'), m('2', 'TECNICO'), m('2', 'ADMIN')])).toContain('Pessoa 2 está em dois papéis');
  });
  it('confere número, data e SEI da portaria', () => {
    expect(errosDaPortaria({ numero: '58/2027', data: '2026-12-28', sei: '1234567' }, '2026-12-28')).toEqual({});
    expect(Object.keys(errosDaPortaria({ numero: '58', data: '2026-12-29', sei: '12' }, '2026-12-28')).sort()).toEqual(['data', 'numero', 'sei']);
  });
});
