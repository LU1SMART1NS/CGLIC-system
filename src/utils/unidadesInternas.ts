/**
 * Organograma das unidades internas (migration 360). O banco confere as mesmas regras ao salvar; aqui elas só montam
 * as opções da tela. O Gabinete entra como as Diretorias: é uma unidade sem superior.
 */

export type TipoUnidade = 'diretoria' | 'coordenacao_geral' | 'coordenacao';

export const TIPOS_UNIDADE: ReadonlyArray<{ id: TipoUnidade; label: string }> = [
  { id: 'diretoria', label: 'Diretoria ou Gabinete' },
  { id: 'coordenacao_geral', label: 'Coordenação-Geral' },
  { id: 'coordenacao', label: 'Coordenação' }
];

interface UnidadeDoOrganograma {
  id: string;
  sigla: string;
  ativo: boolean;
  tipo?: TipoUnidade | null;
  superiorId?: string | null;
}

/** Unidade cadastrada antes da migration 360 ainda não tem tipo. */
export function rotuloTipoUnidade(tipo: TipoUnidade | null | undefined): string {
  return TIPOS_UNIDADE.find((t) => t.id === tipo)?.label ?? 'A classificar';
}

const TIPOS_SUPERIORES: Record<TipoUnidade, readonly TipoUnidade[]> = {
  diretoria: [],
  coordenacao_geral: ['diretoria'],
  coordenacao: ['diretoria', 'coordenacao_geral']
};

/** Unidades que podem ser a superior: ativas (ou a que já está gravada), do tipo certo e nunca a própria. */
export function superioresPossiveis<T extends UnidadeDoOrganograma>(
  unidades: T[],
  tipo: TipoUnidade | '',
  propria?: { id: string; superiorId?: string | null } | null
): T[] {
  if (!tipo) return [];
  return unidades.filter(
    (u) =>
      u.id !== propria?.id &&
      Boolean(u.tipo && TIPOS_SUPERIORES[tipo].includes(u.tipo)) &&
      (u.ativo || u.id === propria?.superiorId)
  );
}
