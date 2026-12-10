import { describe, expect, it } from 'vitest';
import { linhaParaEntrega } from '../fiscalizacaoService';

// Réplica de json_strip_nulls do Postgres (migration 332): tira as chaves nulas dos objetos, em qualquer nível.
const tirarNulos = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(tirarNulos)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, tirarNulos(x)]))
    : v;

const base = {
  id: 'e1', contract_key: '200331-00141-2025', contrato_numero: '00141/2025', fornecedor: null, fiscal_user_id: null, fiscal_nome: null,
  fiscalizacao: 'SFC', item_key: null, item_nome: null, item_descricao: null, item_texto: 'Viatura', beneficiario_id: null,
  quantidade: 2, origem: 'EMENDA', responsavel: 'SFC', etapa: 'ORDEM', prevista: null, dias_suspensos: null, prazo_dias: null,
  carga_linha: null, programa_ativo: null, regra_recebimento: null, comissao_cobrancas: null, encerrada_em: null
};

describe('linhaParaEntrega com a lista sem campos vazios', () => {
  const casos: [string, Record<string, unknown>][] = [
    ['sem ocorrências abertas', { ...base, ocorrencias: { ultimaCobranca: null, cobrancas: null, notificacao: null, pedido: null, substituicao: null }, aviso: null }],
    ['notificação sem SEI', { ...base, ocorrencias: { ultimaCobranca: '2026-11-01', cobrancas: 2, notificacao: { em: '2026-11-02', ate: '2026-11-12', sei: null }, pedido: null, substituicao: null } }],
    ['pedido sem nova data', { ...base, ocorrencias: { ultimaCobranca: null, cobrancas: 0, notificacao: null, pedido: { em: '2026-11-03', sei: null, novaData: null }, substituicao: null } }],
    ['substituição', { ...base, ocorrencias: { ultimaCobranca: null, cobrancas: 0, notificacao: null, pedido: null, substituicao: { recusadoEm: '2026-11-04', notificadoEm: '2026-11-05', ate: '2026-11-20', motivo: 'Avaria' } } }],
    ['item cancelado sem SEI', { ...base, ocorrencias: null, aviso: { tipo: 'ITEM_CANCELADO', data: '2026-10-01', sei: null } }],
    ['item em outro contrato', { ...base, aviso: { tipo: 'OUTRO_CONTRATO', contrato: '00150/2025' } }],
    ['regra de recebimento falsa e programa inativo', { ...base, regra_recebimento: false, programa_ativo: false, comissao_cobrancas: 0 }]
  ];
  it.each(casos)('%s: o item fica igual', (_nome, linha) => {
    expect(linhaParaEntrega(tirarNulos(linha))).toStrictEqual(linhaParaEntrega(linha));
  });
});
