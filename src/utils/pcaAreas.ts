/**
 * Planejamento › Áreas (migration 333): sugestão da unidade interna para a área requisitante do PGC. O CSV traz o nome por
 * extenso ("DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA"); o cadastro interno tem a sigla e o nome completo.
 * A sugestão só aparece quando o nome bate com uma única unidade ativa: nome completo igual, ou a sigla citada no
 * nome. Nada é gravado sem a escolha de quem liga.
 */

export interface UnidadeParaSugestao {
  sigla: string;
  nomeCompleto: string;
  ativo: boolean;
}

/** Sem acento, maiúsculas, só letras, números e espaços simples. */
export function normalizarNome(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function sugerirUnidade(areaPgc: string, unidades: UnidadeParaSugestao[]): string | null {
  const area = normalizarNome(areaPgc);
  if (!area) return null;
  const ativas = unidades.filter((u) => u.ativo);
  const peloNome = ativas.filter((u) => normalizarNome(u.nomeCompleto) === area);
  if (peloNome.length === 1) return peloNome[0].sigla;
  if (peloNome.length > 1) return null;
  const palavras = new Set(area.split(' '));
  const pelaSigla = ativas.filter((u) => palavras.has(normalizarNome(u.sigla)));
  return pelaSigla.length === 1 ? pelaSigla[0].sigla : null;
}
