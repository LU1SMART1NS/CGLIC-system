import { sugerirGrupoBeneficiario, type GrupoBeneficiario } from '../../../config/captacaoEmendas';
import type { BeneficiarioDaColeta } from '../../../services/demandasColetaService';
import { casaBusca, textoDeBuscaDoBeneficiario } from '../../../utils/emendasBeneficiarios';
import { semAcento, type BeneficiarioDoItem, type ItemDemanda } from './demandasEstado';

/** Quem vai receber cada item (migration 371). A quantidade é texto enquanto a pessoa digita. */
export type LinhaDeBeneficiario = Omit<BeneficiarioDoItem, 'quantidade'> & { quantidade: string };

export const localDe = (b: Pick<BeneficiarioDoItem, 'municipio' | 'uf'>) => [b.municipio, b.uf].filter(Boolean).join(' - ');
export const nomeDe = (b: Pick<BeneficiarioDoItem, 'nome' | 'sigla'>) => (b.sigla ? `${b.nome} · ${b.sigla}` : b.nome);
const chaveDe = (b: Omit<BeneficiarioDoItem, 'quantidade'>) => b.beneficiarioId ?? semAcento(`${b.nome}|${b.municipio ?? ''}|${b.uf ?? ''}`);

/** A área é o tipo de instituição; os grupos de Emendas dizem de que tipo é cada órgão. Área sem grupo não filtra. */
export function grupoDaArea(area: string): GrupoBeneficiario | null {
  const a = semAcento(area);
  if (/bombeiro/.test(a)) return 'LIGABOM';
  if (/polici/.test(a)) return /milita/.test(a) ? 'CNCG' : /civi/.test(a) ? 'CNPC' : /cientific/.test(a) ? 'CONDPCI' : null;
  if (/guarda|municipa/.test(a)) return 'CNGM';
  return /secretaria.*seguranca/.test(a) ? 'CONSESP' : null;
}
const grupoDe = (b: BeneficiarioDaColeta) => b.grupo ?? sugerirGrupoBeneficiario({ nome: b.nome, sigla: b.sigla, naturezaJuridica: b.natureza });

export const pesquisarBeneficiarios = (lista: BeneficiarioDaColeta[], texto: string, grupo: string | null, jaNoItem: LinhaDeBeneficiario[]) => {
  const usados = new Set(jaNoItem.map((l) => l.beneficiarioId));
  return lista.filter((b) => !usados.has(b.id) && (!grupo || grupoDe(b) === grupo)
    && casaBusca(textoDeBuscaDoBeneficiario({ nome: b.nome, sigla: b.sigla, razaoSocial: null, entregaMunicipio: b.municipio, entregaUf: b.uf, outrosNomes: [] }), texto));
};

const inteiro = (t: string) => { const n = Number(t); return Number.isInteger(n) && n > 0 ? n : 0; };
export const distribuido = (linhas: LinhaDeBeneficiario[]) => linhas.reduce((t, l) => t + inteiro(l.quantidade), 0);

export function erroDosBeneficiarios(linhas: LinhaDeBeneficiario[], quantidade: number): string {
  if (linhas.some((l) => !inteiro(l.quantidade))) return 'Informe quanto cada beneficiário recebe (número inteiro) ou retire o que ainda não sabe.';
  const soma = distribuido(linhas);
  return soma > quantidade ? `Os beneficiários somam ${soma}, mais do que a quantidade do item (${quantidade}).` : '';
}

/** Já está na lista? Vale também para os que ainda não estão no cadastro. */
export const repetido = (linhas: LinhaDeBeneficiario[], novo: Omit<BeneficiarioDoItem, 'quantidade'>) => linhas.some((l) => chaveDe(l) === chaveDe(novo));

export interface ConjuntoDoBeneficiario { chave: string; beneficiario: BeneficiarioDoItem; itens: { id: string; nome: string; quantidade: number }[] }
/** O conjunto de itens de cada beneficiário na demanda e o que ainda não tem destino. */
export function conjuntosDaDemanda(itens: ItemDemanda[]): { conjuntos: ConjuntoDoBeneficiario[]; aDefinir: { id: string; nome: string; quantidade: number }[] } {
  const mapa = new Map<string, ConjuntoDoBeneficiario>();
  const aDefinir = [];
  for (const i of itens) {
    let falta = i.quantidade;
    for (const b of i.beneficiarios ?? []) {
      const chave = chaveDe(b);
      const c = mapa.get(chave) ?? { chave, beneficiario: b, itens: [] };
      c.itens.push({ id: i.id, nome: i.pdm, quantidade: b.quantidade });
      mapa.set(chave, c);
      falta -= b.quantidade;
    }
    if (falta > 0) aDefinir.push({ id: i.id, nome: i.pdm, quantidade: falta });
  }
  return { conjuntos: [...mapa.values()].sort((a, b) => a.beneficiario.nome.localeCompare(b.beneficiario.nome, 'pt-BR')), aDefinir };
}
