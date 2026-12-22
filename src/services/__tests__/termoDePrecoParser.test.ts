import { describe, it, expect } from 'vitest';
import { lerTermoDePreco, precosDoTermo } from '../termoDePrecoParser';

const RODAPE = (sei: string) =>
  ` Documento assinado eletronicamente por FULANO DE TAL, Diretor(a), em 09/09/2026, às 10:33, conforme horário oficial de Brasília. Documento assinado eletronicamente por BELTRANO, Usuário Externo, em 04/09/2026, às 15:53. Referência: Processo nº 08206.001124/2023-11 SEI nº ${sei}`;

// Trechos dos termos publicados no PNCP (22/12/2026), sem os nomes.
const REEQUILIBRIO_2_ITENS =
  `1.1. O presente termo aditivo à ata de registro de preços nº 5/2025-DTI/PF tem por objeto a recomposição do
equilíbrio econômico-financeiro, conforme disposto no item 6 da referida ata, através da alteração do valor dos itens 01
e 04, o que equivale a acréscimo de 71,78% do valor inicial registrado na ata para o item 1 e acréscimo de 76,32% do
valor inicial registrado na ata para o item 4.
1 Desktop Básico. 474160 Unidade 11.618 R$
4.257,00
R$
49.457.826,00
R$
7.312,82
R$
84.960.342,76
4 Notebook Padrão. 601762 Unidade 16.319 R$ 4.257,00 R$ 69.469.983,00 R$ 7.506,16 R$ 122.493.025,04
2.1. O preço registrado unitário passa a ser de R$ 7.312,82 (sete mil trezentos e doze reais e oitenta e dois
centavos) para o item 1 e R$ 7.506,16 (sete mil quinhentos e seis reais e dezesseis centavos) para o item 4.
3.1. O presente termo aditivo produzirá efeitos a partir da data de sua assinatura.` + RODAPE('148005827');

const REEQUILIBRIO_1_ITEM =
  `tem por objeto a recomposição do equilíbrio econômico-financeiro, por meio da alteração do valor do item 05, o que equivale a 49%.
5 Notebook Avançado Unidade 6.792 R$ 8.761,00 R$ 59.504.712,00 R$ 13.054,00 R$ 88.662.768,00
2.1. O preço registrado unitário passa a ser R $ 13.054,00 (treze mil cinquenta e quatro reais) para o item 5.` + RODAPE('148236246');

const APOSTILAMENTO_ICTI =
  `II. FINALIDADE DO APOSTILAMENTO Reajustar os valores constantes na Ata de Registro de Preços n° 09/2025 - DTI/PF a partir de 24/07/2026,
considerando a alíquota de 3,91% do ICTI acumulado no período de agosto/2025 a julho/2026, conforme tabela abaixo:
8 Monitor de 27'' Unidade 10.261 R$ 1.210,00 R$ 1.257,31 R$ 12.901.268,17` + RODAPE('148535382');

const PRORROGACAO =
  `1.1.1. A prorrogação do prazo de validade da ata por mais 1 (um) ano, contado a partir do dia 07/10/2026 até o dia 06/10/2027;
1.1.2. A presente prorrogação abrange a renovação dos quantitativos registrados.` + RODAPE('148282327');

const it1e4 = [{ numeroItem: '00001', precoAtual: 4257 }, { numeroItem: '00004', precoAtual: 4257 }];

describe('lerTermoDePreco', () => {
  it('reequilíbrio: preço por item, SEI do termo e efeitos na última assinatura', () => {
    const t = lerTermoDePreco(REEQUILIBRIO_2_ITENS)!;
    expect(t).toMatchObject({ tipo: 'REEQUILIBRIO', percentual: null, sei: '148005827', efeitoInicio: '2026-09-09' });
    expect(precosDoTermo(t, it1e4)).toEqual([
      { numeroItem: '00001', precoAntes: 4257, preco: 7312.82 },
      { numeroItem: '00004', precoAntes: 4257, preco: 7506.16 }
    ]);
  });

  it('"R $" separado na extração do PDF; item que não está no termo fica de fora', () => {
    const t = lerTermoDePreco(REEQUILIBRIO_1_ITEM)!;
    expect(precosDoTermo(t, [{ numeroItem: '00005', precoAtual: 8761 }, { numeroItem: '00009', precoAtual: 1237 }])).toEqual([
      { numeroItem: '00005', precoAntes: 8761, preco: 13054 }
    ]);
  });

  it('reajuste por índice: o valor da tabela, não a conta', () => {
    const t = lerTermoDePreco(APOSTILAMENTO_ICTI)!;
    expect(t).toMatchObject({ tipo: 'REAJUSTE', percentual: 3.91, indice: 'ICTI', efeitoInicio: '2026-07-24', sei: '148535382' });
    expect(precosDoTermo(t, [{ numeroItem: '00008', precoAtual: 1210 }])).toEqual([{ numeroItem: '00008', precoAntes: 1210, preco: 1257.31 }]);
  });

  it('prorrogação não muda preço; cláusula que só cita o direito ao reequilíbrio também não', () => {
    expect(lerTermoDePreco(PRORROGACAO)).toBeNull();
    expect(lerTermoDePreco('6.1 Os preços poderão ser alterados para manter o equilíbrio econômico-financeiro. 1.1 O termo tem por objeto a prorrogação da vigência.')).toBeNull();
  });
});

describe('precosDoTermo: travas', () => {
  const t = lerTermoDePreco(REEQUILIBRIO_2_ITENS)!;
  it('fonte que já trouxe o preço novo não é alterada de novo', () => {
    expect(precosDoTermo(t, [{ numeroItem: '00001', precoAtual: 7312.82 }])).toEqual([]);
  });
  it('preço de hoje que não está no termo fica com o gestor', () => {
    expect(precosDoTermo(t, [{ numeroItem: '00001', precoAtual: 4300 }])).toEqual([]);
  });
  it('dois preços diferentes para o mesmo item: nenhum vale', () => {
    const duplo = lerTermoDePreco(REEQUILIBRIO_2_ITENS + ' O valor passa a ser de R$ 7.400,00 (sete mil) para o item 1.')!;
    expect(precosDoTermo(duplo, it1e4).map((p) => p.numeroItem)).toEqual(['00004']);
  });
  it('reajuste com dois valores perto da conta: não escolhe', () => {
    const a = lerTermoDePreco(APOSTILAMENTO_ICTI + ' R$ 1.258,00')!;
    expect(precosDoTermo(a, [{ numeroItem: '00008', precoAtual: 1210 }])).toEqual([]);
  });
});
