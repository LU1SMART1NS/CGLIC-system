/** Licitação (migration 360): etapas, modelos de cronograma e EPCs. Regras puras, usadas pelas telas. */

export type FaseLicitacao = 'PREPARACAO' | 'EDITAL' | 'SELECAO';
export type PapelNaEpc = 'LIDER' | 'TECNICO' | 'ADMIN' | 'CONTRATOS' | 'REQUISITANTE';
/** Em que modelos a atividade cabe. */
export type UsoDaAtividade = 'PREGAO' | 'DIRETA' | 'TODOS';

export const NOME_DA_FASE: Record<FaseLicitacao, string> = {
  PREPARACAO: 'Preparação',
  EDITAL: 'Jurídico e edital',
  SELECAO: 'Seleção do fornecedor'
};
export const PAPEIS: { id: PapelNaEpc; nome: string; obrigatorio: boolean }[] = [
  { id: 'LIDER', nome: 'Agente de contratação (líder)', obrigatorio: true },
  { id: 'TECNICO', nome: 'Integrante técnico', obrigatorio: true },
  { id: 'ADMIN', nome: 'Integrante administrativo', obrigatorio: true },
  { id: 'CONTRATOS', nome: 'Setor de contratos', obrigatorio: false },
  { id: 'REQUISITANTE', nome: 'Integrante requisitante', obrigatorio: false }
];
export const nomeDoPapel = (id: PapelNaEpc) => PAPEIS.find((p) => p.id === id)!.nome;
export const NOME_DO_USO: Record<UsoDaAtividade, string> = { PREGAO: 'Pregão', DIRETA: 'Contratação direta', TODOS: 'Todos os modelos' };

export interface AtividadeLicitacao {
  id: string;
  ordem: number;
  fase: FaseLicitacao;
  nome: string;
  documento: string;
  papel: PapelNaEpc;
  /** Outra unidade faz; a EPC cobra e registra. */
  comQuem: string | null;
  opcional: boolean;
  automatica: boolean;
  /** Encerra a licitação: homologação ou autorização da contratação direta. */
  final: boolean;
  uso: UsoDaAtividade;
}
export interface EtapaLicitacao { id: string; nome: string; atividadeId: string }
export interface ModeloCronograma {
  id: string;
  nome: string;
  quando: string;
  direta: boolean;
  dias: Record<string, number>;
  atualizadoPorNome: string | null;
  atualizadoEm: string | null;
}
export interface MembroDaEpc { userId: string; nome: string; papel: PapelNaEpc }
export interface PortariaDaEpc { numero: string; data: string; sei: string }
export interface RegistroDaEpc { id: number; data: string; sei: string | null; texto: string; registradoPorNome: string | null }
export interface Epc {
  id: string;
  numero: number;
  ano: number;
  portaria: PortariaDaEpc | null;
  membros: MembroDaEpc[];
  historico: RegistroDaEpc[];
}

export const nomeDaEpc = (e: Pick<Epc, 'numero' | 'ano'>) => `EPC ${e.numero}/${e.ano}`;
export const liderDaEpc = (e: Pick<Epc, 'membros'>) => e.membros.find((m) => m.papel === 'LIDER') ?? null;
/** Texto sem acento e em minúsculas, para as buscas. */
export const paraBusca = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const diasValidos = (texto: string) => /^[1-9]\d{0,2}$/.test(texto.trim());

/** Atividades que cabem num modelo, na ordem do cronograma. */
export function atividadesQueCabem(atividades: AtividadeLicitacao[], direta: boolean): AtividadeLicitacao[] {
  return atividades.filter((a) => a.uso === 'TODOS' || a.uso === (direta ? 'DIRETA' : 'PREGAO')).sort((a, b) => a.ordem - b.ordem);
}

export interface LinhaDoModelo { atividade: AtividadeLicitacao; dias: number; acumulado: number; etapa: EtapaLicitacao | null }

/** Atividades do modelo na ordem, com o total acumulado e a etapa que cada uma conclui. */
export function linhasDoModelo(atividades: AtividadeLicitacao[], etapas: EtapaLicitacao[], direta: boolean, dias: Record<string, number>): LinhaDoModelo[] {
  let acumulado = 0;
  return atividadesQueCabem(atividades, direta)
    .filter((a) => dias[a.id] !== undefined)
    .map((atividade) => {
      acumulado += dias[atividade.id];
      return { atividade, dias: dias[atividade.id], acumulado, etapa: etapas.find((e) => e.atividadeId === atividade.id) ?? null };
    });
}

/** Etapas na ordem das atividades que as concluem, com os modelos em que valem. */
export function etapasEmOrdem(etapas: EtapaLicitacao[], atividades: AtividadeLicitacao[], modelos: ModeloCronograma[]) {
  return atividades
    .slice()
    .sort((a, b) => a.ordem - b.ordem)
    .flatMap((atividade) => etapas.filter((e) => e.atividadeId === atividade.id).map((etapa) => {
      const usam = modelos.filter((m) => m.dias[atividade.id] !== undefined);
      const direta = usam.some((m) => m.direta);
      const pregao = usam.some((m) => !m.direta);
      const vale = direta && pregao ? NOME_DO_USO.TODOS : direta ? NOME_DO_USO.DIRETA : pregao ? NOME_DO_USO.PREGAO : 'Nenhum modelo';
      return { etapa, atividade, vale };
    }));
}

/** Atividades que a etapa pode ter como obrigatória: a dela e as de algum modelo ainda sem etapa. */
export function atividadesLivres(etapas: EtapaLicitacao[], atividades: AtividadeLicitacao[], modelos: ModeloCronograma[], atual?: string): AtividadeLicitacao[] {
  return atividades
    .filter((a) => a.id === atual || (!etapas.some((e) => e.atividadeId === a.id) && modelos.some((m) => m.dias[a.id] !== undefined)))
    .sort((a, b) => a.ordem - b.ordem);
}

/** O que falta para a equipe valer (mesma regra da RPC): os três papéis, um agente só e pessoas diferentes. */
export function erroDaEquipe(membros: Pick<MembroDaEpc, 'userId' | 'nome' | 'papel'>[]): string | null {
  const validos = membros.filter((m) => m.userId);
  const faltam = PAPEIS.filter((p) => p.obrigatorio && !validos.some((m) => m.papel === p.id));
  if (faltam.length) return `Falta: ${faltam.map((p) => p.nome.toLowerCase()).join(', ')}.`;
  if (validos.filter((m) => m.papel === 'LIDER').length > 1) return 'A EPC tem um agente de contratação só.';
  const repetido = validos.find((m, i) => validos.findIndex((x) => x.userId === m.userId) !== i);
  return repetido ? `${repetido.nome} está em dois papéis. A EPC precisa de pessoas diferentes.` : null;
}

/** Erros de cada campo da portaria (número/ano, data até hoje, número SEI). */
export function errosDaPortaria(p: PortariaDaEpc, hoje: string): { numero?: string; data?: string; sei?: string } {
  return {
    numero: /^\d{1,5}\/\d{4}$/.test(p.numero.trim()) ? undefined : 'Use número/ano, como 58/2027.',
    data: /^\d{4}-\d{2}-\d{2}$/.test(p.data) && p.data <= hoje ? undefined : 'Informe a data (hoje ou antes).',
    sei: /^\d{7,10}$/.test(p.sei.trim()) ? undefined : 'Só números, 7 a 10 dígitos.'
  };
}
