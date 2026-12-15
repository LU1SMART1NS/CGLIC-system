import { describe, expect, it } from 'vitest';
import {
  contratacoesDoDfd,
  dataBR,
  decodificarCsv,
  ErroDoCsvPca,
  lerCsvPca,
  nivelDoItem,
  numeroBR,
  numeroComAno,
  separarCampos
} from '../pcaCsv';

// Amostra do CSV real do PCA 2027 da UASG 200331, exportado do PGC (Windows-1252, ';', aspas do próprio PGC):
// DFDs 102/2026, 121/2026, 142/2026 e 159/2026, linhas copiadas sem mudança.
// O projeto não tem os tipos do Node (o build da Vercel checa os testes): importa pelo nome em variável. Os bytes
// importam (Windows-1252), por isso não serve o `?raw`.
const modFs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ modFs)) as { readFileSync(caminho: URL): Uint8Array };
const bytes = new Uint8Array(readFileSync(new URL('./fixtures/pca2027-amostra.csv', import.meta.url)));
const cabecalho = decodificarCsv(bytes).split('\n')[0];

describe('lerCsvPca com o arquivo real', () => {
  const carga = lerCsvPca(decodificarCsv(bytes));

  it('lê o ano do PCA, a UASG e todas as linhas', () => {
    expect(carga.anoPca).toBe(2027);
    expect(carga.uasg).toBe('200331');
    expect(carga.itens).toHaveLength(18);
    expect(carga.rejeitadas).toEqual([]);
  });

  it('decodifica os acentos do Windows-1252', () => {
    expect(carga.itens[0].area).toBe('DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA');
  });

  it('converte números e datas do formato brasileiro', () => {
    const item = carga.itens[0];
    expect(item).toMatchObject({ numeroDfd: '102/2026', numeroItem: 1, valorUnitario: 150, quantidade: 6850, valorTotal: 1027500 });
    expect(item.dataConclusaoDfd).toBe('2027-12-22');
    expect(item.prioridade).toBe('Alto');
  });

  it('separa material e serviço com o mesmo número dentro do DFD', () => {
    const do121 = carga.itens.filter((i) => i.numeroDfd === '121/2026');
    expect(do121.map((i) => [i.classificacao, i.numeroItem, i.numeroContratacao])).toEqual([
      ['SERVICO', 1, '64/2027'],
      ['MATERIAL', 1, '23/2027']
    ]);
  });

  it('mostra um DFD dividido em três contratações', () => {
    expect(contratacoesDoDfd(carga.itens.filter((i) => i.numeroDfd === '159/2026'))).toEqual(['2/2027', '3/2027', '4/2027']);
  });

  it('marca o nível de cada item', () => {
    const niveis = carga.itens.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.nivel]: (acc[i.nivel] ?? 0) + 1 }), {});
    expect(niveis).toEqual({ ITEM: 4, PDM: 11, CLASSE: 3 });
  });

  it('guarda cada contratação uma vez', () => {
    expect(carga.contratacoes.map((c) => c.numero).sort()).toEqual(['14/2027', '2/2027', '23/2027', '3/2027', '4/2027', '64/2027', '72/2027']);
    const c72 = carga.contratacoes.find((c) => c.numero === '72/2027');
    expect(c72).toMatchObject({ status: 'Aprovada', categoria: 'BENS', inicio: '2027-06-25', conclusao: '2027-12-22', prazoDias: 180 });
    expect(c72?.titulo).toContain('DFD 102/2026');
  });
});

describe('lerCsvPca: arquivos com problema', () => {
  const linha = (campos: Partial<Record<number, string>>) => {
    const base = ['"1/2028"', 'Rascunho', '', 'T', 'BENS', '200331', '', '', '', 'DIRETORIA X', '"5/2027"', 'Baixo', '1',
      '10/06/2028', 'Material', '8415', 'CLASSE', '', '', '', '', '', '', '1,00000', '10,0000'];
    for (const [i, v] of Object.entries(campos)) base[Number(i)] = v as string;
    return base.join(';');
  };

  it('recusa arquivo sem as colunas do PGC', () => {
    expect(() => lerCsvPca('a;b\n1;2\n')).toThrow(ErroDoCsvPca);
  });

  it('recusa arquivo com duas UASGs', () => {
    const texto = [cabecalho, linha({}), linha({ 5: '200330', 12: '2' })].join('\n');
    expect(() => lerCsvPca(texto)).toThrow(/mistura UASGs/);
  });

  it('recusa arquivo com dois anos de PCA', () => {
    const texto = [cabecalho, linha({}), linha({ 12: '2', 13: '10/06/2029' })].join('\n');
    expect(() => lerCsvPca(texto)).toThrow(/mistura anos/);
  });

  it('separa a linha repetida e a linha sem DFD, sem perder as outras', () => {
    const texto = [cabecalho, linha({}), linha({}), linha({ 10: '' }), linha({ 12: '2' })].join('\n');
    const carga = lerCsvPca(texto);
    expect(carga.itens).toHaveLength(2);
    expect(carga.rejeitadas.map((r) => r.linha)).toEqual([3, 4]);
    expect(carga.itens[0].nivel).toBe('CLASSE');
    expect(carga.anoPca).toBe(2028);
  });

  it('recusa a linha com número da contratação ilegível (arquivo salvo de novo numa planilha)', () => {
    const texto = [cabecalho, linha({}), linha({ 0: '01/02/2028', 12: '2' }), linha({ 0: '45324', 12: '3' })].join('\n');
    const carga = lerCsvPca(texto);
    expect(carga.itens).toHaveLength(1);
    expect(carga.rejeitadas.map((r) => r.motivo)).toEqual([
      'número da contratação ilegível ("01/02/2028")',
      'número da contratação ilegível ("45324")'
    ]);
  });

  it('aceita DFD ainda sem contratação', () => {
    const carga = lerCsvPca([cabecalho, linha({ 0: '' })].join('\n'));
    expect(carga.itens[0].numeroContratacao).toBeNull();
    expect(carga.contratacoes).toEqual([]);
  });
});

describe('funções de apoio', () => {
  it('separarCampos respeita aspas, ";" e quebra de linha dentro do campo', () => {
    expect(separarCampos('a;"b;c";"d ""e"""\r\n"f\ng";h\n')).toEqual([['a', 'b;c', 'd "e"'], ['f\ng', 'h']]);
  });

  it('numeroBR', () => {
    expect(numeroBR('1.027.500,0000')).toBe(1027500);
    expect(numeroBR('R$ 0,5')).toBe(0.5);
    expect(numeroBR('')).toBeNull();
    expect(numeroBR('abc')).toBeNull();
  });

  it('dataBR', () => {
    expect(dataBR('02/07/2027')).toBe('2027-07-02');
    expect(dataBR('2027-07-02')).toBeNull();
  });

  it('numeroComAno', () => {
    expect(numeroComAno(' 072 / 2027 ')).toBe('72/2027');
    expect(numeroComAno('72')).toBeNull();
  });

  it('nivelDoItem', () => {
    expect(nivelDoItem('388335', '16516')).toBe('ITEM');
    expect(nivelDoItem(null, '16516')).toBe('PDM');
    expect(nivelDoItem(null, null)).toBe('CLASSE');
  });

  it('decodificarCsv aceita UTF-8 com BOM', () => {
    const utf8 = new TextEncoder().encode('﻿Área');
    expect(decodificarCsv(utf8)).toBe('Área');
  });
});
