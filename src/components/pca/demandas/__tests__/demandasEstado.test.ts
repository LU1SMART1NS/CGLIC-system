import { describe, expect, it } from 'vitest';
import { estadoDeExemplo } from '../demandasExemplo';
import {
  alterarDfd, contratacaoDoItem, criarContratacao, criarDfd, impedimentoDaReabertura, itensAConsolidar, itensSemDfd, pacoteDoDfd, reabrirDfd,
  registrarContratacao, registrarDfd, situacaoDaDemanda, situacaoDoDfd, sugestoesDeContratacao, type EstadoDemandas
} from '../demandasEstado';

const demanda = (e: EstadoDemandas, num: string) => e.demandas.find((d) => d.num === num)!;
const situacao = (e: EstadoDemandas, num: string) => situacaoDaDemanda(e, demanda(e, num));

// As regras das demandas e dos pedidos estão no banco: supabase/tests/coleta_de_demandas_regression.sql (migration 363).
describe('coleta de demandas: situação', () => {
  it('a situação da demanda aceita vem do DFD e da contratação registrados', () => {
    const e = estadoDeExemplo();
    expect(situacao(e, '202700106')).toBe('Rascunho');
    expect(situacao(e, '202700112')).toBe('Com o Requisitante');
    expect(situacao(e, '202700105')).toBe('Devolvida para ajuste');
    expect(situacao(e, '202700110')).toBe('Aceita');
    expect(situacao(e, '202700104')).toBe('Lançada no DFD');
    expect(situacao(e, '202700103')).toBe('Em contratação');
  });
});

describe('coleta de demandas: DFDs e contratações', () => {
  it('item sem código, ou com pedido pendente, espera fora do DFD', () => {
    const e = estadoDeExemplo();
    const aceitas = { ...e, demandas: e.demandas.map((d) => (['202700106', '202700112'].includes(d.num) ? { ...d, situacao: 'Aceita' as const } : d)) };
    const r = itensSemDfd(aceitas, 'DFNSP');
    expect(r.esperando.map((x) => x.item.id)).toEqual(expect.arrayContaining(['r1', 'i6']));
    expect(r.prontos.map((x) => x.item.id)).toEqual(expect.arrayContaining(['i1', 'i5']));
    expect(r.prontos.every((x) => x.item.codigo)).toBe(true);
  });

  it('soma por código, com média ponderada e numeração própria de serviço', () => {
    const r = criarDfd(estadoDeExemplo(), 'DFNSP', ['i1', 'i3', 'i2', 'i7']);
    const p = pacoteDoDfd(r.estado, r.estado.dfds.at(-1)!);
    expect(p.map((l) => [l.tipo, l.numero, l.codigo, l.quantidade])).toEqual([['Material', '1', '483232', 5], ['Material', '2', '249209', 10], ['Serviço', '1', '2704', 3]]);
    expect(p[0].media).toBe(252000);
    expect(p[0].origens).toEqual(['202700110', '202700111']);
  });

  it('registrar o DFD leva os itens à consolidação e, com a contratação, à Coordenação', () => {
    const c = criarDfd(estadoDeExemplo(), 'DFNSP', ['i1', 'i2', 'i7']);
    expect(registrarDfd(c.estado, c.id).erro).toBeTruthy();
    expect(registrarDfd(alterarDfd(c.estado, c.id, { numero: '140/2027' }), c.id).erro).toContain('já está');
    const reg = registrarDfd(alterarDfd(c.estado, c.id, { numero: '147/2027' }), c.id);
    expect(reg.erro).toBeUndefined();
    expect(situacao(reg.estado, '202700110')).toBe('Lançada no DFD');
    expect(itensAConsolidar(reg.estado).some((i) => i.id === 'i1')).toBe(true);
    const con = criarContratacao(reg.estado, ['i1']);
    expect(contratacaoDoItem(con.estado, 'i1')?.id).toBe(con.id);
    expect(situacao(con.estado, '202700110')).toBe('Lançada no DFD');
    const numerada = { ...con.estado, contratacoes: con.estado.contratacoes.map((x) => (x.id === con.id ? { ...x, numero: '23/2028' } : x)) };
    expect(situacao(registrarContratacao(numerada, con.id).estado, '202700110')).toBe('Em contratação');
  });

  it('o DFD só reabre antes da publicação e fora de contratação', () => {
    const e = estadoDeExemplo();
    const [a, b] = e.dfds;
    expect([situacaoDoDfd(e, a), situacaoDoDfd(e, b)]).toEqual(['Diferente na carga', 'Confirmado pela carga']);
    expect(impedimentoDaReabertura(e, a)).toBe('');
    expect(impedimentoDaReabertura(e, b)).toContain('contratação');
    expect(situacaoDoDfd(reabrirDfd(e, a.id), reabrirDfd(e, a.id).dfds[0])).toBe('Reaberto');
    expect(reabrirDfd({ ...e, pcaPublicado: true }, a.id).dfds[0].registrado).toBe(true);
  });

  it('sugere juntar o item pedido por várias Diretorias ou finalidades', () => {
    const s = sugestoesDeContratacao(estadoDeExemplo());
    expect(s.map((x) => x.pdm)).toEqual(['Rádio transceptor', 'Veículo Pick-up', 'Colete à prova de tiro']);
    expect(s[2].motivo).toContain('DFNSP e DSUSP (50 UN)');
  });
});
