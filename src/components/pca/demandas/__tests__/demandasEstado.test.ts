import { describe, expect, it } from 'vitest';
import { estadoDeExemplo } from '../demandasExemplo';
import {
  contratacaoDoItem, criarContratacao, finalidadeEscrita, itensAConsolidar, itensSemDfd, justificativaPadrao, pacoteDoDfd, registrarContratacao, situacaoDaDemanda, situacaoDoDfd,
  sugestoesDeContratacao, type ItemDemanda
} from '../demandasEstado';

const item = (id: string, codigo: string, extra: Partial<ItemDemanda> = {}): ItemDemanda => ({
  id, tipo: 'Material', pdm: 'Pistola', area: 'PM', finalidade: 'Patrulha', codigo, descricao: 'Pistola', quantidade: 2, valorUnitario: 100, mes: '2028-06', prioridade: 'Média', adaptacoes: [], ...extra
});
const demanda = (num: string, itens: ItemDemanda[], situacao: 'Aceita' | 'Enviada' = 'Aceita') => ({ num, coord: 'Coordenação um', justificativa: `Porque ${num}`, situacao, itens });

// As regras das demandas, dos pedidos e dos DFDs estão no banco: supabase/tests/coleta_de_demandas_regression.sql e dfds_da_coleta_regression.sql.
describe('DFDs da coleta', () => {
  it('sem código, ou com pedido que a CGLIC não aprovou, o item espera fora do DFD', () => {
    const r = itensSemDfd([
      demanda('1', [item('a', '111'), item('b', ''), item('c', '222', { pedidoSituacao: 'Pendente' }), item('d', '333', { pedidoSituacao: 'Aprovado' }), item('e', '444', { dfd: 'x' }), item('g', '555', { pedidoSituacao: 'Recusado' })]),
      demanda('2', [item('f', '111')], 'Enviada')
    ]);
    expect(r.prontos.map((x) => x.item.id)).toEqual(['a', 'd']);
    expect(r.esperando.map((x) => x.item.id)).toEqual(['b', 'c', 'g']);
  });

  it('soma por código, com média ponderada, divisão por finalidade e numeração própria de serviço', () => {
    const d1 = demanda('1', [item('a', '111'), item('s', '27', { tipo: 'Serviço' })]);
    const d2 = demanda('2', [item('b', '111', { quantidade: 6, valorUnitario: 200, finalidade: 'Treino' }), item('c', '222')]);
    const itens = [d1, d2].flatMap((x) => x.itens.map((i) => ({ item: i, demanda: x })));
    const p = pacoteDoDfd(itens, { 'Material|222': '9' });
    expect(p.map((l) => [l.tipo, l.numero, l.codigo, l.quantidade, l.media])).toEqual([['Material', '1', '111', 8, 175], ['Material', '9', '222', 2, 100], ['Serviço', '1', '27', 2, 100]]);
    expect(p[0].porFinalidade).toEqual([['Patrulha', 2], ['Treino', 6]]);
    expect(p[0].origens).toEqual(['1', '2']);
    expect(justificativaPadrao(itens)).toBe('Demanda 1: Porque 1\nDemanda 2: Porque 2');
  });

  it('a demanda só aparece como lançada quando todos os itens têm nº de DFD', () => {
    const lancado = item('a', '111', { dfd: 'x', dfdNumero: '147/2027' });
    expect(situacaoDaDemanda(demanda('1', [lancado, item('b', '222', { dfd: 'y' })]))).toBe('Aceita');
    expect(situacaoDaDemanda(demanda('1', [lancado]))).toBe('Lançada no DFD');
    expect(situacaoDaDemanda(demanda('1', [lancado], 'Enviada'))).toBe('Com o Requisitante');
    expect([situacaoDoDfd({ registrado: false, reaberto: false }), situacaoDoDfd({ registrado: false, reaberto: true }), situacaoDoDfd({ registrado: true, reaberto: false })]).toEqual(['A lançar', 'Reaberto', 'Lançado no PGC']);
  });
});

describe('contratações (protótipo)', () => {
  it('o item de DFD lançado vai para a consolidação e entra em uma contratação só', () => {
    const e = estadoDeExemplo();
    expect(itensAConsolidar(e).some((i) => i.id === 'e1')).toBe(true);
    const con = criarContratacao(e, ['e1']);
    expect(contratacaoDoItem(con.estado, 'e1')?.id).toBe(con.id);
    expect(itensAConsolidar(con.estado).some((i) => i.id === 'e1')).toBe(false);
    expect(registrarContratacao(con.estado, con.id).erro).toBeTruthy();
  });

  it('sugere juntar o item pedido por várias Diretorias ou finalidades', () => {
    const s = sugestoesDeContratacao(estadoDeExemplo());
    expect(s.map((x) => x.pdm)).toEqual(['Rádio transceptor', 'Veículo Pick-up', 'Colete à prova de tiro']);
    expect(s[2].motivo).toContain('DFNSP e DSUSP (50 UN)');
  });
});

it('mostra a finalidade como a unidade escreveu, sem o "Outra:"', () => {
  expect([finalidadeEscrita('Outra: Atividades Desportivas'), finalidadeEscrita('Patrulhamento')]).toEqual(['Atividades Desportivas', 'Patrulhamento']);
});
