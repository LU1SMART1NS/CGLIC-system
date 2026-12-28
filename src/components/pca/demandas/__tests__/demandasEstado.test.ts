import { describe, expect, it } from 'vitest';
import { estadoDeExemplo } from '../demandasExemplo';
import { CATALOGO_DEMANDAS } from '../catalogoDemandas';
import { GRUPOS_INICIAIS, INSTITUICOES_INICIAIS, ITENS_DA_TABELA } from '../finalidadesIniciais';
import {
  aceitarDemanda, alterarDemanda, alterarDfd, buscarNoCatalogo, contratacaoDoItem, criarContratacao, criarDemanda, criarDfd, decidirPedido, devolverDemanda, enviarDemanda, impedimentoDaReabertura,
  impedimentosDoEnvio, incluirItem, itensAConsolidar, itensSemDfd, levarItens, mudarItemDoGrupo, pacoteDoDfd, reabrirDfd, registrarContratacao, registrarDfd, removerItem, situacaoDaDemanda, situacaoDoDfd,
  sugestoesDeContratacao, type EstadoDemandas
} from '../demandasEstado';

const demanda = (e: EstadoDemandas, num: string) => e.demandas.find((d) => d.num === num)!;
const situacao = (e: EstadoDemandas, num: string) => situacaoDaDemanda(e, demanda(e, num));

describe('coleta de demandas: situação e edição', () => {
  it('a situação da demanda aceita vem do DFD e da contratação registrados', () => {
    const e = estadoDeExemplo();
    expect(situacao(e, '202700106')).toBe('Rascunho');
    expect(situacao(e, '202700112')).toBe('Com o ponto focal');
    expect(situacao(e, '202700105')).toBe('Devolvida para ajuste');
    expect(situacao(e, '202700110')).toBe('Aceita');
    expect(situacao(e, '202700104')).toBe('Lançada no DFD');
    expect(situacao(e, '202700103')).toBe('Em contratação');
  });

  it('só muda a demanda que está com a Coordenação', () => {
    const e = estadoDeExemplo();
    expect(demanda(alterarDemanda(e, '202700110', { justificativa: 'x' }), '202700110').justificativa).toBe('Justificativa de exemplo.');
    expect(removerItem(e, '202700110', 'i1')).toBe(e);
    expect(demanda(alterarDemanda(e, '202700105', { justificativa: 'x' }), '202700105').justificativa).toBe('x');
  });

  it('não envia incompleta nem sem ponto focal; devolver exige motivo', () => {
    let e = estadoDeExemplo();
    const r = criarDemanda(e, 'DFNSP', 'Coordenação de Logística');
    expect(r.num).toBe('202700125');
    expect(impedimentosDoEnvio(r.estado, demanda(r.estado, r.num))).toHaveLength(3);
    expect(situacao(enviarDemanda(r.estado, r.num), r.num)).toBe('Rascunho');
    e = alterarDemanda(e, '202700118', { justificativa: 'x' });
    expect(impedimentosDoEnvio(e, demanda(e, '202700118')).join()).toContain('ponto focal');
    expect(devolverDemanda(e, '202700112', '  ')).toBe(e);
    expect(situacao(devolverDemanda(e, '202700112', 'Rever'), '202700112')).toBe('Devolvida para ajuste');
    expect(situacao(enviarDemanda(e, '202700105'), '202700105')).toBe('Com o ponto focal');
  });
});

describe('coleta de demandas: pedidos à CGLIC', () => {
  const item = { tipo: 'Material' as const, pdm: 'Notebook', area: 'PM', finalidade: 'Outra: x', codigo: '451899', descricao: 'd', quantidade: 1, valorUnitario: 0, mes: '2028-06', prioridade: 'Média' as const, adaptacoes: [] };

  it('o item fora da orientação gera pedido, e removê-lo cancela o pedido pendente', () => {
    const e = incluirItem(estadoDeExemplo(), '202700106', item, { tipo: 'Item na tabela', item: 'Notebook', catalogo: '', pedido: '', uso: 'x', campos: [] });
    const novo = demanda(e, '202700106').itens.at(-1)!;
    expect(novo.pedido).toBe('202700009-PED');
    const depois = removerItem(e, '202700106', novo.id);
    expect(depois.pedidos.at(-1)?.situacao).toBe('Cancelado');
    expect(removerItem(e, '202700106', 'r2').pedidos.find((p) => p.num === '202700008-PED')?.situacao).toBe('Recusado');
  });

  it('recusar exige resposta; aprovar código exige o código, que vai para o item', () => {
    const e = estadoDeExemplo();
    expect(decidirPedido(e, '202700005-PED', false, '').erro).toBeTruthy();
    expect(decidirPedido(e, '202700005-PED', true, '').erro).toBeTruthy();
    const r = decidirPedido(e, '202700005-PED', true, '', '123456');
    expect(r.erro).toBeUndefined();
    expect(demanda(r.estado, '202700106').itens[0].codigo).toBe('123456');
    expect(decidirPedido(e, '202700002-PED', true, '').estado.pedidos[1].situacao).toBe('Aprovado');
  });
});

describe('coleta de demandas: recusa do pedido (decisão 35)', () => {
  const PED = '202700002-PED';

  it('devolve a demanda à Coordenação, que só reenvia depois de trocar ou retirar o item', () => {
    let e = decidirPedido(estadoDeExemplo(), PED, false, 'Use a finalidade já orientada').estado;
    expect(situacao(e, '202700112')).toBe('Devolvida para ajuste');
    expect(demanda(e, '202700112').ajuste).toContain('Use a finalidade já orientada. Troque ou retire');
    expect(impedimentosDoEnvio(e, demanda(e, '202700112')).join()).toContain('recusou: Veículo Pick-up');
    expect(situacao(enviarDemanda(e, '202700112'), '202700112')).toBe('Devolvida para ajuste');
    e = enviarDemanda(removerItem(e, '202700112', 'i6'), '202700112');
    expect(situacao(e, '202700112')).toBe('Com o ponto focal');
    expect(e.pedidos.find((p) => p.num === PED)?.situacao).toBe('Recusado');
  });

  it('o item com pedido pendente espera fora do DFD; o que já está em DFD não sai da demanda devolvida', () => {
    const aceita = aceitarDemanda(estadoDeExemplo(), '202700112');
    expect(itensSemDfd(aceita, 'DFNSP').esperando.map((x) => x.item.id)).toEqual(['i6']);
    const comDfd = decidirPedido(criarDfd(aceita, 'DFNSP', ['i5']).estado, PED, false, 'Não').estado;
    expect(situacao(comDfd, '202700112')).toBe('Devolvida para ajuste');
    expect(removerItem(comDfd, '202700112', 'i5')).toBe(comDfd);
    expect(demanda(removerItem(comDfd, '202700112', 'i6'), '202700112').itens.map((i) => i.id)).toEqual(['i5']);
  });

  it('o rascunho continua rascunho; a devolvida soma o motivo', () => {
    const e = decidirPedido(estadoDeExemplo(), '202700005-PED', false, 'Não').estado;
    expect(situacao(e, '202700106')).toBe('Rascunho');
    expect(demanda(e, '202700106').historico.at(-1)).toContain('recusado');
    const dev = decidirPedido(devolverDemanda(estadoDeExemplo(), '202700112', 'Rever.'), PED, false, 'Não').estado;
    expect(demanda(dev, '202700112').ajuste).toMatch(/^Rever\. A CGLIC recusou/);
  });
});

describe('coleta de demandas: DFDs e contratações', () => {
  it('item sem código não entra no DFD', () => {
    let e = removerItem(estadoDeExemplo(), '202700106', 'r2');
    e = enviarDemanda(alterarDemanda(e, '202700106', { justificativa: 'x', porta: 'item' }), '202700106');
    e = aceitarDemanda(e, '202700106');
    const r = itensSemDfd(e, 'DFNSP');
    expect(r.esperando.map((x) => x.item.id)).toEqual(['r1']);
    expect(r.prontos.map((x) => x.item.id)).toEqual(['i1', 'i2', 'i7', 'i3', 'i4']);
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

describe('coleta de demandas: finalidades e busca', () => {
  it('mover tira da origem; incluir também mantém nas duas; qualquer mudança volta a revisar', () => {
    const e = { ...estadoDeExemplo(), grupos: GRUPOS_INICIAIS.map((g) => ({ ...g, ok: true })) };
    const [de, para] = [e.grupos[0], e.grupos[6]];
    const id = de.itens[0].id;
    const movido = levarItens(e, [`${de.id}|${id}`], para.id, true);
    expect(movido.grupos[0].itens.some((i) => i.id === id)).toBe(false);
    expect(movido.grupos[6].itens.some((i) => i.id === id)).toBe(true);
    expect([movido.grupos[0].ok, movido.grupos[6].ok, movido.grupos[1].ok]).toEqual([false, false, true]);
    expect(levarItens(e, [`${de.id}|${id}`], para.id, false).grupos[0].itens.some((i) => i.id === id)).toBe(true);
    expect(mudarItemDoGrupo(e, de.id, id, () => ({ inst: [] })).grupos[0].ok).toBe(false);
  });

  it('os dados iniciais são coerentes', () => {
    const insts = new Set(INSTITUICOES_INICIAIS.map((i) => i.id));
    for (const g of GRUPOS_INICIAIS) for (const i of g.itens) {
      expect(ITENS_DA_TABELA[i.id]).toBeDefined();
      expect(i.inst.every((x) => insts.has(x))).toBe(true);
      expect(Boolean(ITENS_DA_TABELA[i.id].codigo) || i.papel === 'Código em avaliação').toBe(true);
    }
    for (const p of CATALOGO_DEMANDAS) for (const a of p.areas) for (const f of a.finalidades) {
      expect(p.codigos.some(([c]) => c === p.finalidades[f].indicado)).toBe(true);
    }
  });

  it('entende a palavra comum', () => {
    expect(buscarNoCatalogo('Caminhonete').map((p) => p.id)).toEqual(['pick']);
    expect(buscarNoCatalogo('rádio').map((p) => p.id)).toEqual(['radio', 'radio2']);
    expect(buscarNoCatalogo('zzz')).toEqual([]);
  });
});
