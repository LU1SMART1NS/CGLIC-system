import { describe, it, expect } from 'vitest';
import { rotuloTipoUnidade, superioresPossiveis } from '../unidadesInternas';

const u = (id: string, tipo: 'diretoria' | 'coordenacao_geral' | 'coordenacao' | null, ativo = true) => ({ id, sigla: id, ativo, tipo, superiorId: null });
const unidades = [u('DIR', 'diretoria'), u('DIR-OFF', 'diretoria', false), u('CG', 'coordenacao_geral'), u('COORD', 'coordenacao'), u('ANTIGA', null)];
const ids = (lista: { id: string }[]) => lista.map((x) => x.id);

describe('organograma das unidades internas', () => {
  it('unidade antiga aparece como a classificar', () => {
    expect(rotuloTipoUnidade(null)).toBe('A classificar');
    expect(rotuloTipoUnidade('coordenacao_geral')).toBe('Coordenação-Geral');
  });

  it('oferece só unidades ativas do tipo certo', () => {
    expect(ids(superioresPossiveis(unidades, 'diretoria'))).toEqual([]);
    expect(ids(superioresPossiveis(unidades, 'coordenacao_geral'))).toEqual(['DIR']);
    expect(ids(superioresPossiveis(unidades, 'coordenacao'))).toEqual(['DIR', 'CG']);
  });

  it('não oferece a própria unidade e mantém a superior já gravada, mesmo desativada', () => {
    expect(ids(superioresPossiveis(unidades, 'coordenacao', { id: 'CG', superiorId: 'DIR-OFF' }))).toEqual(['DIR', 'DIR-OFF']);
  });
});
