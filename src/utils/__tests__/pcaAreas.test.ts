import { describe, expect, it } from 'vitest';
import { normalizarNome, sugerirUnidade } from '../pcaAreas';

const UNIDADES = [
  { sigla: 'DFNSP', nomeCompleto: 'Diretoria da Força Nacional de Segurança Pública', ativo: true },
  { sigla: 'DSUSP', nomeCompleto: 'Diretoria do Sistema Único de Segurança Pública', ativo: true },
  { sigla: 'CAEP', nomeCompleto: 'Coordenação de Apoio às Emendas Parlamentares', ativo: true },
  { sigla: 'DEP', nomeCompleto: 'Diretoria de Ensino e Pesquisa', ativo: false }
];

describe('pcaAreas', () => {
  it('normaliza sem acento, em maiúsculas e sem pontuação', () => {
    expect(normalizarNome('Diretoria da Força  Nacional - SENASP')).toBe('DIRETORIA DA FORCA NACIONAL SENASP');
  });

  it('sugere pela igualdade do nome completo (o CSV traz o nome por extenso, em maiúsculas)', () => {
    expect(sugerirUnidade('DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA', UNIDADES)).toBe('DFNSP');
    expect(sugerirUnidade('DIRETORIA DO SISTEMA ÚNICO DE SEGURANÇA PÚBLICA', UNIDADES)).toBe('DSUSP');
  });

  it('sugere pela sigla citada no nome, se for uma só', () => {
    expect(sugerirUnidade('CAEP - EMENDAS', UNIDADES)).toBe('CAEP');
    expect(sugerirUnidade('CAEP E DSUSP', UNIDADES)).toBeNull();
  });

  it('não sugere unidade desativada nem chuta quando nada bate', () => {
    expect(sugerirUnidade('DIRETORIA DE ENSINO E PESQUISA', UNIDADES)).toBeNull();
    expect(sugerirUnidade('GABINETE', UNIDADES)).toBeNull();
    expect(sugerirUnidade('', UNIDADES)).toBeNull();
  });
});
