import { describe, expect, it } from 'vitest';
import type { ItemDoDfd } from '../../services/pcaService';
import { consolidar, type ContratacaoDoPca } from '../pcaConsolidacao';
import {
  faseNoPgc,
  montarExecucao,
  resumirExecucao,
  situacaoCalculada,
  situacaoDaCompra,
  textoDoRelatorioDeRiscos,
  type AjusteDaExecucao,
  type CompraDaUasg,
  type VinculoDaContratacao
} from '../pcaExecucao';

const item = (numeroContratacao: string, extra: Partial<ItemDoDfd> = {}): ItemDoDfd => ({
  uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL', numeroItem: 1, anoPca: 2026, area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP',
  prioridade: 'Alto', dataConclusaoDfd: '2026-03-15', numeroContratacao, tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: 'Escritório', codigoPdm: '100', nomePdm: 'Caneta', codigoItem: '25631',
  descricao: 'Caneta azul', unidade: 'UN', valorUnitario: 10, quantidade: 10, valorTotal: 100, nivel: 'ITEM', carregadoEm: '2026-12-01T12:00:00Z', ...extra
});
const contr = (numero: string, extra: Partial<ContratacaoDoPca> = {}): ContratacaoDoPca => ({
  uasg: '200331', numero, anoPca: 2026, titulo: `Contratação ${numero}`, status: 'Aprovada', situacaoExecucao: null,
  categoria: 'BENS', inicio: '2026-07-01', conclusao: '2026-12-31', prazoDias: 183, ...extra
});
const vinculo = (numero: string): VinculoDaContratacao => ({
  id: 1, uasg: '200331', numero, tipo: 'CONTRATO', referencia: 'k', numeroInstrumento: '00010/2026', uasgInstrumento: '200331',
  objeto: 'Canetas', fornecedor: 'Fornecedor', vigenciaFim: '2027-12-31', valor: 100, faturado: 0, encontrado: true,
  vinculadoPorNome: 'Gestora', vinculadoEm: '2026-12-14T12:00:00Z'
});
const ajuste = (numero: string, situacao: AjusteDaExecucao['situacao'], motivo: string): AjusteDaExecucao => ({
  uasg: '200331', numero, situacao, motivo, definidoPorNome: 'Gestora', definidoEm: '2026-12-14T12:00:00Z'
});

describe('fase no PGC', () => {
  it('agrupa as situações medidas no CSV', () => {
    expect(faseNoPgc(null)).toBe('NAO_INICIADA');
    expect(faseNoPgc('  ')).toBe('NAO_INICIADA');
    expect(faseNoPgc('Edição')).toBe('INTERNA');
    expect(faseNoPgc('Preparação')).toBe('INTERNA');
    expect(faseNoPgc('Em Alteração')).toBe('INTERNA');
    expect(faseNoPgc('Em Intenção de Registro de Preços')).toBe('EXTERNA');
    expect(faseNoPgc('Divulgada')).toBe('EXTERNA');
    expect(faseNoPgc('Fase Externa')).toBe('EXTERNA');
    expect(faseNoPgc('Encerrada')).toBe('ENCERRADA');
    expect(faseNoPgc('Suspensa')).toBe('OUTRA');
  });
});

describe('situação calculada', () => {
  const c = (conclusao: string | null, situacaoExecucao: string | null = null) => ({ anoPca: 2026, conclusao, situacaoExecucao });

  it('encerrada no PGC ou ligada a ata/contrato é concluída, mesmo vencida', () => {
    expect(situacaoCalculada(c('2026-03-01', 'Encerrada'), false, '2026-12-14').situacao).toBe('CONCLUIDA');
    expect(situacaoCalculada(c('2026-03-01'), true, '2026-12-14').situacao).toBe('CONCLUIDA');
  });

  it('passou da conclusão sem encerrar é vencida, com a data e a fase no motivo', () => {
    const r = situacaoCalculada(c('2026-10-31', 'Preparação'), false, '2026-12-14');
    expect(r.situacao).toBe('VENCIDA');
    expect(r.motivo).toBe('A conclusão prevista em 31/10/2026 já passou e a contratação está em "Preparação" no PGC.');
  });

  it('em até 60 dias da conclusão e ainda na fase interna ou não iniciada é em risco; na fase externa, em dia', () => {
    expect(situacaoCalculada(c('2026-12-31'), false, '2026-12-14')).toEqual({
      situacao: 'EM_RISCO',
      motivo: 'A conclusão está prevista para 31/12/2026, em 17 dias, e a contratação ainda não foi iniciada no PGC.'
    });
    expect(situacaoCalculada(c('2026-12-31', 'Edição'), false, '2026-11-01').situacao).toBe('EM_RISCO');
    expect(situacaoCalculada(c('2026-12-31', 'Edição'), false, '2026-10-31').situacao).toBe('EM_DIA');
    expect(situacaoCalculada(c('2026-12-31', 'Fase Externa'), false, '2026-12-14').situacao).toBe('EM_DIA');
    // No próprio dia da conclusão ainda não venceu.
    expect(situacaoCalculada(c('2026-12-14', 'Divulgada'), false, '2026-12-14').situacao).toBe('EM_DIA');
  });

  it('terminado o ano, o que não concluiu é não realizada; sem data no PGC fica em dia', () => {
    expect(situacaoCalculada(c('2026-12-31', 'Fase Externa'), false, '2027-01-02').situacao).toBe('NAO_REALIZADA');
    expect(situacaoCalculada(c(null), false, '2026-06-01')).toEqual({ situacao: 'EM_DIA', motivo: 'Sem data de conclusão no PGC.' });
  });
});

describe('montar a execução', () => {
  const contratacoes = [
    contr('1/2026', { situacaoExecucao: 'Preparação', conclusao: '2026-10-31' }),
    contr('2/2026'),
    contr('3/2026', { situacaoExecucao: 'Fase Externa' }),
    contr('4/2026', { conclusao: '2026-05-01' }),
    contr('5/2026', { status: 'Devolvida' })
  ];
  const itens = [
    item('1/2026', { valorTotal: 1000 }),
    item('2/2026', { valorTotal: 200, codigoItem: '999' }),
    item('3/2026', { valorTotal: 300 }),
    item('4/2026', { valorTotal: 400 })
  ];
  const linhas = consolidar(contratacoes, itens, [], 65492.11);
  const seguinte = [item('8/2027', { anoPca: 2027, codigoItem: '25631' }), item('9/2027', { anoPca: 2027, codigoItem: '25631', classificacao: 'SERVICO' })];
  const exec = montarExecucao(linhas, [ajuste('2/2026', 'NAO_REALIZADA', 'Sem orçamento no exercício')], [vinculo('4/2026')], seguinte, itens, '2026-12-14');
  const por = (n: string) => exec.find((e) => e.linha.contratacao.numero === n)!;

  it('tira a devolvida, calcula cada uma e aplica o ajuste com o motivo da gestora', () => {
    expect(exec.map((e) => e.linha.contratacao.numero)).toEqual(['1/2026', '2/2026', '3/2026', '4/2026']);
    expect(por('1/2026').situacao).toBe('VENCIDA');
    expect(por('2/2026')).toMatchObject({ calculada: 'EM_RISCO', situacao: 'NAO_REALIZADA', motivo: 'Sem orçamento no exercício' });
    expect(por('3/2026').situacao).toBe('EM_DIA');
    expect(por('4/2026')).toMatchObject({ situacao: 'CONCLUIDA', vinculos: [expect.objectContaining({ numeroInstrumento: '00010/2026' })] });
  });

  it('acha no PCA seguinte a contratação com item do mesmo código e da mesma classificação', () => {
    expect(por('1/2026').noPcaSeguinte).toEqual(['8/2027']);
    expect(por('2/2026').noPcaSeguinte).toEqual([]);
  });

  it('resume por situação, com o valor', () => {
    const r = resumirExecucao(exec);
    expect(r.total).toBe(4);
    expect(r.contagem).toEqual({ CONCLUIDA: 1, EM_DIA: 1, EM_RISCO: 0, VENCIDA: 1, NAO_REALIZADA: 1 });
    expect(r.valor.VENCIDA).toBe(1000);
    expect(r.valorTotal).toBe(1900);
  });

  it('relatório: resumo, em risco e vencidas com motivo, e não realizadas com o PCA seguinte', () => {
    const t = textoDoRelatorioDeRiscos({ ano: 2026, uasg: '200331', hoje: '2026-12-14', posicaoPgc: '2026-12-11', linhas: exec, pcaSeguinteCarregado: true });
    expect(t).toContain('RELATÓRIO DE RISCOS DO PLANO DE CONTRATAÇÕES ANUAL 2026 – UASG 200331');
    expect(t).toContain('Data: 14/12/2026. Fases das contratações conforme o PGC em 11/12/2026.');
    expect(t).toContain('Resumo: 4 contratações');
    expect(t).toContain('CONTRATAÇÕES EM RISCO DE NÃO CONCLUSÃO NO EXERCÍCIO (1)');
    expect(t).toContain('1. Contratação 1/2026 – Contratação 1/2026');
    expect(t).toContain('   Vencida · Conclusão prevista: 31/10/2026 · Situação no PGC: Preparação');
    expect(t).toContain('Motivo: A conclusão prevista em 31/10/2026 já passou');
    expect(t).toContain('CONTRATAÇÕES NÃO REALIZADAS (art. 19, § 3º) (1)');
    expect(t).toContain('Motivo: Sem orçamento no exercício');
    expect(t).toContain('No PCA 2027: nenhum item de mesmo código encontrado.');
    expect(t).not.toContain('ainda não carregado');
  });

  it('relatório sem riscos diz que não há, e sem não realizadas não traz a seção', () => {
    const t = textoDoRelatorioDeRiscos({ ano: 2026, uasg: '200331', hoje: '2026-12-14', posicaoPgc: null, linhas: [por('3/2026')], pcaSeguinteCarregado: false });
    expect(t).toContain('Não há contratações em risco de não conclusão no exercício.');
    expect(t).not.toContain('NÃO REALIZADAS');
    expect(t).not.toContain('Fases das contratações');
  });
});

describe('compras da UASG (entrega 6b, Q11)', () => {
  const compra = (id: string, extra: Partial<CompraDaUasg> = {}): CompraDaUasg => ({
    idCompra: id, uasg: '200331', ano: 2026, numeroCompra: '90012', anoCompra: 2026, modalidade: 'Pregão - Eletrônico', amparoLegal: 'Lei 14.133/2021, Art. 28, I',
    processo: '08020.000001/2026-01', objeto: 'Canetas', srp: true, valorEstimado: 1000, valorHomologado: null, existeResultado: false,
    situacao: 'Divulgada no PNCP', publicadaEm: '2026-05-10', excluida: false, ligacao: null, ...extra
  });
  const ligada = (numero: string, extra: Partial<CompraDaUasg> = {}) =>
    compra(`c-${numero}`, { ligacao: { numeroContratacao: numero, foraDoPca: false, justificativa: null, definidoPorNome: 'Gestora', definidoEm: '2026-12-14T12:00:00Z' }, ...extra });
  const c = (conclusao: string | null, situacaoExecucao: string | null = null) => ({ anoPca: 2026, conclusao, situacaoExecucao });

  it('compra ligada com resultado conclui; só publicada tira do risco da fase interna, mas não da vencida', () => {
    expect(situacaoCalculada(c('2026-10-31', 'Preparação'), false, '2026-12-14', [ligada('1/2026', { existeResultado: true })]))
      .toEqual({ situacao: 'CONCLUIDA', motivo: 'Pregão - Eletrônico nº 90012/2026 com resultado no PNCP.' });
    expect(situacaoCalculada(c('2026-12-31', 'Preparação'), false, '2026-12-14').situacao).toBe('EM_RISCO');
    const publicada = situacaoCalculada(c('2026-12-31', 'Preparação'), false, '2026-12-14', [ligada('1/2026')]);
    expect(publicada).toEqual({ situacao: 'EM_DIA', motivo: 'Conclusão prevista para 31/12/2026. Compra publicada: Pregão - Eletrônico nº 90012/2026.' });
    expect(situacaoCalculada(c('2026-10-31'), false, '2026-12-14', [ligada('1/2026')]).motivo)
      .toBe('A conclusão prevista em 31/10/2026 já passou e a contratação tem compra publicada (Pregão - Eletrônico nº 90012/2026), ainda sem resultado.');
  });

  it('montarExecucao usa só a compra ligada e não excluída, e a fase passa a externa', () => {
    const linhas = consolidar([contr('1/2026', { situacaoExecucao: 'Preparação' }), contr('2/2026'), contr('3/2026')], [item('1/2026'), item('2/2026'), item('3/2026')], [], 65492.11);
    const compras = [
      ligada('1/2026', { existeResultado: true }),
      ligada('2/2026', { excluida: true, existeResultado: true }),
      compra('solta'),
      compra('fora', { ligacao: { numeroContratacao: null, foraDoPca: true, justificativa: 'Emergência', definidoPorNome: 'Gestora', definidoEm: '2026-12-14T12:00:00Z' } })
    ];
    const exec = montarExecucao(linhas, [], [], [], [], '2026-12-14', compras);
    const por = (n: string) => exec.find((e) => e.linha.contratacao.numero === n)!;
    expect(por('1/2026')).toMatchObject({ situacao: 'CONCLUIDA', fase: 'EXTERNA' });
    expect(por('1/2026').compras.map((k) => k.idCompra)).toEqual(['c-1/2026']);
    expect(por('2/2026').compras).toEqual([]);
    expect(situacaoDaCompra(compras[2])).toBe('SEM_LIGACAO');
    expect(situacaoDaCompra(compras[3])).toBe('FORA_DO_PCA');
  });

  it('o relatório lista as fora do PCA, com justificativa, e as compras ainda sem ligação', () => {
    const linhas = consolidar([contr('1/2026')], [item('1/2026')], [], 65492.11);
    const exec = montarExecucao(linhas, [], [], [], [], '2026-12-14');
    const compras = [
      compra('solta', { numeroCompra: '5', modalidade: 'Dispensa', amparoLegal: null }),
      compra('fora', { numeroCompra: '7', modalidade: 'Inexigibilidade', ligacao: { numeroContratacao: null, foraDoPca: true, justificativa: 'Emergência do art. 75, VIII', definidoPorNome: 'Gestora', definidoEm: '2026-12-14T12:00:00Z' } }),
      compra('apagada', { excluida: true })
    ];
    const t = textoDoRelatorioDeRiscos({ ano: 2026, uasg: '200331', hoje: '2026-12-14', posicaoPgc: null, linhas: exec, pcaSeguinteCarregado: false, compras });
    expect(t).toContain('CONTRATAÇÕES FORA DO PCA (1)\n\n1. Inexigibilidade nº 7/2026 – Processo 08020.000001/2026-01');
    expect(t).toContain('   Justificativa: Emergência do art. 75, VIII');
    expect(t).toContain('COMPRAS PUBLICADAS EM 2026 AINDA NÃO LIGADAS AO PCA (1)\n\n1. Dispensa nº 5/2026');
    expect(t).not.toContain('apagada');
    const semSecao = textoDoRelatorioDeRiscos({ ano: 2026, uasg: '200331', hoje: '2026-12-14', posicaoPgc: null, linhas: exec, pcaSeguinteCarregado: false });
    expect(semSecao).not.toContain('FORA DO PCA');
  });
});
