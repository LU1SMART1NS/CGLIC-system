export interface ArpResponse {
  resultado: ArpRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
}

/** Papel da SENASP na ata: gerenciadora (atas da CGLIC), participante ou adesão (atas de outros órgãos). */
export type PapelSenasp = 'GERENCIADORA' | 'PARTICIPANTE' | 'ADESAO';

export interface ArpRecord {
  numeroAtaRegistroPreco: string;
  codigoUnidadeGerenciadora: string;
  nomeUnidadeGerenciadora: string;
  codigoOrgao: number;
  nomeOrgao: string;
  linkAtaPNCP?: string;
  linkCompraPNCP?: string;
  numeroCompra: string;
  anoCompra: string;
  codigoModalidadeCompra: string;
  nomeModalidadeCompra: string;
  dataAssinatura: string;
  dataVigenciaInicial: string;
  dataVigenciaFinal: string;
  valorTotal: number;
  statusAta: string;
  objeto: string;
  quantidadeItens: number;
  dataHoraAtualizacao: string;
  dataHoraInclusao: string;
  dataHoraExclusao: string | null;
  ataExcluido: boolean;
  numeroControlePncpAta: string;
  numeroControlePncpCompra: string;
  idCompra: string;
  /** Processo administrativo da compra (PNCP), só dígitos. Vazio = o PNCP não informa; ausente = ainda não consultado. */
  processoCompra?: string;
  dataVigenciaFinalPncp?: string;
  isCanceladaPncp?: boolean;
  prorrogadaPncp?: boolean;
  dataAtualizacaoPncp?: string;
  /**
   * Carteira da CGLIC a que a ata pertence (banco, migration 106). Nas gerenciadas é a própria UASG; nas atas
   * de outros órgãos, a UASG da SENASP (ex.: 200331), enquanto codigoUnidadeGerenciadora é a do outro órgão.
   */
  uasgCarteira?: string;
  /** Papel da SENASP na ata (banco, migration 106). Ausente = ata da CGLIC lida das fontes. */
  papelSenasp?: PapelSenasp;
}

export interface ArpItemsResponse {
  resultado: ArpItemRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
  /** De onde os itens vieram: Compras.gov.br (fonte oficial da ata) ou PNCP (itens da compra atribuídos à ata). */
  origem?: 'COMPRAS_GOV' | 'PNCP';
}

export interface ArpItemRecord {
  numeroAtaRegistroPreco: string;
  codigoUnidadeGerenciadora: string;
  numeroCompra: string;
  anoCompra: string;
  codigoModalidadeCompra: string;
  dataAssinatura: string;
  dataVigenciaInicial: string;
  dataVigenciaFinal: string;
  numeroItem: string;
  /** CATMAT/CATSER como o Compras.gov.br publica; nulo quando a fonte não traz (PNCP). */
  codigoItem: number | null;
  descricaoItem: string;
  tipoItem: string;
  quantidadeHomologadaItem: number;
  classificacaoFornecedor: string;
  niFornecedor: string;
  nomeRazaoSocialFornecedor: string;
  quantidadeHomologadaVencedor: number;
  valorUnitario: number;
  valorTotal: number;
  maximoAdesao: number;
  nomeUnidadeGerenciadora: string;
  nomeModalidadeCompra: string;
  idCompra: string;
  numeroControlePncpCompra: string;
  dataHoraInclusao: string;
  dataHoraAtualizacao: string;
  dataHoraExclusao: string | null;
  itemExcluido: boolean;
  numeroControlePncpAta: string;
  codigoPdm: number;
  nomePdm: string;
  quantidadeEstimadaEdital?: number;
}

export interface UnidadesItemResponse {
  resultado: UnidadeItemRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
}

export interface UnidadeItemRecord {
  numeroAta: string;
  unidadeGerenciadora: string;
  numeroItem: string;
  codigoPdm: string;
  descricaoItem: string;
  fornecedor: string;
  quantidadeRegistrada: number;
  saldoAdesoes: number;
  saldoRemanejamentoEmpenho: number;
  qtdLimiteAdesao: number;
  qtdLimiteInformadoCompra: number;
  aceitaAdesao: boolean;
  dataHoraInclusao: string;
  dataHoraAtualizacao: string;
  dataHoraExclusao: string | null;
  codigoUnidade: string;
  nomeUnidade: string;
  tipoUnidade: string;
  /**
   * O órgão não veio na leitura do Compras.gov.br desde esta data e o número é o último conhecido (migration 329).
   * Só na lista montada pelo sistema; a fonte nunca traz este campo.
   */
  ausenteDesde?: string | null;
}

export interface FilterParams {
  dataVigenciaInicialMin: string;
  dataVigenciaInicialMax: string;
  codigoUnidadeGerenciadora?: string;
  numeroAtaRegistroPreco?: string;
}

export interface EmpenhosSaldoItemResponse {
  resultado: EmpenhoSaldoItemRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
}

export interface EmpenhoSaldoItemRecord {
  numeroItem: string;
  unidade: string;
  tipo: string;
  quantidadeRegistrada: number;
  quantidadeEmpenhada: number;
  saldoEmpenho: number;
  dataHoraInclusao: string | null;
  dataHoraAtualizacao: string;
  // Campos detalhados da Nota de Empenho (NE) individual
  numeroEmpenho?: string;
  dataEmpenho?: string;
  quantidadeIncluida?: number;
  reforco?: number;
  anulacao?: number;
  fornecedorNome?: string;
  fornecedorCnpj?: string;
  valorEmpenhado?: number;
}

/** Adesão (carona) de um item de ARP, como vem de `5_consultarAdesoesItem`. */
export interface AdesaoItemRecord {
  numeroAta: string;
  unidadeGerenciadora: string;
  /** "código - nome" da UASG não participante, ex.: "929777 - SECRETARIA DE ..." */
  unidadeNaoParticipante: string;
  dataAprovacaoAnalise: string | null;
  /** Nula quando a API ainda não informa a quantidade aprovada. */
  quantidadeAprovadaAdesao: number | null;
}

export interface AdesoesItemResponse {
  resultado: AdesaoItemRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
}

export interface InternalAllocation {
  id: string;
  unitName: string;
  allocatedQty: number;
  empenhadaQty: number;
}

export interface PncpContract {
  numeroContrato: string;
  cnpj?: string;
  anoContrato?: number;
  sequencialContrato?: number;
  objeto?: string;
  valorInicial?: number;
  nomeRazaoSocialFornecedor?: string;
  niFornecedor?: string;
  dataAssinatura?: string;
  dataVigenciaInicial?: string;
  dataVigenciaFinal?: string;
  numeroControlePncp?: string;
  valorTotalHomologado?: number;
  receitaDespesa?: string;
  tipoContrato?: string;
  unidadeNome?: string;
  orgaoNome?: string;
  uasg?: string;
  tipoUnidade?: 'GERENCIADORA' | 'PARTICIPANTE';
  contratoId?: number;
  /** Quantidade contratada do item obtida via Contratos.gov.br e Compras.gov.br */
  quantidadeContratada?: number | null;
  valorUnitarioItem?: number | null;
  valorTotalItem?: number | null;
  numeroItemContratado?: string;
  linkVisualizacao?: string;
  historicoPrecos?: HistoricoItemPrice[];
}

export interface HistoricoItemPrice {
  dataTermo: string;
  valorUnitario: number;
  quantidade?: number;
  tipoHistorico?: string;
}

export interface EmpenhoItemMinuta {
  sequencial_siafi?: number;
  numero_item_compra?: string;
  codigo_item?: number;
  subelemento?: string;
  descricao?: string;
  descricao_detalhada?: string;
  quantidade?: number;
  valor_unitario?: number;
  valor_total?: number;
}

export interface ContratosGovEmpenhoRecord {
  id: number;
  unidade_gestora?: string;
  gestao?: string;
  numero: string;
  data_emissao: string;
  credor?: string;
  fonte_recurso?: string;
  programa_trabalho?: string;
  planointerno?: string;
  naturezadespesa?: string;
  empenhado: string | number;
  aliquidar?: string | number;
  liquidado?: string | number;
  pago?: string | number;
  rpinscrito?: string | number;
  rpaliquidar?: string | number;
  rpliquidado?: string | number;
  rppago?: string | number;
  informacao_complementar?: string;
  sistema_origem?: string;
  credor_obj?: {
    tipo?: string;
    cnpj_cpf_idgener?: string;
    nome?: string;
  };
  links?: {
    documento_pagamento?: string;
  };
  itens_minuta?: EmpenhoItemMinuta[];
  quantidadeFisicaOriginal?: number;
  quantidadeManual?: number;
  quantidadeDeduzida?: number;
  isDeduzido?: boolean;
  isReforco?: boolean;
}

export interface ComprasGovContratoItemRecord {
  codigoOrgao?: string;
  codigoUnidadeGestora?: string;
  codigoUnidadeGestoraOrigemContrato?: string;
  codigoUnidadeRealizadoraCompra?: string;
  codigoModalidadeCompra?: string;
  numeroContrato?: string;
  niFornecedor?: string;
  nomeRazaoSocialFornecedor?: string;
  processo?: string;
  dataVigenciaInicial?: string;
  dataVigenciaFinal?: string;
  valorGlobal?: number;
  tipoItem?: string;
  codigoItem?: number;
  descricaoIitem?: string;
  quantidadeItem?: number;
  valorUnitarioItem?: number;
  valorTotalItem?: number;
  dataHoraInclusao?: string;
  numeroControlePncpContrato?: string;
  idCompra?: string;
  numeroItem?: string;
  nomeOrgao?: string;
  nomeUnidadeGestora?: string;
}

export interface ComprasGovContratosItemResponse {
  resultado: ComprasGovContratoItemRecord[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
}

export interface PncpContractEmpenho {
  numeroEmpenho: string;
  valorTotal: number;
  dataEmissaoEmpenho: string;
  sequencialEmpenho: number;
}

export interface SyncMetadata {
  isCachedInDb: boolean;
  ultimoSyncEm?: string;
  dataHoraAtualizacaoApi?: string;
  divergenciaDetectada?: boolean;
  totalAtas?: number;
  totalItens?: number;
  status?: 'SUCCESS' | 'SYNCING' | 'ERROR' | 'IDLE';
  mensagem?: string;
}

export interface ExtendedInternalAllocation extends InternalAllocation {
  processoSeiId?: string;
  numeroProcessoSei?: string;
  numeroEmpenho?: string;
  dataEmpenho?: string;
  observacoes?: string;
}

export type AdesaoStatusType = 'ACEITA' | 'NAO_ACEITA' | 'VARIAVEL' | 'NAO_INFORMADA';

export interface AtaGroupedCard {
  key: string;
  arp: ArpRecord;
  fornecedorNome: string;
  fornecedorCnpj: string;
  itens: ArpItemRecord[];
  adesaoStatus: AdesaoStatusType;
  totalItens: number;
}

// -------------------------------------------------------------
// Domínio Canônico: Empenho, Contrato e Relacionamento
// -------------------------------------------------------------
export type OrigemRegistro = 'API' | 'MANUAL' | 'SINCRONIZADO';
export type StatusEmpenho = 'CONFIRMADO' | 'PENDENTE' | 'DIVERGENTE';
export type StatusReconciliacao = 'CONSISTENTE' | 'DIVERGENTE' | 'NAO_INFORMADO';

export interface Empenho {
  id: string;
  numero: string;
  ano: number;
  arpId: string;
  itemId: string;
  uasg: string;
  quantidade: number;
  valorUnitario?: number;
  valorTotal?: number;
  data?: string;
  fornecedor?: string;
  cnpjFornecedor?: string;
  unidadeInternaId?: string;
  observacao?: string;
  origem: OrigemRegistro;
  status: StatusEmpenho;
  criadoEm: string;
  atualizadoEm: string;
}

/**
 * Tipos de Instrumentos Contratuais e Substitutivos (Art. 95 da Lei 14.133/2021)
 *
 * O instrumento de contrato é obrigatório, salvo hipóteses do art. 95 onde pode ser substituído
 * por carta-contrato, nota de empenho de despesa, autorização de compra ou ordem de execução de serviço.
 */
export type TipoInstrumentoContratual =
  | 'TERMO_CONTRATO'           // Instrumento solene bilateral ordinário
  | 'CARTA_CONTRATO'           // Instrumento substitutivo simplificado
  | 'NOTA_EMPENHO'             // Instrumento substitutivo para compras com entrega imediata ou sem obrigações futuras
  | 'AUTORIZACAO_COMPRA'       // Instrumento substitutivo simplificado
  | 'ORDEM_EXECUCAO_SERVICO'   // Instrumento substitutivo simplificado
  | 'OUTRO_INSTRUMENTO_HABIL'; // Demais hipóteses admitidas pelo art. 95

/**
 * Utilitário puro: identifica se o instrumento contratual é substitutivo (Art. 95, Lei 14.133/2021)
 */
export function isInstrumentoSubstitutivo(tipo?: TipoInstrumentoContratual): boolean {
  return tipo !== undefined && tipo !== 'TERMO_CONTRATO';
}

export interface Contrato {
  id: string;
  numero: string;
  ano: number;
  arpId?: string; // Saneamento Fase 6.5: Opcional (contrato pode derivar de compra direta sem Ata)
  tipoInstrumento?: TipoInstrumentoContratual;
  itemId?: string;
  uasg: string;
  numeroControlePncp?: string;
  linkPncp?: string;
  fornecedor?: string;
  cnpjFornecedor?: string;
  objeto?: string;
  quantidadeContratada?: number;
  valorTotal?: number;
  origem: OrigemRegistro;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ContratoEmpenho {
  id: string;
  contratoId: string;
  empenhoId: string;
  quantidadeVinculada?: number;
  dataVinculo: string;
  origem: OrigemRegistro;
}

export interface ReconciliationReport {
  quantidadeRegistrada: number;
  totalEmpenhadoApi: number;
  totalEmpenhadoManual: number;
  totalEmpenhado: number;
  saldoCalculado: number;
  saldoApi?: number;
  divergencia: number;
  status: StatusReconciliacao;
  mensagem: string;
}

export type StatusVigenciaContrato = 'Vigente' | 'Expirado' | 'A Vencer' | 'Não Informado';

export interface ContractDashboardRecord {
  id: string;
  numero: string;
  ano: number | string;
  numeroFormatado: string;
  uasg: string;
  nomeUnidadeGestora?: string;
  codigoOrgao?: string;
  nomeOrgao?: string;
  objeto?: string;
  processo?: string;
  fornecedorNome?: string;
  fornecedorCnpjCpf?: string;
  valorGlobal?: number;
  valorInicial?: number;
  dataAssinatura?: string;
  dataVigenciaInicio?: string;
  dataVigenciaFim?: string;
  statusVigencia: StatusVigenciaContrato;
  numeroControlePncp?: string;
  idCompra?: string;
  modalidadeCompra?: string;
  contratoId?: number | string;
  tipoInstrumento?: TipoInstrumentoContratual;
  arpId?: string;
  fonteDados: 'Compras.gov.br' | 'Contratos.gov.br' | 'PNCP' | 'Sistema CGLIC (Manual)' | string;
  // Metadados de Origem e Rastreabilidade de Sincronização (Fase 1)
  sourceSystem?: 'Compras.gov.br' | 'Contratos.gov.br' | 'PNCP' | 'SaldoARP' | string;
  sourceRecordId?: string | number;
  sourceUpdatedAt?: string;
  lastSyncedAt?: string;
  origem?: OrigemRegistro;
  itensCount?: number;
  empenhosCount?: number;
  linkPncp?: string;
  raw?: any;
}

/** Campos de autoridade da API governamental (não editáveis diretamente pelo usuário) */
export const OFFICIAL_CONTRACT_FIELDS = [
  'numero',
  'ano',
  'uasg',
  'nomeUnidadeGestora',
  'codigoOrgao',
  'nomeOrgao',
  'objeto',
  'processo',
  'fornecedorNome',
  'fornecedorCnpjCpf',
  'valorGlobal',
  'valorInicial',
  'dataAssinatura',
  'dataVigenciaInicio',
  'dataVigenciaFim',
  'numeroControlePncp',
  'idCompra',
  'modalidadeCompra',
  'contratoId',
  'fonteDados',
  'linkPncp'
] as const;

/** Campos de gestão operacional interna do CGLIC (preservados em sincronizações oficiais) */
export const INTERNAL_CONTRACT_FIELDS = [
  'gestorNome',
  'planoTarefas',
  'observacoes',
  'prioridade',
  'processoSeiId'
] as const;

export interface ContractFilterParams {
  uasg: string;
  numeroAno: string;
  fornecedor: string;
  statusVigencia: 'todos' | 'vigente' | 'expirado' | 'a_vencer';
  dataVigenciaMin: string;
  dataVigenciaMax: string;
  anoContrato: string;
}

export interface ContractDashboardKPIs {
  totalContratos: number;
  contratosVigentes: number;
  contratosExpirados: number;
  contratosAVencer: number;
  totalFornecedores: number;
  valorTotalGlobal: number;
}

export interface ContractDetailItem {
  numero_item?: string | number;
  numeroItem?: string | number;
  codigoItem?: number;
  descricao?: string;
  descricaoIitem?: string;
  material_ou_servico_nome?: string;
  quantidade?: number;
  quantidadeItem?: number;
  valor_unitario?: number;
  valorUnitarioItem?: number;
  valor_total?: number;
  valorTotalItem?: number;
  [key: string]: any;
}

export interface ContractDetailEmpenho {
  numero_empenho?: string;
  numeroEmpenho?: string;
  data_emissao?: string;
  dataEmissao?: string;
  valor_empenhado?: number;
  valorEmpenhado?: number;
  credor?: string;
  [key: string]: any;
}

// -------------------------------------------------------------
// Gestão de Contratos: Gestor, Templates e Plano de Tarefas
// -------------------------------------------------------------
export type ContractTaskStatusValue = 'PENDENTE' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'NAO_APLICAVEL';

/**
 * Semântica de Execução de Tarefas (CGLIC — Fase 4.3C)
 * Princípio: "DIGITE UMA VEZ, USE EM TODO LUGAR"
 */
export type TaskExecutionMode =
  | 'INTERNA'       // Trabalho intelectual/administrativo executado pela equipe no CGLIC ou no SEI
  | 'EXTERNA'       // Ação necessária em sistema governamental terceiro (Contratos.gov.br, SICAF, Mediador MTE, SEI)
  | 'AUTOMATICA'    // Processamento computado diretamente pelo CGLIC (limites 25%/50%, índices, prazos)
  | 'CONFIRMACAO';  // Conciliação e captura de fato oficial retornado pelas APIs governamentais soberanas

export interface ContractManager {
  contractKey: string;
  uasg: string;
  numero: string;
  ano: number;
  gestorNome: string;
  /** Identidade canônica do gestor — ponte para auth.users, preenchida quando selecionado da lista de servidores. */
  gestorUserId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Gestor de uma Ata de Registro de Preços (public.ata_managers). Atribuir um
 * gestor a uma Ata dá acesso a todos os contratos vinculados a ela via
 * arp_item_contract_links — ver src/hooks/useAssignedManagementScope.ts.
 */
export interface AtaManager {
  ataKey: string;
  gestorNome: string;
  gestorUserId?: string;
  createdAt: string;
  updatedAt: string;
}

// -------------------------------------------------------------
// Modelo de gestão da CCGA (migrations 210 e 215): ação do gestor, regra de prazo
// e andamento do pedido (orientar). Comum a Atas e Contratos.
// -------------------------------------------------------------
/** O que o gestor faz na tarefa: ASSINAR = disponibilizar para assinatura; LANCAR = sistema estruturante. */
export type AcaoGestor = 'FAZER' | 'ORIENTAR' | 'CONFERIR' | 'ASSINAR' | 'LANCAR' | 'ACOMPANHAR';

/** De onde a data é contada: fim da vigência, assinatura, partida do módulo, tarefa anterior ou fixa. */
export type PrazoAncora = 'VIGENCIA_FIM' | 'INICIO' | 'APLICACAO' | 'ANTERIOR' | 'FIXO';

/** Regra da tarefa no modelo (copiada para o plano ao aplicar). */
export interface RegraTarefaGestao {
  acao?: AcaoGestor;
  comQuem?: string;
  /** O que pedir (orientar) ou o que conferir (conferir). */
  lista?: string[];
  nota?: string;
  modeloSei?: string;
  prazoTexto?: string;
  prazoAncora?: PrazoAncora;
  prazoDias?: number;
  prazoUteis?: boolean;
  respostaTexto?: string;
  respostaDias?: number;
  respostaUteis?: boolean;
  /** Esforço estimado em minutos (expectativa da planilha da CGLIC). */
  esforcoMin?: number;
  /** Vale para todas as atas do mesmo pregão. */
  doPregao?: boolean;
}

/** Andamento da tarefa no plano: data ajustada pelo gestor e as duas marcas do orientar. */
export interface AndamentoTarefaGestao {
  templateTaskId?: string;
  prazoAjustado?: boolean;
  prazoMinimo?: string;
  /** Orientar: data esperada da resposta. */
  prazoResposta?: string;
  pedidoEnviadoEm?: string;
  pedidoSei?: string;
  respostaEm?: string;
  respostaSei?: string;
  /** Pergunta que decide a etapa (migration 225): "Não" deixa as outras tarefas da etapa como não se aplica. */
  perguntaEtapa?: boolean;
  /** O que a fonte mostrou ao fechar a tarefa sozinha (migration 225). */
  fechadaPelaFonte?: string;
  /** Reaberta pelo gestor: a fonte não fecha mais. */
  fonteBloqueada?: boolean;
}

/** Detalhes do módulo no modelo: quando entra, base, processo SEI e variantes. */
export interface DetalhesModeloGestao {
  gatilho?: string;
  gatilhoDias?: number;
  quando?: string;
  base?: string;
  processoTipo?: string;
  variantes?: string[];
  /** 'CCGA' nos módulos padrão da migration 210. */
  origemModelo?: string;
}

export interface ContractTaskTemplateTask extends RegraTarefaGestao {
  id: string;
  macrotaskId: string;
  nome: string;
  ordem: number;
  executionMode?: TaskExecutionMode;
  sistemaDestino?: string;
  externalLinkUrl?: string;
}

export interface ContractTaskTemplateMacrotask {
  id: string;
  templateId: string;
  nome: string;
  ordem: number;
  tarefas: ContractTaskTemplateTask[];
}

export interface ContractTaskTemplate extends DetalhesModeloGestao {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  macrotarefas: ContractTaskTemplateMacrotask[];
}

export type TaskOrigin = 'MODELO' | 'PERSONALIZADA';

export interface ContractTask extends RegraTarefaGestao, AndamentoTarefaGestao {
  id: string;
  macrotaskId: string;
  nome: string;
  ordem: number;
  status: ContractTaskStatusValue;
  executionMode?: TaskExecutionMode;
  sistemaDestino?: string;
  externalLinkUrl?: string;
  /** MODELO = copiada de um Modelo de Gestão; PERSONALIZADA = criada pelo gestor. */
  origem?: TaskOrigin;
  /** Vazio = responsável herdado do gestor do contrato (resolvido na exibição). */
  responsavelNome?: string;
  /** Identidade canônica do responsável (Fase 10-A.2), quando resolvida a uma conta ativa do Supabase Auth. Opcional — responsavelNome permanece a informação legada/humana sempre presente. */
  responsavelUserId?: string;
  prazo?: string;
  observacao?: string;
  criadoEm: string;
  atualizadoEm: string;
  concluidoEm?: string;
  concluidoPor?: string;
  /** Número SEI informado ao concluir (documento ou processo, migration 154). */
  seiNumero?: string;
}

/** Módulo do plano: conjunto de etapas criadas por uma mesma aplicação de Modelo de Gestão. */
export interface TaskPlanModuleRef {
  id: string;
  templateId?: string;
  nome: string;
  appliedAt?: string;
  /** Linha do módulo (migration 210): processo SEI em que corre e data de partida das tarefas. */
  processoTipo?: string;
  processoSei?: string;
  variante?: string;
  ancoraData?: string;
  /** Plano automático (migration 225): o módulo entrou sozinho pelo fato descrito em motivoAuto. */
  origem?: 'MANUAL' | 'AUTO';
  motivoAuto?: string;
  dispensadoEm?: string;
  dispensadoPorNome?: string;
  dispensaJustificativa?: string;
}

export interface ContractTaskMacrotask {
  id: string;
  planId: string;
  nome: string;
  ordem: number;
  origem?: TaskOrigin;
  modulo?: TaskPlanModuleRef;
  tarefas: ContractTask[];
}

export interface ContractTaskPlanProgress {
  total: number;
  concluidas: number;
  pendentes: number;
  emAndamento: number;
  naoAplicaveis: number;
  atrasadas: number;
  percentual: number;
}

export interface ContractTaskPlan {
  id: string;
  contractKey: string;
  uasg: string;
  numero: string;
  ano: number;
  templateId?: string;
  templateNome: string;
  appliedAt: string;
  macrotarefas: ContractTaskMacrotask[];
  progresso: ContractTaskPlanProgress;
}

// -------------------------------------------------------------
// Modelos de Gestão de Atas (espelha Modelos de Gestão de Contratos acima,
// trocando a chave derivada contractKey pela chave natural e estável da
// própria Ata — numeroAtaRegistroPreco, mesma convenção de AtaManager).
// -------------------------------------------------------------
export interface AtaTaskTemplateTask extends RegraTarefaGestao {
  id: string;
  macrotaskId: string;
  nome: string;
  ordem: number;
  executionMode?: TaskExecutionMode;
}

export interface AtaTaskTemplateMacrotask {
  id: string;
  templateId: string;
  nome: string;
  ordem: number;
  tarefas: AtaTaskTemplateTask[];
}

export interface AtaTaskTemplate extends DetalhesModeloGestao {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  macrotarefas: AtaTaskTemplateMacrotask[];
}

export interface AtaTask extends RegraTarefaGestao, AndamentoTarefaGestao {
  id: string;
  macrotaskId: string;
  nome: string;
  ordem: number;
  status: ContractTaskStatusValue;
  executionMode?: TaskExecutionMode;
  origem?: TaskOrigin;
  responsavelNome?: string;
  responsavelUserId?: string;
  prazo?: string;
  observacao?: string;
  criadoEm: string;
  atualizadoEm: string;
  concluidoEm?: string;
  concluidoPor?: string;
  /** Número SEI informado ao concluir (documento ou processo, migration 154). */
  seiNumero?: string;
}

export interface AtaTaskMacrotask {
  id: string;
  planId: string;
  nome: string;
  ordem: number;
  origem?: TaskOrigin;
  modulo?: TaskPlanModuleRef;
  tarefas: AtaTask[];
}

export interface AtaTaskPlan {
  id: string;
  ataKey: string;
  templateId?: string;
  templateNome: string;
  appliedAt: string;
  macrotarefas: AtaTaskMacrotask[];
  progresso: ContractTaskPlanProgress;
}

// -------------------------------------------------------------
// Gestão de Eventos e Ciclos Contratuais (Fase 4)
// -------------------------------------------------------------
export * from './contractEvents';
export * from './contractProrrogation';
export * from './contractAmendments';
export * from './contractAmendmentWorkflows';
export * from './contractExtinctions';
export * from './contractClosureWorkflows';
export * from './contractRescissionWorkflows';
export * from './arpContractLinks';
export * from './ataEvents';
export * from './financialExecution';
export * from './paymentFollowUp';
export * from './contractValueEvolution';
export * from './contractReajusteRadar';
export * from './managementDashboard';
