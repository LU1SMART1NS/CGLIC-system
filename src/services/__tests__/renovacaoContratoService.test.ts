import { describe, it, expect } from 'vitest';
import { mensagemDoErro, renovacaoDaLinha, renovadoDaLinha } from '../renovacaoContratoService';

describe('leitura das renovações', () => {
  it('converte a renovação com os itens em ordem', () => {
    const r = renovacaoDaLinha({
      id: 'x', contract_key: '200331-00087-2024', numero_termo: 1, numero_sei: '34093062', periodo_inicio: '2025-12-31', periodo_fim: '2026-12-30',
      justificativa: 'Termo repetiu as quantidades.', criado_por_nome: 'Furtado', criado_em: '2026-12-14T10:00:00Z',
      contrato_renovacao_itens: [{ numero_item: 5, quantidade: '53' }, { numero_item: 3, quantidade: '98.0000' }]
    });
    expect(r.itens).toEqual([{ numeroItem: 3, quantidade: 98 }, { numeroItem: 5, quantidade: 53 }]);
    expect(r.numeroSei).toBe('34093062');
  });

  it('converte o renovado do item com os termos', () => {
    const r = renovadoDaLinha({ contract_key: 'c', numero_item: 13, quantidade_renovada: '411', termos: [{ numero_termo: 1, numero_sei: '34093062', quantidade: 411 }] });
    expect(r).toMatchObject({ numeroItem: 13, quantidade: 411, termos: [{ numeroTermo: 1, numeroSei: '34093062', quantidade: 411 }] });
  });

  it('tira o código técnico da mensagem de erro', () => {
    expect(mensagemDoErro('DUPLICATE: Este termo já tem renovação.')).toBe('Este termo já tem renovação.');
    expect(mensagemDoErro('outra coisa')).toBe('outra coisa');
  });
});
