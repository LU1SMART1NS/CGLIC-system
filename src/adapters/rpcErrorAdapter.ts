import type { AppMutationError } from '../types/rpc';

/**
 * Adapter para traduzir erros técnicos do Supabase / PostgreSQL em erros tipados de aplicação.
 */
export function mapPostgresErrorToAppError(error: any): AppMutationError {
  if (!error) {
    return {
      code: 'UNKNOWN',
      message: 'Erro desconhecido durante a mutação.'
    };
  }

  const message: string = error.message || String(error);
  const sqlState: string = error.code || error.sqlState || '';

  // 1. Mapeamento por Código Explícito no texto da exceção
  if (message.includes('UNAUTHORIZED') || sqlState === '42501') {
    return {
      code: 'UNAUTHORIZED',
      message: 'Acesso negado: operação restrita a gestores e administradores do CGLIC.',
      sqlState: '42501',
      details: error
    };
  }

  if (message.includes('INVALID_ITEM_KEY')) {
    return {
      code: 'INVALID_ITEM_KEY',
      message: 'A chave do item informada é inválida ou fora do padrão canônico.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('EXPECTED_VERSION_REQUIRED')) {
    return {
      code: 'EXPECTED_VERSION_REQUIRED',
      message: 'O parâmetro de versão esperada é obrigatório para este item para evitar conflitos de concorrência.',
      sqlState: '40001',
      details: error
    };
  }

  if (message.includes('CONCURRENT_MODIFICATION_ERROR') || sqlState === '40001') {
    return {
      code: 'CONCURRENT_MODIFICATION_ERROR',
      message: 'Conflito de concorrência: os dados foram modificados por outro usuário. Recarregue e tente novamente.',
      sqlState: '40001',
      details: error
    };
  }

  // Antes das checagens por 23503 genérico: a mensagem cita "alocação" e cairia em INVALID_ALLOCATION.
  if (message.includes('CANNOT_DELETE_DEPARTMENT_WITH_ALLOCATIONS')) {
    const texto = /CANNOT_DELETE_DEPARTMENT_WITH_ALLOCATIONS:\s*(.+)$/s.exec(message)?.[1]?.trim();
    return {
      code: 'CANNOT_DELETE_DEPARTMENT_WITH_ALLOCATIONS',
      message: texto || 'Esta unidade está em uso e não pode ser excluída. Desative-a para impedir novas alocações.',
      sqlState: '23503',
      details: error
    };
  }

  if (message.includes('DEPARTMENT_HAS_ACTIVE_CHILDREN')) {
    const texto = /DEPARTMENT_HAS_ACTIVE_CHILDREN:\s*(.+)$/s.exec(message)?.[1]?.trim();
    return {
      code: 'DEPARTMENT_HAS_ACTIVE_CHILDREN',
      message: texto || 'Esta unidade tem outras ativas ligadas a ela. Desative-as ou mude o vínculo delas antes.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INACTIVE_DEPARTMENT')) {
    const texto = /INACTIVE_DEPARTMENT:\s*(.+)$/s.exec(message)?.[1]?.trim();
    return {
      code: 'INACTIVE_DEPARTMENT',
      message: texto || 'A unidade está desativada: a alocação dela pode ficar como está ou diminuir, mas não aumentar.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INVALID_DEPARTMENT') || (sqlState === '23503' && message.includes('department'))) {
    const nome = /Departamento "([^"]+)"/.exec(message)?.[1];
    return {
      code: 'INVALID_DEPARTMENT',
      message: nome
        ? `O departamento "${nome}" não existe ou está inativo no catálogo oficial. Cadastre-o em Unidades Internas e tente de novo.`
        : 'Departamento inválido ou inativo no catálogo oficial.',
      sqlState: '23503',
      details: error
    };
  }

  if (message.includes('INVALID_ALLOCATION') || (sqlState === '23503' && message.includes('alocação'))) {
    return {
      code: 'INVALID_ALLOCATION',
      message: 'Alocação interna inválida, inexistente ou não pertencente a este item.',
      sqlState: '23503',
      details: error
    };
  }

  if (message.includes('DUPLICATE_DEPARTMENT') || (sqlState === '23505' && message.includes('internal_departments'))) {
    return {
      code: 'DUPLICATE_DEPARTMENT',
      message: 'Já existe uma unidade cadastrada com esta sigla.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('DEPARTMENT_NOT_FOUND')) {
    return {
      code: 'DEPARTMENT_NOT_FOUND',
      message: 'Unidade não encontrada no catálogo oficial.',
      sqlState: 'P0002',
      details: error
    };
  }


  if (message.includes('TARGET_DEPARTMENT_NOT_FOUND')) {
    return {
      code: 'TARGET_DEPARTMENT_NOT_FOUND',
      message: 'A unidade de destino selecionada para mesclagem não foi encontrada.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('TARGET_DEPARTMENT_INACTIVE')) {
    return {
      code: 'TARGET_DEPARTMENT_INACTIVE',
      message: 'A unidade de destino para mesclagem está inativa no sistema.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('DUPLICATE_LINK') || (sqlState === '23505' && message.includes('empenho_links'))) {
    return {
      code: 'DUPLICATE_LINK',
      message: 'Vínculo de empenho duplicado para este item.',
      sqlState: '23505',
      details: error
    };
  }


  if (message.includes('DUPLICATE_PROCESS_SEI') || (sqlState === '23505' && message.includes('processos_sei'))) {
    return {
      code: 'DUPLICATE_PROCESS_SEI',
      message: 'Já existe um processo SEI cadastrado com este número.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('PROCESS_SEI_NOT_FOUND')) {
    return {
      code: 'PROCESS_SEI_NOT_FOUND',
      message: 'Processo SEI não encontrado no sistema.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('INVALID_PROCESS_SEI_STATUS')) {
    return {
      code: 'INVALID_PROCESS_SEI_STATUS',
      message: 'Status do processo SEI inválido. Valores permitidos: Em Instrução, Aprovado, Empenhado, Concluído.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INVALID_PROCESS_SEI')) {
    return {
      code: 'INVALID_PROCESS_SEI',
      message: 'Processo SEI informado não foi encontrado.',
      sqlState: '23503',
      details: error
    };
  }

  if (message.includes('CONTRACT_NOT_FOUND')) {
    return {
      code: 'CONTRACT_NOT_FOUND',
      message: 'Contrato manual não encontrado no sistema.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('INVALID_CONTRACT_LINK') || (sqlState === '23514' && message.includes('RN-07'))) {
    return {
      code: 'INVALID_CONTRACT_LINK',
      message: 'Regra RN-07: Todo contrato exige vinculação a pelo menos um empenho.',
      sqlState: '23514',
      details: error
    };
  }

  if (message.includes('DUPLICATE_TEMPLATE')) {
    return {
      code: 'DUPLICATE_TEMPLATE',
      message: 'Já existe um template de gestão contratual cadastrado com este nome.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('TEMPLATE_NOT_FOUND')) {
    return {
      code: 'TEMPLATE_NOT_FOUND',
      message: 'Template de gestão contratual não encontrado.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('MACROTASK_NOT_FOUND')) {
    return {
      code: 'MACROTASK_NOT_FOUND',
      message: 'Macrotarefa não encontrada.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('TEMPLATE_TASK_NOT_FOUND')) {
    return {
      code: 'TEMPLATE_TASK_NOT_FOUND',
      message: 'Tarefa do template não encontrada.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('CONTRACT_PLAN_ALREADY_EXISTS')) {
    return {
      code: 'CONTRACT_PLAN_ALREADY_EXISTS',
      message: 'Este contrato já possui um plano de gestão aplicado.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('CONTRACT_TASK_NOT_FOUND')) {
    return {
      code: 'CONTRACT_TASK_NOT_FOUND',
      message: 'Tarefa do plano de gestão do contrato não encontrada.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('ATA_PLAN_ALREADY_EXISTS')) {
    return {
      code: 'ATA_PLAN_ALREADY_EXISTS',
      message: 'Esta Ata já possui um plano de gestão aplicado.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('ATA_TASK_NOT_FOUND')) {
    return {
      code: 'ATA_TASK_NOT_FOUND',
      message: 'Tarefa do plano de gestão da Ata não encontrada.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('INVALID_TASK_STATUS')) {
    return {
      code: 'INVALID_TASK_STATUS',
      message: 'Status de tarefa inválido. Valores permitidos: PENDENTE, EM_ANDAMENTO, CONCLUIDA, NAO_APLICAVEL.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INVALID_EMPENHO_ID_FORMAT')) {
    return {
      code: 'INVALID_EMPENHO_ID_FORMAT',
      message: 'Formato de identificador de empenho inválido para vinculação.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('PRAZO_JUSTIFICATIVA_REQUIRED')) {
    return {
      code: 'PRAZO_JUSTIFICATIVA_REQUIRED',
      message: 'Prazo além do padrão exige justificativa.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INVALID_TRANSITION')) {
    // O servidor já explica a situação atual do ciclo; mostra a mensagem dele.
    return {
      code: 'INVALID_TRANSITION',
      message: message.replace(/^.*INVALID_TRANSITION:\s*/, '').trim() || 'Esta etapa não pode ser registrada na situação atual do ciclo.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('DOCUMENT_ALREADY_EXISTS')) {
    return {
      code: 'DOCUMENT_ALREADY_EXISTS',
      message: 'Este número de SEI já está registrado neste ciclo.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('PAYMENT_CYCLE_ALREADY_EXISTS')) {
    return {
      code: 'PAYMENT_CYCLE_ALREADY_EXISTS',
      message: 'Já existe um ciclo de pagamento para este contrato, competência e Termo de Atesto.',
      sqlState: '23505',
      details: error
    };
  }

  if (message.includes('PAYMENT_CYCLE_NOT_FOUND')) {
    return {
      code: 'PAYMENT_CYCLE_NOT_FOUND',
      message: 'Ciclo de pagamento não encontrado.',
      sqlState: 'P0002',
      details: error
    };
  }

  if (message.includes('INVALID_CYCLE_STATUS')) {
    return {
      code: 'INVALID_CYCLE_STATUS',
      message: 'Status de ciclo de pagamento inválido.',
      sqlState: '22023',
      details: error
    };
  }

  if (message.includes('INVALID_PAYLOAD') || sqlState === '22023') {
    return {
      code: 'INVALID_PAYLOAD',
      // O servidor já explica o que está inválido; mostra a mensagem dele quando houver (INVALID_PAYLOAD,
      // INVALID_FINANCIAL_VALUE, INVALID_UASG…). Antes só INVALID_PAYLOAD aparecia e o resto virava o texto
      // genérico: 8 contratos da 200331 falharam por semanas sem dizer que a fonte trazia valor negativo.
      message: message.match(/INVALID_[A-Z_]+:\s*(.+)/)?.[1]?.trim() || 'Dados inválidos fornecidos para a operação.',
      sqlState: '22023',
      details: error
    };
  }

  // 2. Erros genéricos de conexão
  if (message.includes('Failed to fetch') || message.toLowerCase().includes('network') || message.includes('JWT') || message.includes('NETWORK_OR_CONFIG_ERROR')) {
    return {
      code: 'NETWORK_OR_CONFIG_ERROR',
      message: 'Falha de comunicação com o servidor de dados.',
      details: error
    };
  }

  return {
    code: 'UNKNOWN',
    message: message || 'Ocorreu um erro inesperado na operação.',
    sqlState: sqlState || undefined,
    details: error
  };
}
