import React, { useCallback, useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { useNavigateWithOrigin } from '../../../hooks/useDetailOrigin';
import { useAuth } from '../../../context/AuthContext';
import { EmptyState } from '../../../design-system/components/EmptyState';
import { ActionButton } from '../../../design-system/components/ActionButton';
import { SeverityBadge } from '../../../design-system/components/SeverityBadge';
import { formatDateBR } from '../../../services/temporalEngineService';
import { formatContractNumber } from '../../../utils/contractNumber';
import { CarteiraPrazoPill } from '../../carteira/CarteiraPrazoPill';
import { CarteiraDetailLabel, CARTEIRA_EXPANDED_CELL_STYLE } from '../../carteira/CarteiraDetailLabel';
import { CarteiraPagination } from '../../carteira/CarteiraPagination';
import { CarteiraNoResults } from '../../carteira/CarteiraNoResults';
import { useCarteiraPagination } from '../../carteira/useCarteiraPagination';
import { formatCurrency } from '../../carteira/carteiraFormat';
import { carteiraFornecedor, carteiraTableShell, carteiraTd, carteiraTh } from '../../carteira/carteiraStyles';
import { situacaoDaFaixa, type PrazoFaixa } from '../../carteira/carteiraPrazo';
import { CarteiraSortHeader } from '../../carteira/CarteiraSortHeader';
import { CarteiraCellFilter } from '../../carteira/CarteiraCellFilter';
import { CarteiraIdLink, abrirAoClicarNaLinha } from '../../carteira/CarteiraRowLink';
import { useCarteiraSort, type CarteiraSortColumn } from '../../carteira/useCarteiraSort';
import type { ContractsPortfolioFilterState } from './ContractsPortfolioFilters';
import { ManagerCell, type DestinoSemGestor } from '../../carteira/ManagerAssign';
import { getAcaoInfo, getMotivoInfo } from '../../instrumentos/gestaoInstrumentosRowHelpers';
import type { DashboardAttentionItem } from '../../../types/managementDashboard';
import type { ContractDashboardRecord } from '../../../types';
import { CarteiraNovoBadge } from '../../carteira/CarteiraNovoBadge';
import { contratoEhNovo } from '../../carteira/carteiraNovidade';
import { StatusBadge } from '../../../design-system/components/StatusBadge';
import { AppButton } from '../../../design-system/components/AppButton';
import { COR_DA_SITUACAO } from '../../../design-system/coresDaSituacao';
import { estadoDaExecucao, pendenciasDoFechamento, type ExecucaoDoContrato } from '../../../utils/contratoExecutado';

/** Contrato já enriquecido com o que a tabela precisa exibir (prazo, gestor e pendências). */
export interface ContractPortfolioRow {
  contract: ContractDashboardRecord;
  contractKey: string;
  diasRestantes: number | null;
  faixa: PrazoFaixa;
  gestorNome?: string;
  pendencias: DashboardAttentionItem[];
  /** Números das atas de que o contrato se originou (vínculo por item); vazio = contrato sem ata. */
  atas?: string[];
  /** Fatos da execução (faturas, notas, fiscalização) e a confirmação do gestor, quando houver. */
  execucao?: ExecucaoDoContrato;
}

interface ContractsPortfolioTableProps {
  rows: ContractPortfolioRow[];
  totalContracts: number;
  onResetFilters: () => void;
  pageSize?: number;
  /** Coordenador: "Sem gestor" vira atalho para onde o gestor do contrato se resolve. */
  canAssign?: boolean;
  /** Para onde o "Sem gestor" de cada contrato leva (Vínculos ou Central, conforme o caso). */
  destinoSemGestor?: (row: ContractPortfolioRow) => DestinoSemGestor;
  /** Clique num valor da célula aplica o filtro correspondente (prazo → situação, pendências, fornecedor → busca). */
  onFilter?: <K extends keyof ContractsPortfolioFilterState>(key: K, value: ContractsPortfolioFilterState[K]) => void;
  /** Abre a confirmação de escopo cumprido (gestor do contrato e coordenador). */
  onConfirmarExecucao?: (row: ContractPortfolioRow) => void;
  /** Pendências ainda chegando ou que não carregaram: a linha sem pendência não vira "—" nem "nenhuma". */
  situacaoDasPendencias?: 'carregando' | 'nao-carregou';
}

const SORT_COLUMNS: Record<string, CarteiraSortColumn<ContractPortfolioRow>> = {
  numero: { value: (r) => `${r.contract.ano ?? ''}-${String(r.contract.numero ?? '').padStart(6, '0')}` },
  vigencia: { value: (r) => r.diasRestantes },
  valor: { value: (r) => r.contract.valorGlobal || r.contract.valorInicial || 0, firstDir: 'desc' },
  pendencias: { value: (r) => r.pendencias.length, firstDir: 'desc' },
  gestor: { value: (r) => r.gestorNome }
};

const linhaNova = (r: ContractPortfolioRow) => contratoEhNovo(r.contract);

function formatTipoInstrumento(tipo?: string): string {
  switch (tipo) {
    case undefined:
    case '':
    case 'TERMO_CONTRATO':
      return 'Contrato';
    case 'CARTA_CONTRATO':
      return 'Carta Contrato';
    case 'NOTA_EMPENHO':
      return 'Nota de Empenho';
    case 'AUTORIZACAO_COMPRA':
      return 'Autorização de Compra';
    case 'ORDEM_EXECUCAO_SERVICO':
      return 'Ordem de Serviço';
    case 'OUTRO_INSTRUMENTO_HABIL':
      return 'Outro Instrumento';
    default:
      return tipo;
  }
}

/** Severidade mais alta entre as pendências do contrato (para colorir o contador). */
const SEVERITY_ORDER = ['CRITICA', 'URGENTE', 'ATENCAO', 'INFO'] as const;
function worstSeverity(pendencias: DashboardAttentionItem[]): DashboardAttentionItem['severity'] {
  for (const sev of SEVERITY_ORDER) {
    if (pendencias.some((p) => p.severity === sev)) return sev;
  }
  return 'INFO';
}
const PENDENCIA_COLORS: Record<string, { color: string; bg: string }> = {
  CRITICA: { color: 'var(--color-danger-text)', bg: 'var(--color-danger-bg)' },
  URGENTE: { color: '#c2410c', bg: '#fff7ed' },
  ATENCAO: { color: 'var(--color-warning-text)', bg: 'var(--color-warning-bg)' },
  INFO: { color: 'var(--color-info-text)', bg: 'var(--color-info-bg)' }
};

export const ContractsPortfolioTable: React.FC<ContractsPortfolioTableProps> = ({
  rows,
  totalContracts,
  onResetFilters,
  pageSize = 15,
  canAssign = false,
  destinoSemGestor,
  onFilter,
  onConfirmarExecucao,
  situacaoDasPendencias
}) => {
  const navigate = useNavigateWithOrigin();
  // A consulta lê as pendências com rótulos "Ver …" (não informa nem indica nada).
  const somenteConsulta = useAuth().role === 'leitor';
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const { sorted, sortKey, sortDir, toggle } = useCarteiraSort(rows, SORT_COLUMNS, linhaNova);
  const sortProps = { activeKey: sortKey, activeDir: sortDir, onSort: toggle };
  const { currentPage, setPage, pageItems: pageRows, signature } = useCarteiraPagination(
    sorted,
    useCallback((r: ContractPortfolioRow) => r.contractKey, []),
    pageSize
  );
  useEffect(() => {
    setExpandedKey(null);
  }, [signature]);

  if (totalContracts === 0) {
    return (
      <EmptyState
        title="Nenhum contrato encontrado."
        description="Não há contratos cadastrados ou sincronizados para as unidades consolidadas."
      />
    );
  }

  if (rows.length === 0) {
    return (
      <CarteiraNoResults
        title="Nenhum contrato corresponde aos filtros aplicados."
        description="Altere os critérios selecionados ou limpe os filtros para visualizar a carteira completa."
        onResetFilters={onResetFilters}
      />
    );
  }

  return (
    <div data-testid="contracts-portfolio-table" className="carteira-shell" style={carteiraTableShell}>
      <div style={{ overflowX: 'auto' }}>
        <table className="carteira-stack" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...carteiraTh, width: '32px', padding: '0.65rem 0.4rem' }} aria-label="Expandir" />
              <CarteiraSortHeader label="Contrato" sortKey="numero" {...sortProps} />
              <CarteiraSortHeader label="Vigência" sortKey="vigencia" {...sortProps} />
              <CarteiraSortHeader label="Valor Vigente" sortKey="valor" align="right" {...sortProps} />
              <CarteiraSortHeader label="Pendências" sortKey="pendencias" {...sortProps} />
              <CarteiraSortHeader label="Gestor" sortKey="gestor" {...sortProps} />
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => {
              const { contract, contractKey, diasRestantes, faixa, gestorNome, pendencias, atas = [] } = row;
              const isExpanded = expandedKey === contractKey;
              const numDisplay = formatContractNumber(contract);
              const valorVigente = contract.valorGlobal || contract.valorInicial;
              const tipoLabel = formatTipoInstrumento(contract.tipoInstrumento);
              const abrirContrato = () => navigate(`/contratos/${encodeURIComponent(contractKey)}`);
              const acrescimoPct =
                contract.valorInicial && contract.valorGlobal && contract.valorInicial > 0
                  ? ((contract.valorGlobal - contract.valorInicial) / contract.valorInicial) * 100
                  : 0;
              const worst = pendencias.length > 0 ? PENDENCIA_COLORS[worstSeverity(pendencias)] : null;
              const estado = estadoDaExecucao(row.execucao);
              const fechamento = estado === 'EXECUTADO' ? pendenciasDoFechamento(row.execucao) : [];

              return (
                <React.Fragment key={contractKey}>
                  <tr data-testid={`contracts-row-${contractKey}`} className="carteira-row-link" onClick={abrirAoClicarNaLinha(abrirContrato)}>
                    <td data-role="expand" style={{ ...carteiraTd, padding: '0.7rem 0.4rem', textAlign: 'center' }}>
                      <ActionButton action={isExpanded ? 'recolher' : 'expandir'} iconOnly label={isExpanded ? 'Recolher detalhes do contrato' : 'Expandir detalhes do contrato'}
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : contractKey)}
                        expanded={isExpanded}
                        data-testid={`contracts-expand-${contractKey}`}
                      />
                    </td>
                    <td data-role="id" style={{ ...carteiraTd, minWidth: '200px', maxWidth: '320px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <CarteiraIdLink
                        onClick={abrirContrato}
                        label={`Ver detalhes do contrato ${numDisplay}`}
                        testId={`open-contract-360-btn-${contractKey}`}
                        title={`Ver detalhes · ${tipoLabel === 'Contrato' ? '' : `${tipoLabel} · `}UASG ${contract.uasg}`}
                      >
                        {numDisplay}
                      </CarteiraIdLink>
                      {contratoEhNovo(contract) && <CarteiraNovoBadge genero="m" testId={`contracts-novo-${contractKey}`} />}
                      {tipoLabel !== 'Contrato' && <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>{tipoLabel}</span>}
                      {atas.length > 0 && (
                        <>
                          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>·</span>
                          <CarteiraCellFilter
                            descricao={atas.length === 1 ? `ata ${atas[0]}` : 'estas atas'}
                            onFilter={onFilter && (() => onFilter('busca', atas[0]))}
                          >
                            <span
                              data-testid={`contracts-ata-${contractKey}`}
                              title={atas.length === 1 ? undefined : `Atas: ${atas.join(', ')}`}
                              style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}
                            >
                              {atas.length === 1 ? `Ata ${atas[0]}` : `${atas.length} atas`}
                            </span>
                          </CarteiraCellFilter>
                        </>
                      )}
                      </div>
                      {contract.fornecedorNome && (
                        <CarteiraCellFilter
                          descricao={`fornecedor ${contract.fornecedorNome}`}
                          onFilter={onFilter && (() => onFilter('busca', contract.fornecedorNome || ''))}
                        >
                          <div title={contract.fornecedorNome} style={carteiraFornecedor}>{contract.fornecedorNome}</div>
                        </CarteiraCellFilter>
                      )}
                      </div>
                    </td>
                    <td data-label="Vigência" style={{ ...carteiraTd, whiteSpace: 'nowrap' }}>
                      {estado === 'EXECUTADO' && faixa !== 'EXPIRADO' ? (
                        <CarteiraCellFilter descricao="contratos executados" onFilter={onFilter && (() => onFilter('status', 'EXECUTADOS'))}>
                          <StatusBadge label="Executado" variant={COR_DA_SITUACAO.CONCLUIDO} size="sm" testId={`contracts-executado-${contractKey}`} />
                        </CarteiraCellFilter>
                      ) : (
                      <CarteiraCellFilter
                        descricao="esta situação de prazo"
                        onFilter={onFilter && situacaoDaFaixa(faixa) ? () => onFilter('status', situacaoDaFaixa(faixa)!) : undefined}
                      >
                        <CarteiraPrazoPill faixa={faixa} diasRestantes={diasRestantes} />
                      </CarteiraCellFilter>
                      )}
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                        até {formatDateBR(contract.dataVigenciaFim)}
                      </div>
                    </td>
                    <td data-label="Valor vigente" style={{ ...carteiraTd, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 800 }}>
                      {formatCurrency(valorVigente)}
                    </td>
                    <td data-label="Pendências" style={carteiraTd}>
                      {estado === 'SUGERIDO' ? (
                        <AppButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => onConfirmarExecucao?.(row)}
                          disabled={!onConfirmarExecucao}
                          data-testid={`contracts-confirmar-execucao-${contractKey}`}
                          title={
                            row.execucao?.decisaoSuperada
                              ? 'Chegou fatura, nota ou aditivo depois da última decisão: confira de novo'
                              : 'Faturas pagas somam o valor do contrato: confirme o escopo cumprido'
                          }
                          style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--color-purple-text)', background: 'var(--color-purple-bg)', padding: '0.2rem 0.55rem', minHeight: 0, borderRadius: '4px', whiteSpace: 'nowrap', border: 'none', opacity: 1, cursor: onConfirmarExecucao ? 'pointer' : 'default' }}
                        >
                          {onConfirmarExecucao ? 'Escopo cumprido? Confirmar' : 'Escopo cumprido a confirmar'}
                        </AppButton>
                      ) : estado === 'EXECUTADO' ? (
                        fechamento.length > 0 ? (
                          <span
                            data-testid={`contracts-fechamento-${contractKey}`}
                            title={fechamento.map((f) => `${f.rotulo}: ${f.detalhe}`).join('\n')}
                            style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--color-warning-text)', background: 'var(--color-warning-bg)', padding: '0.2rem 0.55rem', borderRadius: '4px', whiteSpace: 'nowrap' }}
                          >
                            Anular saldo de empenho
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )
                      ) : worst ? (
                        <CarteiraCellFilter descricao="contratos com pendência" onFilter={onFilter && (() => onFilter('pendencia', 'COM_PENDENCIA'))}>
                        <span
                          data-testid={`contracts-pendencias-${contractKey}`}
                          style={{ fontSize: '0.75rem', fontWeight: 800, color: worst.color, background: worst.bg, padding: '0.2rem 0.55rem', borderRadius: '4px', whiteSpace: 'nowrap' }}
                        >
                          {pendencias.length} {pendencias.length === 1 ? 'pendência' : 'pendências'}
                        </span>
                        </CarteiraCellFilter>
                      ) : situacaoDasPendencias ? (
                        <span data-testid={`contracts-pendencias-${situacaoDasPendencias}-${contractKey}`} style={{ color: '#64748b', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                          {situacaoDasPendencias === 'carregando' ? 'carregando…' : 'não carregou'}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>—</span>
                      )}
                    </td>
                    <td data-label="Gestor" style={{ ...carteiraTd, whiteSpace: 'nowrap' }}>
                      <ManagerCell
                        gestorNome={gestorNome}
                        canAssign={canAssign}
                        destino={!gestorNome && canAssign ? destinoSemGestor?.(row) : undefined}
                        testId={`contracts-manager-${contractKey}`}
                      />
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="carteira-expanded" data-testid={`contracts-expanded-${contractKey}`}>
                      <td colSpan={6} style={CARTEIRA_EXPANDED_CELL_STYLE}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: '1rem', fontSize: '0.82rem' }}>
                          <div>
                            <CarteiraDetailLabel>Processo</CarteiraDetailLabel>
                            <div>{contract.processo || '—'}</div>
                          </div>
                          <div>
                            <CarteiraDetailLabel>Modalidade</CarteiraDetailLabel>
                            <div>{contract.modalidadeCompra || '—'}</div>
                          </div>
                          <div>
                            <CarteiraDetailLabel>Valor</CarteiraDetailLabel>
                            <div>{formatCurrency(valorVigente)}</div>
                            {contract.valorInicial && contract.valorGlobal && contract.valorInicial !== contract.valorGlobal && (
                              <div style={{ color: '#64748b' }}>
                                Inicial: {formatCurrency(contract.valorInicial)}
                                {acrescimoPct > 0.05 && (
                                  <span style={{ color: 'var(--color-warning-text)', fontWeight: 700 }}>
                                    {' '}(+{acrescimoPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% em aditivos)
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div>
                            <CarteiraDetailLabel>Vigência</CarteiraDetailLabel>
                            <div>{formatDateBR(contract.dataVigenciaInicio)} a {formatDateBR(contract.dataVigenciaFim)}</div>
                          </div>
                          <div>
                            <CarteiraDetailLabel>Empenhos</CarteiraDetailLabel>
                            <div>
                              {typeof contract.empenhosCount === 'number'
                                ? `${contract.empenhosCount} ${contract.empenhosCount === 1 ? 'vinculado' : 'vinculados'}`
                                : '—'}
                            </div>
                          </div>
                        </div>

                        {row.execucao?.confirmado && (
                          <div style={{ marginTop: '0.9rem', fontSize: '0.82rem' }} data-testid={`contracts-execucao-confirmada-${contractKey}`}>
                            <CarteiraDetailLabel>Escopo cumprido</CarteiraDetailLabel>
                            <div>
                              Confirmado por {row.execucao.confirmado.por} em {formatDateBR(row.execucao.confirmado.em)} · recebimento definitivo em{' '}
                              {formatDateBR(row.execucao.confirmado.dataRecebimento)} · SEI {row.execucao.confirmado.sei}
                            </div>
                            {onConfirmarExecucao && (
                              <AppButton type="button" variant="link" size="xs" onClick={() => onConfirmarExecucao(row)} style={{ marginTop: '0.3rem', padding: 0 }}>
                                Ver conferência ou desfazer
                              </AppButton>
                            )}
                          </div>
                        )}

                        <div style={{ marginTop: '0.9rem' }}>
                          <CarteiraDetailLabel>Pendências abertas</CarteiraDetailLabel>
                          {pendencias.length === 0 ? (
                            <div style={{ color: '#64748b', fontSize: '0.8rem' }}>
                              {situacaoDasPendencias === 'carregando'
                                ? 'Carregando as pendências…'
                                : situacaoDasPendencias === 'nao-carregou'
                                  ? 'As pendências não carregaram.'
                                  : 'Nenhuma pendência em aberto.'}
                            </div>
                          ) : (
                            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflowX: 'auto' }}>
                              <table className="carteira-stack" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                  <tr>
                                    <th style={carteiraTh}>Prioridade</th>
                                    <th style={carteiraTh}>Descrição</th>
                                    <th style={carteiraTh}>Detalhe</th>
                                    <th style={{ ...carteiraTh, textAlign: 'right' }}>Ação</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {pendencias.map((p) => {
                                    const motivo = getMotivoInfo(p.category);
                                    const acao = getAcaoInfo(p, somenteConsulta);
                                    const abrirPendencia = () => navigate(acao.targetUrl, { state: { ancorar: true } });
                                    return (
                                      <tr key={p.id} className="carteira-row-link" onClick={abrirAoClicarNaLinha(abrirPendencia)}>
                                        <td data-label="Prioridade" style={{ ...carteiraTd, whiteSpace: 'nowrap' }}>
                                          <SeverityBadge severity={p.severity} />
                                        </td>
                                        <td data-role="id" style={carteiraTd}>
                                          <CarteiraIdLink onClick={abrirPendencia} label={`${acao.label}: ${motivo.label}`} title={acao.label}>
                                            <span style={{ color: motivo.color }}>{motivo.label}</span>
                                          </CarteiraIdLink>
                                        </td>
                                        <td data-label="Detalhe" style={{ ...carteiraTd, color: '#64748b' }}>
                                          {p.badgeLabel || p.description || p.title || '—'}
                                        </td>
                                        <td data-role="action" style={{ ...carteiraTd, textAlign: 'right', whiteSpace: 'nowrap' }}>
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, color: 'var(--primary)' }}>
                                            {acao.label} <ArrowRight size={14} aria-hidden="true" />
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <CarteiraPagination
        page={currentPage}
        pageSize={pageSize}
        total={rows.length}
        onChange={setPage}
        testIdPrefix="contracts"
      />
    </div>
  );
};
