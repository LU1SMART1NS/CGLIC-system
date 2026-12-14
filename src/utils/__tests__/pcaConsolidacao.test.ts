import { describe, expect, it } from 'vitest';
import type { ItemDoDfd } from '../../services/pcaService';
import {
  agruparItens,
  avisosDoPlanejamento,
  complexidadeSugerida,
  consolidar,
  porMes,
  prazoSugerido,
  quadroDoCalendario,
  type ContratacaoDoPca,
  type PlanejamentoDaContratacao
} from '../pcaConsolidacao';

const LIMITE = 65492.11;

const item = (dfd: string, n: number, extra: Partial<ItemDoDfd> = {}): ItemDoDfd => ({
  uasg: '200331', numeroDfd: dfd, classificacao: 'MATERIAL', numeroItem: n, anoPca: 2027, area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP',
  prioridade: 'Alto', dataConclusaoDfd: '2027-03-15', numeroContratacao: '1/2027', tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: 'Escritório', codigoPdm: '100', nomePdm: 'Caneta', codigoItem: '25631',
  descricao: 'Caneta azul', unidade: 'UN', valorUnitario: 10, quantidade: 10, valorTotal: 100, nivel: 'ITEM', carregadoEm: '2026-12-01T12:00:00Z', ...extra
});
const contr = (numero: string, extra: Partial<ContratacaoDoPca> = {}): ContratacaoDoPca => ({
  uasg: '200331', numero, anoPca: 2027, titulo: `Contratação ${numero}`, status: 'Aprovada', situacaoExecucao: null,
  categoria: 'BENS', inicio: '2027-07-01', conclusao: '2027-12-31', prazoDias: 183, ...extra
});
const plan = (numero: string, extra: Partial<PlanejamentoDaContratacao> = {}): PlanejamentoDaContratacao => ({
  uasg: '200331', numero, complexidade: 'MEDIA', prazoEtpTr: '2027-07-01', observacao: null, definidoPorNome: 'Gestora', definidoEm: '2026-12-14T12:00:00Z', ...extra
});

describe('complexidade sugerida', () => {
  it('obra e engenharia é alta; até o limite do art. 75, II é baixa; o resto é média com o motivo', () => {
    expect(complexidadeSugerida('OBRAS_SERV_ESP_ENGENHARIA', 10, LIMITE).valor).toBe('ALTA');
    expect(complexidadeSugerida('BENS', 50000, LIMITE)).toMatchObject({ valor: 'BAIXA' });
    expect(complexidadeSugerida('BENS', 500000, LIMITE).valor).toBe('MEDIA');
    expect(complexidadeSugerida('SERVICOS', 500000, LIMITE).motivo).toMatch(/dedicação exclusiva/);
    expect(complexidadeSugerida('CONTRATACOES_TIC', 500000, LIMITE).motivo).toMatch(/padronizada/);
    // Valor zerado não vira baixa.
    expect(complexidadeSugerida('BENS', 0, LIMITE).valor).toBe('MEDIA');
  });
});

describe('prazo sugerido', () => {
  it('é o início do PGC; na alta complexidade, até 30/6', () => {
    expect(prazoSugerido(2027, 'MEDIA', '2027-07-01')?.valor).toBe('2027-07-01');
    expect(prazoSugerido(2027, 'ALTA', '2027-07-01')?.valor).toBe('2027-06-30');
    expect(prazoSugerido(2027, 'ALTA', '2027-03-01')?.valor).toBe('2027-03-01');
    expect(prazoSugerido(2027, 'MEDIA', null)).toBeNull();
    expect(prazoSugerido(2027, 'ALTA', null)?.valor).toBe('2027-06-30');
  });
});

describe('avisos do planejamento', () => {
  it('alta no 2º semestre, prazo depois da conclusão e PGC com outra data', () => {
    expect(avisosDoPlanejamento(contr('1/2027'), plan('1/2027'))).toEqual([]);
    expect(avisosDoPlanejamento(contr('1/2027'), plan('1/2027', { complexidade: 'ALTA' }))).toEqual(['ALTA_NO_2_SEMESTRE']);
    expect(avisosDoPlanejamento(contr('1/2027'), plan('1/2027', { prazoEtpTr: '2028-01-10' }))).toEqual(['PRAZO_APOS_CONCLUSAO', 'PGC_COM_OUTRA_DATA']);
    expect(avisosDoPlanejamento(contr('1/2027'), null)).toEqual([]);
  });
});

describe('consolidar', () => {
  it('junta itens, planejamento, sugestões e situação; prioridades dos DFDs como vêm, sem calcular a da contratação', () => {
    const itens = [
      item('1/2027', 1, { prioridade: 'Baixo', dataConclusaoDfd: '2027-05-01' }),
      item('2/2027', 1, { prioridade: 'Alto', area: 'DIOP', siglaArea: null, dataConclusaoDfd: '2027-02-01' }),
      item('3/2027', 1, { numeroContratacao: '2/2027', nivel: 'PDM', codigoItem: null })
    ];
    const [a, b] = consolidar([contr('1/2027'), contr('2/2027')], itens, [plan('2/2027', { prazoEtpTr: '2027-07-01' })], LIMITE);
    expect(a.resumo).toMatchObject({ dfds: ['1/2027', '2/2027'], areas: ['DEP', 'DIOP'], prioridades: ['Alto', 'Baixo'], dataPedida: '2027-02-01', valorTotal: 200 });
    expect(a.situacao).toBe('A_DEFINIR');
    expect(a.complexidadeSugerida.valor).toBe('BAIXA');
    expect(b.resumo.genericos).toBe(1);
    expect(b.situacao).toBe('DEFINIDA');
  });
});

describe('por mês', () => {
  it('conta DFDs pela data pedida, contratações pela conclusão no PGC e os prazos gravados; fora do ano vai a Antes/Depois', () => {
    const itens = [item('1/2027', 1, { dataConclusaoDfd: '2027-03-15' }), item('1/2027', 2, { dataConclusaoDfd: '2027-04-01' }), item('2/2027', 1, { dataConclusaoDfd: '2026-11-01' })];
    const linhas = consolidar([contr('1/2027'), contr('2/2027', { conclusao: '2028-01-31' })], itens, [plan('1/2027')], LIMITE);
    const m = porMes(2027, linhas, itens);
    const de = (mes: string) => m.find((x) => x.mes === mes)!;
    expect(m.map((x) => x.mes)).toContain('ANTES');
    expect(de('ANTES').dfdsPedidos).toBe(1);
    expect(de('2027-03').dfdsPedidos).toBe(1);
    expect(de('2027-04').dfdsPedidos).toBe(0);
    expect(de('2027-12').conclusoesPgc).toBe(1);
    expect(de('DEPOIS').conclusoesPgc).toBe(1);
    expect(de('2027-07').prazosEtpTr).toBe(1);
    expect(m).toHaveLength(14);
  });
});

describe('quadro do calendário', () => {
  it('só as contratações com prazo, em ordem de prazo, em HTML escapado e em texto', () => {
    const linhas = consolidar(
      [contr('1/2027', { titulo: 'Canetas <azuis> & pretas' }), contr('2/2027'), contr('3/2027')],
      [item('1/2027', 1)],
      [plan('1/2027', { prazoEtpTr: '2027-08-01' }), plan('3/2027', { prazoEtpTr: '2027-02-01', complexidade: 'ALTA' })],
      LIMITE
    );
    const q = quadroDoCalendario(2027, linhas);
    expect(q.quantidade).toBe(2);
    expect(q.texto.split('\n')[2]).toMatch(/^01\/02\/2027\t3\/2027/);
    expect(q.html).toContain('Canetas &lt;azuis&gt; &amp; pretas');
    expect(q.html).not.toContain('>2/2027<');
  });
});

describe('itens agrupados', () => {
  it('agrupa pelo código, pelo PDM ou pela classe e marca as atas do mesmo código', () => {
    const itens = [
      item('1/2027', 1),
      item('2/2027', 1, { numeroContratacao: '2/2027', siglaArea: 'DIOP' }),
      item('3/2027', 1, { nivel: 'PDM', codigoItem: null }),
      item('4/2027', 1, { nivel: 'CLASSE', codigoItem: null, codigoPdm: null })
    ];
    const g = agruparItens(itens, [
      { uasg: '200331', numeroDfd: '1/2027', classificacao: 'MATERIAL', numeroItem: 1, comparadoPor: 'CODIGO', numeroAta: '00042/2026', uasgAta: '200330', numeroItemAta: '3', saldoDisponivel: 5 },
      { uasg: '200331', numeroDfd: '3/2027', classificacao: 'MATERIAL', numeroItem: 1, comparadoPor: 'PDM', numeroAta: '00099/2026', uasgAta: '200330', numeroItemAta: '1', saldoDisponivel: 5 }
    ]);
    const porChave = new Map(g.map((x) => [x.chave, x]));
    expect(porChave.get('ITEM:MATERIAL:25631')).toMatchObject({ contratacoes: ['1/2027', '2/2027'], areas: ['DEP', 'DIOP'], quantidade: 20, atas: ['00042/2026 (UASG 200330)'] });
    expect(porChave.get('PDM:MATERIAL:100')?.atas).toEqual([]);
    expect(porChave.has('CLASSE:MATERIAL:7510')).toBe(true);
  });
});
