import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GestaoInstrumentosSummaryCards, type GestaoInstrumentosCounts } from '../GestaoInstrumentosSummaryCards';

const counts: GestaoInstrumentosCounts = {
  totalAtas: 156, itensCriticosArp: 31, itensProximosLimiteArp: 43,
  contratosAtivos: 413, contratosEmAtencao60a90d: 81, contratosEmProrrogacao: 200, contratosAVencer30d: 24,
  valorVigenteTotal: 1000, totalEmpenhado: 400,
  criticalCount: 6, totalAlertasAtivos: 68, urgenteCount: 22, atencaoCount: 40
};

const render = (saldosOnly: boolean) =>
  renderToStaticMarkup(
    <GestaoInstrumentosSummaryCards counts={counts} activeCard={null} onSelectCard={() => {}} saldosOnly={saldosOnly} />
  );

describe('GestaoInstrumentosSummaryCards — cards do Início', () => {
  it('coordenador vê os 4 cards, com o card de Alertas Críticos', () => {
    const html = render(false);
    for (const id of ['arp', 'contratos', 'valor', 'alertas']) expect(html).toContain(`instrumentos-card-${id}`);
    expect(html).toContain('Alertas Críticos');
    expect(html).toContain('Pendências totais');
  });

  it('Gestor de Saldo vê Atas e Alertas de Saldo, sem contratos e valor', () => {
    const html = render(true);
    expect(html).toContain('instrumentos-card-arp');
    expect(html).toContain('instrumentos-card-alertas');
    expect(html).not.toContain('instrumentos-card-contratos');
    expect(html).not.toContain('instrumentos-card-valor');
    expect(html).toContain('Alertas de Saldo');
    expect(html).toContain('itens esgotados');
    expect(html).toContain('Pendências de saldo');
    expect(html).toContain('Urgentes (acima de 80%)');
    expect(html).toContain('Em atenção (50–80%)');
    expect(html).not.toContain('Alertas Críticos');
    // O saldo acima de 80% fica só no cartão Alertas de Saldo.
    expect(html).not.toContain('Saldo crítico');
  });

  it('saldo dos itens que não carregou: as linhas de saldo dizem "não carregou" em vez de 0', () => {
    const html = renderToStaticMarkup(
      <GestaoInstrumentosSummaryCards counts={{ ...counts, itensCriticosArp: 0, itensProximosLimiteArp: 0 }} activeCard={null} onSelectCard={() => {}} saldoNaoCarregou />
    );
    expect(html.match(/não carregou/g)?.length).toBe(2);
    // O cartão de Alertas do coordenador não depende só do saldo: segue com os números.
    expect(html).toContain('>6<');
  });

  it('Gestor de Saldo sem o saldo dos itens: o cartão Alertas de Saldo também diz "não carregou"', () => {
    const html = renderToStaticMarkup(
      <GestaoInstrumentosSummaryCards counts={counts} activeCard={null} onSelectCard={() => {}} saldosOnly saldoNaoCarregou />
    );
    expect(html).not.toContain('itens esgotados');
    expect(html.match(/não carregou/g)?.length).toBe(4);
  });

  it('carregando: os números aparecem como "…", nunca 0 ou R$ 0,00', () => {
    const zerado = Object.fromEntries(Object.keys(counts).map((k) => [k, 0])) as unknown as GestaoInstrumentosCounts;
    const html = renderToStaticMarkup(
      <GestaoInstrumentosSummaryCards counts={zerado} activeCard={null} onSelectCard={() => {}} carregando />
    );
    expect(html).toContain('…');
    expect(html).not.toContain('R$');
    expect(html).not.toMatch(/>0</);
  });
});
