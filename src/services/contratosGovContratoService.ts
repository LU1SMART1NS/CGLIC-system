/**
 * Contrato avulso no Contratos.gov.br (CGLIC), pela busca pública desde 15/12/2026 (a API aberta saiu do ar em 09/12).
 *
 * A lista de contratos da UG (`/contrato/ug/{uasg}`) pesa ~3 MB e o servidor leva de 18 a 37 s para
 * respondê-la, mais que o limite do painel (12 s): na prática ela quase sempre falha, e o contrato chega
 * só com os dados do Compras.gov.br, que não trazem o id do Contratos.gov.br, a assinatura, o valor
 * inicial nem a categoria do Contratos.gov.br. Sem o id, ficam de fora fiscais, garantia e termos.
 *
 * Esta consulta traz só o contrato aberto: `/contrato/ugorigem/{uasg de origem}/numeroano/{NNNNNAAAA}`
 * responde em cerca de 0,3 s e devolve cerca de 1 KB.
 */

import type { ContractDashboardRecord } from '../types';
import { UASGS_CGLIC } from '../config/unidadesGestoras';
import { formatNumeroAnoContrato } from './api';
import { juntarComContratosGov, mapContratosGovRecord } from './contractService';
import { contratoPeloNumero } from './contratosGovPelaTransparencia';
import { contratoNoFormatoDaApi, lerPaginaDoContrato } from './contratosGovTransparenciaService';


/**
 * UASGs em que o Contratos.gov.br pode guardar o contrato, da mais provável para a menos: a de origem
 * (que o Compras.gov.br e o Contratos.gov.br informam no próprio registro), a do registro e as da CGLIC.
 */
export function uasgsCandidatasContratosGov(contract: Pick<ContractDashboardRecord, 'uasg' | 'raw'>): string[] {
  const raw = (contract.raw ?? {}) as Record<string, any>;
  const origem =
    raw.codigoUnidadeGestoraOrigemContrato ||
    raw.unidade_origem_codigo ||
    raw.contratante?.orgao_origem?.unidade_gestora_origem?.codigo;
  const todas = [origem, contract.uasg, ...UASGS_CGLIC].map((u) => String(u ?? '').trim()).filter(Boolean);
  return todas.filter((u, i) => todas.indexOf(u) === i);
}

/**
 * Contrato do Contratos.gov.br pelo número, nas UASGs candidatas, pela busca pública (a API aberta saiu do ar em
 * 09/12/2026): a busca dá o id e a página do contrato, os dados. Retorna null quando não acha ou quando há mais de
 * um com o mesmo número (não adivinha). Lança erro se a fonte falhar.
 */
export async function fetchContratoContratosGov(
  contract: Pick<ContractDashboardRecord, 'numero' | 'ano' | 'uasg' | 'raw'>
): Promise<ContractDashboardRecord | null> {
  const numeroAno = formatNumeroAnoContrato(contract.numero, contract.ano);
  if (!/^\d{9}$/.test(numeroAno)) return null;
  const c = await contratoPeloNumero(`${numeroAno.slice(0, 5)}/${numeroAno.slice(5)}`, null, uasgsCandidatasContratosGov(contract));
  return c ? mapContratosGovRecord(c, contract.uasg) : null;
}

/**
 * Junta o contrato do Contratos.gov.br ao registro de base (ver juntarComContratosGov): o Contratos.gov.br manda no
 * que informa; o resto fica com a base.
 */
export function mesclarContratosGov(base: ContractDashboardRecord, gov: ContractDashboardRecord): ContractDashboardRecord {
  return juntarComContratosGov(base, gov);
}

/**
 * Contrato pela página pública, quando o id já é conhecido. Null se a página não permite montar o registro.
 * Lança se a fonte falhar.
 */
export async function fetchContratoPelaPagina(
  contratoId: string | number,
  uasgPadrao: string
): Promise<ContractDashboardRecord | null> {
  return mapContratosGovRecord(contratoNoFormatoDaApi(await lerPaginaDoContrato(contratoId)), uasgPadrao);
}

/** Campos do contrato que mudam com os termos e que a página pública informa: os que justificam regravar. */
export function contratoMudou(base: ContractDashboardRecord, gov: ContractDashboardRecord): boolean {
  return (
    (!!gov.dataVigenciaFim && gov.dataVigenciaFim !== base.dataVigenciaFim) ||
    (!!gov.dataVigenciaInicio && gov.dataVigenciaInicio !== base.dataVigenciaInicio) ||
    (!!gov.valorGlobal && Math.abs(gov.valorGlobal - (base.valorGlobal ?? 0)) >= 0.01) ||
    (!!gov.objeto && gov.objeto !== base.objeto) ||
    (!!gov.fornecedorCnpjCpf && gov.fornecedorCnpjCpf !== base.fornecedorCnpjCpf)
  );
}
