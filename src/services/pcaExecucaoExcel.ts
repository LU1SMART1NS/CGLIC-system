import { montarPlanilha, type ColunaDoExcel, type PlanilhaSimples } from './excelSimples';
import { dataBR } from '../utils/pcaDetector';
import { ROTULO_SITUACAO_EXECUCAO, type ContratacaoNaExecucao } from '../utils/pcaExecucao';

type Coluna = ColunaDoExcel<ContratacaoNaExecucao, { anoSeguinte: number; pcaSeguinteCarregado: boolean }>;

const rotuloDoVinculo = (e: ContratacaoNaExecucao) =>
  e.vinculos.map((v) => `${v.tipo === 'ATA' ? 'Ata' : 'Contrato'} ${v.numeroInstrumento ?? '?'} (UASG ${v.uasgInstrumento ?? '?'})`).join('; ');

export const COLUNAS_EXECUCAO_PCA: ReadonlyArray<Coluna> = [
  { id: 'numero', titulo: 'Contratação', largura: 12, valor: (e) => e.linha.contratacao.numero },
  { id: 'titulo', titulo: 'Título', largura: 50, valor: (e) => e.linha.contratacao.titulo },
  { id: 'areas', titulo: 'Áreas', largura: 20, valor: (e) => e.linha.resumo.areas.join(', ') },
  { id: 'valor', titulo: 'Valor', largura: 16, formato: 'reais', valor: (e) => e.linha.resumo.valorTotal },
  { id: 'inicio', titulo: 'Início no PGC', largura: 12, valor: (e) => dataBR(e.linha.contratacao.inicio) },
  { id: 'conclusao', titulo: 'Conclusão no PGC', largura: 12, valor: (e) => dataBR(e.linha.contratacao.conclusao) },
  { id: 'fase', titulo: 'Situação no PGC', largura: 22, valor: (e) => e.linha.contratacao.situacaoExecucao ?? 'Não iniciada' },
  { id: 'situacao', titulo: 'Situação', largura: 14, valor: (e) => ROTULO_SITUACAO_EXECUCAO[e.situacao] },
  { id: 'calculada', titulo: 'Calculada pelo sistema', largura: 14, valor: (e) => ROTULO_SITUACAO_EXECUCAO[e.calculada] },
  { id: 'motivo', titulo: 'Motivo', largura: 60, valor: (e) => e.motivo },
  { id: 'ajustado', titulo: 'Ajustada por', largura: 20, valor: (e) => e.ajuste?.definidoPorNome ?? '' },
  { id: 'vinculos', titulo: 'Ata ou contrato', largura: 30, valor: rotuloDoVinculo },
  {
    id: 'seguinte', titulo: 'No PCA seguinte', largura: 22,
    valor: (e, ctx) => (!ctx.pcaSeguinteCarregado ? `PCA ${ctx.anoSeguinte} não carregado` : e.noPcaSeguinte.join(', '))
  }
];

/** Aba com todas as contratações do PCA na execução, na ordem da tela. */
export function planilhaDaExecucaoPca(ano: number, uasg: string, hoje: string, linhas: readonly ContratacaoNaExecucao[], pcaSeguinteCarregado: boolean): PlanilhaSimples {
  return montarPlanilha(
    { nome: `Execução PCA ${ano}`, titulo: `Execução do PCA ${ano} – UASG ${uasg} em ${dataBR(hoje)}`, vazio: 'Nenhuma contratação.' },
    COLUNAS_EXECUCAO_PCA,
    undefined,
    linhas,
    { anoSeguinte: ano + 1, pcaSeguinteCarregado }
  ) as PlanilhaSimples;
}
