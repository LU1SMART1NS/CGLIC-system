import { describe, expect, it } from 'vitest';
import type { ContratacaoNaConsolidacao } from '../pcaConsolidacao';
import {
  conferirComPublicado,
  diaBR,
  historicoDaContratacao,
  valeNoPublicado,
  valorAlterado,
  type AlteracaoDoPublicado,
  type ItemPublicado,
  type LeituraDoPublicadoPca
} from '../pcaPublicado';

const AGORA = Date.parse('2026-12-14T12:00:00Z');
const MINISTERIO = '00394494000136';
const SENASP = '00394494000560';

const linha = (numero: string, itens: number, valorTotal: number) =>
  ({ contratacao: { numero, titulo: `Contratação ${numero}` }, resumo: { itens, valorTotal } }) as unknown as ContratacaoNaConsolidacao;

const item = (n: number, contr: string, valor: number, extra: Partial<ItemPublicado> = {}): ItemPublicado => ({
  orgao: SENASP,
  uasg: '200331',
  anoPca: 2027,
  numeroItemPncp: n,
  numeroContratacao: contr,
  tituloContratacao: `Título ${contr}`,
  ordemDfd: 1,
  objetoDfd: 'Aquisição de viaturas',
  prioridadeDfd: 2,
  tipoItem: 'M',
  codigoItem: '1',
  descricaoItem: 'VIATURA',
  quantidade: 1,
  valorTotal: valor,
  publicadoEm: '2026-10-07T11:42:02-03:00',
  atualizadoItemEm: '2026-10-01T10:00:00-03:00',
  ausenteDesde: null,
  ...extra
});

const leitura: LeituraDoPublicadoPca[] = [{ orgao: SENASP, uasg: '200331', anoPca: 2027, lidoEm: '2026-12-14T06:17:00Z', itens: 3 }];

describe('conferirComPublicado', () => {
  it('sem leitura do servidor, toda contratação fica "Sem leitura"', () => {
    const r = conferirComPublicado([linha('1/2027', 1, 10)], [], [], AGORA);
    expect(r.lidoEm).toBeNull();
    expect(r.porContratacao.get('1/2027')?.situacao).toBe('SEM_LEITURA');
  });

  it('igual pela quantidade de itens e pelo valor (ao centavo); diferente; não publicada', () => {
    const r = conferirComPublicado(
      [linha('1/2027', 2, 30.001), linha('81/2027', 3, 16000000.4981), linha('9/2027', 1, 5)],
      [item(1, '1/2027', 10), item(2, '1/2027', 20), item(3, '81/2027', 8000000), item(4, '81/2027', 8000000)],
      leitura,
      AGORA
    );
    expect(r.porContratacao.get('1/2027')?.situacao).toBe('IGUAL');
    expect(r.porContratacao.get('81/2027')).toMatchObject({ situacao: 'DIFERENTE', itensPublicados: 2, valorPublicado: 16000000, itensPgc: 3 });
    expect(r.porContratacao.get('9/2027')?.situacao).toBe('NAO_PUBLICADA');
    expect(r.contagem).toEqual({ IGUAL: 1, DIFERENTE: 1, NAO_PUBLICADA: 1, SEM_LEITURA: 0 });
  });

  it('contratação publicada pelos dois CNPJs vale pela publicação mais recente', () => {
    const r = conferirComPublicado(
      [linha('5/2026', 1, 140000)],
      [
        item(290, '5/2026', 100, { orgao: MINISTERIO, publicadoEm: '2026-01-27T17:10:42-03:00' }),
        item(291, '5/2026', 100, { orgao: MINISTERIO, publicadoEm: '2026-01-27T17:10:42-03:00' }),
        item(12, '5/2026', 140000, { orgao: SENASP, publicadoEm: '2026-09-15T13:26:43-03:00' })
      ],
      leitura,
      AGORA
    );
    expect(r.porContratacao.get('5/2026')).toMatchObject({ situacao: 'IGUAL', orgao: SENASP, itensPublicados: 1 });
  });

  it('item sumido há menos de 7 dias ainda vale; depois sai e vai para o histórico', () => {
    const recente = item(1, '1/2027', 10, { ausenteDesde: '2026-12-12T06:17:00Z' });
    const antigo = item(2, '1/2027', 20, { ausenteDesde: '2026-12-01T06:17:00Z' });
    expect(valeNoPublicado(recente, AGORA)).toBe(true);
    expect(valeNoPublicado(antigo, AGORA)).toBe(false);
    const c = conferirComPublicado([linha('1/2027', 2, 30)], [recente, antigo], leitura, AGORA).porContratacao.get('1/2027')!;
    expect(c).toMatchObject({ situacao: 'DIFERENTE', itensPublicados: 1 });
    expect(c.sairam.map((i) => i.numeroItemPncp)).toEqual([2]);
  });

  it('objetos dos DFDs sem repetição, pela ordem; itens atualizados depois da publicação', () => {
    const c = conferirComPublicado(
      [linha('1/2027', 3, 60)],
      [
        item(1, '1/2027', 10, { ordemDfd: 9, objetoDfd: 'Objeto B' }),
        item(2, '1/2027', 20, { ordemDfd: 3, objetoDfd: 'Objeto A', atualizadoItemEm: '2026-11-09T17:15:20-03:00' }),
        item(3, '1/2027', 30, { ordemDfd: 9, objetoDfd: 'Objeto B' })
      ],
      leitura,
      AGORA
    ).porContratacao.get('1/2027')!;
    expect(c.objetos).toEqual([{ ordem: 3, objeto: 'Objeto A' }, { ordem: 9, objeto: 'Objeto B' }]);
    expect(c.atualizadosDepois).toBe(1);
    expect(c.ultimaAtualizacao).toBe('2026-11-09T17:15:20-03:00');
  });

  it('lista as contratações que estão só no publicado', () => {
    const r = conferirComPublicado([linha('1/2027', 1, 10)], [item(1, '1/2027', 10), item(5, '12/2027', 7), item(6, '12/2027', 3)], leitura, AGORA);
    expect(r.soNoPublicado).toEqual([{ numero: '12/2027', titulo: 'Título 12/2027', itens: 2, valor: 10 }]);
  });
});

describe('histórico e formatação', () => {
  const alt = (id: number, contr: string, campos: AlteracaoDoPublicado['campos'], registradoEm: string): AlteracaoDoPublicado => ({
    id, orgao: SENASP, numeroItemPncp: id, numeroContratacao: contr, tipo: campos ? 'ALTERADO' : 'INCLUIDO', campos, atualizadoNaFonteEm: null, registradoEm
  });

  it('o histórico da contratação inclui o item que saiu dela para outra, mais recentes primeiro', () => {
    const h = historicoDaContratacao('1/2027', [
      alt(1, '1/2027', { quantidade: [5, 8] }, '2026-12-10T06:17:00Z'),
      alt(2, '7/2027', { contratacao: ['1/2027', '7/2027'] }, '2026-12-12T06:17:00Z'),
      alt(3, '7/2027', null, '2026-12-13T06:17:00Z')
    ]);
    expect(h.map((a) => a.id)).toEqual([2, 1]);
  });

  it('formata valores, datas e a prioridade (0 Baixo, 1 Médio, 2 Alto, medido contra o CSV)', () => {
    expect(valorAlterado('valor_total', 1500)).toBe('R$ 1.500,00');
    expect(valorAlterado('data_fim', '2027-12-31')).toBe('31/12/2027');
    expect(valorAlterado('prioridade_dfd', 2)).toBe('Alto');
    expect(valorAlterado('quantidade', null)).toBe('—');
    expect(diaBR('2026-12-14T02:00:00Z')).toBe('13/12/2026');
  });
});
