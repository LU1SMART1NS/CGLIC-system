import React from 'react';
import { Package, FileText, Coins, AlertTriangle } from 'lucide-react';
import { SALDO_RULES, VIGENCIA_RULES } from '../../config/alertRules';
import { formatCurrency } from '../../utils/format';
import { PainelCartao, PainelCartoes, type PainelCartaoLinha } from './PainelCartao';

export interface GestaoInstrumentosCounts {
  // Card 1 — ARP
  totalAtas: number;
  itensCriticosArp: number;
  itensProximosLimiteArp: number;
  // Card 2 — Contratos
  contratosAtivos: number;
  contratosEmAtencao60a90d: number;
  contratosEmProrrogacao: number;
  contratosAVencer30d: number;
  // Card 3 — Valor Global
  valorVigenteTotal: number;
  totalEmpenhado: number;
  // Card 4 — Alertas
  criticalCount: number;
  totalAlertasAtivos: number;
  urgenteCount: number;
  atencaoCount: number;
}

export type GestaoInstrumentosCardId = 'ARP' | 'CONTRATOS' | 'VALOR' | 'ALERTAS';

interface GestaoInstrumentosSummaryCardsProps {
  counts: GestaoInstrumentosCounts;
  activeCard: GestaoInstrumentosCardId | null;
  onSelectCard: (card: GestaoInstrumentosCardId) => void;
  /** Gestor de Saldo: card de Atas e card de alertas contando só os avisos de saldo; contratos e valor ficam fora. */
  saldosOnly?: boolean;
  /** Gestor de atas e contratos: o saldo dos itens é do gestor de saldo; o card de Atas fica sem as linhas de saldo. */
  semSaldoDosItens?: boolean;
  /** Painel ainda lendo: os números aparecem como "…" em vez de 0. */
  carregando?: boolean;
  /** A fonte "saldo dos itens" não carregou: as linhas de saldo dizem "não carregou" em vez de 0. */
  saldoNaoCarregou?: boolean;
}

/** Texto no lugar do número quando a leitura do saldo falhou. */
export const NAO_CARREGOU = 'não carregou';
const CARREGANDO = '…';

function formatPercent(part: number, total: number): string {
  if (!total) return '0,0%';
  return `${((part / total) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** Valor em vermelho/âmbar só quando há o que olhar. */
const seHouver = (n: number, tom: 'danger' | 'warning'): PainelCartaoLinha['tom'] => (n > 0 ? tom : undefined);

/** Os quatro cartões do Início (Atas, Contratos, Valor, Alertas), cada um com a peça comum PainelCartao. */
export const GestaoInstrumentosSummaryCards: React.FC<GestaoInstrumentosSummaryCardsProps> = ({
  counts,
  activeCard,
  onSelectCard,
  saldosOnly = false,
  semSaldoDosItens = false,
  carregando = false,
  saldoNaoCarregou = false
}) => {
  const saldoDisponivel = counts.valorVigenteTotal - counts.totalEmpenhado;
  // Carregando: "…"; saldo que falhou: "não carregou" (nunca 0). `n` é o número já pronto para mostrar.
  const mostrar = (n: React.ReactNode): React.ReactNode => (carregando ? CARREGANDO : n);
  const doSaldo = (n: React.ReactNode): React.ReactNode => (carregando ? CARREGANDO : saldoNaoCarregou ? NAO_CARREGOU : n);
  const tomDoSaldo = (n: number, tom: 'danger' | 'warning') => (carregando || saldoNaoCarregou ? undefined : seHouver(n, tom));
  const tom = (n: number, t: 'danger' | 'warning') => (carregando ? undefined : seHouver(n, t));
  // Gestor de Saldo: o cartão de alertas só conta avisos de saldo.
  const doAlerta = saldosOnly ? doSaldo : mostrar;
  const tomDoAlerta = saldosOnly ? tomDoSaldo : tom;
  const alertasNaoCarregaram = saldosOnly && saldoNaoCarregou && !carregando;

  return (
    <PainelCartoes>
      <PainelCartao
        rotulo="Atas de Registro de Preço (ARP)"
        icone={<Package size={16} />}
        tom="primary"
        valor={mostrar(counts.totalAtas)}
        unidade="geridas"
        ativo={activeCard === 'ARP'}
        onClick={() => onSelectCard('ARP')}
        testId="instrumentos-card-arp"
        // Gestor de Saldo: o saldo acima de 80% fica só no cartão Alertas de Saldo (o mesmo número não se repete).
        linhas={semSaldoDosItens || saldosOnly ? [] : [
          { rotulo: `Saldo crítico (>${SALDO_RULES.criticoAcimaDePct}%)`, valor: doSaldo(counts.itensCriticosArp), tom: tomDoSaldo(counts.itensCriticosArp, 'danger') },
          { rotulo: `Saldo em atenção (${SALDO_RULES.atencaoAcimaDePct}–${SALDO_RULES.criticoAcimaDePct}%)`, valor: doSaldo(counts.itensProximosLimiteArp), tom: tomDoSaldo(counts.itensProximosLimiteArp, 'warning') }
        ]}
      />

      {!saldosOnly && (
        <>
          <PainelCartao
            rotulo="Contratos Vigentes"
            icone={<FileText size={16} />}
            tom="success"
            valor={mostrar(counts.contratosAtivos)}
            unidade="ativos"
            ativo={activeCard === 'CONTRATOS'}
            onClick={() => onSelectCard('CONTRATOS')}
            testId="instrumentos-card-contratos"
            linhas={[
              { rotulo: `Em atenção (${VIGENCIA_RULES.faixaCriticoAteDias + 1}–${VIGENCIA_RULES.faixaAtencaoAteDias} dias)`, valor: mostrar(counts.contratosEmAtencao60a90d), tom: tom(counts.contratosEmAtencao60a90d, 'warning') },
              { rotulo: 'Em prorrogação', valor: mostrar(counts.contratosEmProrrogacao) },
              { rotulo: `A vencer (≤${VIGENCIA_RULES.faixaCriticoAteDias} dias)`, valor: mostrar(counts.contratosAVencer30d), tom: tom(counts.contratosAVencer30d, 'danger') }
            ]}
          />

          <PainelCartao
            rotulo="Valor Total Global"
            icone={<Coins size={16} />}
            tom="amber"
            valor={<span style={{ fontSize: '1.35rem' }}>{mostrar(formatCurrency(counts.valorVigenteTotal))}</span>}
            ativo={activeCard === 'VALOR'}
            onClick={() => onSelectCard('VALOR')}
            testId="instrumentos-card-valor"
            linhas={[
              { rotulo: 'Empenho realizado', valor: mostrar(`${formatCurrency(counts.totalEmpenhado)} (${formatPercent(counts.totalEmpenhado, counts.valorVigenteTotal)})`) },
              { rotulo: 'Saldo disponível', valor: mostrar(`${formatCurrency(saldoDisponivel)} (${formatPercent(saldoDisponivel, counts.valorVigenteTotal)})`) }
            ]}
          />
        </>
      )}

      {/* Para o Gestor de Saldo: só os avisos de saldo das Atas. */}
      <PainelCartao
        rotulo={saldosOnly ? 'Alertas de Saldo' : 'Alertas Críticos'}
        icone={<AlertTriangle size={16} />}
        tom="danger"
        valor={alertasNaoCarregaram ? <span style={{ fontSize: '1rem' }}>{NAO_CARREGOU}</span> : doAlerta(counts.criticalCount)}
        unidade={alertasNaoCarregaram ? undefined : saldosOnly ? 'itens esgotados' : 'itens críticos'}
        ativo={activeCard === 'ALERTAS'}
        onClick={() => onSelectCard('ALERTAS')}
        testId="instrumentos-card-alertas"
        linhas={[
          { rotulo: saldosOnly ? 'Pendências de saldo' : 'Pendências totais', valor: doAlerta(counts.totalAlertasAtivos) },
          { rotulo: saldosOnly ? `Urgentes (acima de ${SALDO_RULES.criticoAcimaDePct}%)` : 'Urgentes', valor: doAlerta(counts.urgenteCount), tom: tomDoAlerta(counts.urgenteCount, 'warning') },
          { rotulo: saldosOnly ? `Em atenção (${SALDO_RULES.atencaoAcimaDePct}–${SALDO_RULES.criticoAcimaDePct}%)` : 'Em atenção', valor: doAlerta(counts.atencaoCount) }
        ]}
      />
    </PainelCartoes>
  );
};
