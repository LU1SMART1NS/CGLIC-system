import type React from 'react';
import { COR_DA_SITUACAO, type StatusBadgeVariant } from '../../design-system';
import type { SituacaoNoPublicado } from '../../utils/pcaPublicado';
import type { SituacaoNaExecucao } from '../../utils/pcaExecucao';
import type { GravidadePca, SituacaoDfdPca } from '../../utils/pcaDetector';

/**
 * Cores no padrão das situações: devolver é aviso (amarelo); atenção é conferência (roxo); devolvido está em
 * andamento (azul); apto é concluído (verde). Prazo de reenvio vencido é urgente (vermelho).
 */
export const COR_SITUACAO_DFD: Record<SituacaoDfdPca, StatusBadgeVariant> = {
  DEVOLVER: COR_DA_SITUACAO.ATENCAO,
  ATENCAO: COR_DA_SITUACAO.CONFERENCIA,
  DEVOLVIDO: COR_DA_SITUACAO.ANDAMENTO,
  APTO: COR_DA_SITUACAO.CONCLUIDO
};

export const COR_GRAVIDADE: Record<GravidadePca, StatusBadgeVariant> = {
  DEVOLVER: COR_DA_SITUACAO.ATENCAO,
  ALERTA: COR_DA_SITUACAO.CONFERENCIA,
  SUGESTAO: COR_DA_SITUACAO.NEUTRO
};

/** Rota do DFD 360: /pca/dfds/<ano do DFD>/<número>?uasg=&pca= (o número do DFD tem barra). */
export function rotaDoDfd(uasg: string, numeroDfd: string, anoPca?: number | null): string {
  const [numero, ano] = numeroDfd.split('/');
  return `/pca/dfds/${ano}/${numero}?uasg=${uasg}${anoPca ? `&pca=${anoPca}` : ''}`;
}

export const fraco: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-muted)' };
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Orientação da tela vazia: só quem importa recebe "importe"; a consulta só lê. */
export const orientacaoSemCarga = (podeImportar: boolean) =>
  podeImportar ? 'Importe o CSV do PCA exportado do PGC em Ajustes › Cargas.' : 'A gestora de PCA importa o CSV do PGC.';

/** Situação da contratação no PCA publicado (entrega 4). */
export const COR_NO_PUBLICADO: Record<SituacaoNoPublicado, StatusBadgeVariant> = {
  IGUAL: COR_DA_SITUACAO.CONCLUIDO,
  DIFERENTE: COR_DA_SITUACAO.ATENCAO,
  NAO_PUBLICADA: COR_DA_SITUACAO.NEUTRO,
  SEM_LEITURA: COR_DA_SITUACAO.NEUTRO
};

/** Situação na execução (entrega 5): vencida é urgente; em risco, aviso; não realizada, neutra (já é passado). */
export const COR_SITUACAO_EXECUCAO: Record<SituacaoNaExecucao, StatusBadgeVariant> = {
  CONCLUIDA: COR_DA_SITUACAO.CONCLUIDO,
  EM_DIA: COR_DA_SITUACAO.ANDAMENTO,
  EM_RISCO: COR_DA_SITUACAO.ATENCAO,
  VENCIDA: COR_DA_SITUACAO.URGENTE,
  NAO_REALIZADA: COR_DA_SITUACAO.NEUTRO
};
