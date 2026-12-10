/**
 * Ciclo do PCA (manual de PCA, seção 5): em que etapa está o ano e qual é o próximo marco. Usa o calendário interno da
 * SENASP (seção 5.2) dentro dos limites do Decreto 10.947/2022 (seção 5.1). Função pura: recebe a data de hoje
 * (AAAA-MM-DD, em Brasília) e devolve a etapa; nada é gravado.
 *
 * No ano Y se elabora o PCA de Y+1 (janeiro a maio) e se executa o PCA de Y (o ano inteiro).
 */

export interface MarcoDoCiclo {
  rotulo: string;
  /** AAAA-MM-DD */
  data: string;
}

export interface EtapaDoCiclo {
  id: 'ELABORACAO' | 'DEVOLUCAO' | 'REENVIO' | 'CONSOLIDACAO' | 'APROVACAO' | 'EXECUCAO' | 'REVISAO';
  rotulo: string;
  /** Quem age nesta etapa. */
  responsavel: string;
  /** PCA em elaboração (Y+1) e PCA em execução (Y). */
  pcaEmElaboracao: number;
  pcaEmExecucao: number;
  proximoMarco: MarcoDoCiclo;
  /** Dias corridos de hoje até o próximo marco (0 = hoje). */
  diasAteOMarco: number;
}

const dia = (ano: number, mes: number, d: number) => `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const fimDeFevereiro = (ano: number) => ((ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0 ? 29 : 28);
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

export function etapaDoCiclo(hoje: string): EtapaDoCiclo {
  const ano = Number(hoje.slice(0, 4));
  const pca = { pcaEmElaboracao: ano + 1, pcaEmExecucao: ano };
  const etapa = (id: EtapaDoCiclo['id'], rotulo: string, responsavel: string, marco: MarcoDoCiclo): EtapaDoCiclo => ({
    id, rotulo, responsavel, ...pca, proximoMarco: marco, diasAteOMarco: diasEntre(hoje, marco.data)
  });

  const envio = dia(ano, 2, fimDeFevereiro(ano));
  if (hoje <= envio) return etapa('ELABORACAO', `Elaboração dos DFDs do PCA ${ano + 1}`, 'Áreas requisitantes, com apoio da CGLIC', { rotulo: 'Envio dos DFDs no PGC (prazo interno)', data: envio });
  if (hoje <= dia(ano, 3, 20)) return etapa('DEVOLUCAO', 'Análise e devolução dos DFDs', 'CGLIC', { rotulo: 'Fim da análise e devolução', data: dia(ano, 3, 20) });
  if (hoje <= dia(ano, 4, 1)) return etapa('REENVIO', 'Reenvio dos DFDs corrigidos', 'Áreas requisitantes', { rotulo: 'Formalização dos DFDs (Decreto, art. 10)', data: dia(ano, 4, 1) });
  if (hoje <= dia(ano, 4, 30)) return etapa('CONSOLIDACAO', 'Agregação e consolidação', 'CGLIC', { rotulo: 'Consolidação (Decreto, art. 11)', data: dia(ano, 4, 30) });
  if (hoje <= dia(ano, 5, 15)) return etapa('APROVACAO', `Aprovação do PCA ${ano + 1}`, 'Direção da DGFNSP', { rotulo: 'Aprovação (Decreto, art. 12)', data: dia(ano, 5, 15) });
  if (hoje >= dia(ano, 9, 15) && hoje <= dia(ano, 11, 15)) {
    const marco = hoje < dia(ano, 11, 1)
      ? { rotulo: hoje < dia(ano, 10, 1) ? 'Relatório de riscos de setembro (art. 19)' : 'Relatório de riscos de novembro (art. 19)', data: hoje < dia(ano, 10, 1) ? dia(ano, 9, 30) : dia(ano, 11, 30) }
      : { rotulo: 'Fim da 1ª revisão (Decreto, art. 15)', data: dia(ano, 11, 15) };
    return etapa('REVISAO', `1ª revisão do PCA ${ano + 1}`, 'CGLIC e áreas requisitantes', marco);
  }
  // Execução do PCA do ano: relatórios de riscos em julho, setembro e novembro (art. 19) e, no fim do ano, as não
  // realizadas (art. 19, § 3º).
  const marcos: MarcoDoCiclo[] = [
    { rotulo: 'Relatório de riscos de julho (art. 19)', data: dia(ano, 7, 31) },
    { rotulo: 'Início da 1ª revisão (Decreto, art. 15)', data: dia(ano, 9, 15) },
    { rotulo: 'Relatório de riscos de novembro (art. 19)', data: dia(ano, 11, 30) },
    { rotulo: 'Contratações não realizadas (art. 19, § 3º)', data: dia(ano, 12, 31) }
  ];
  const proximo = marcos.find((m) => m.data >= hoje) ?? marcos[marcos.length - 1];
  return etapa('EXECUCAO', `Execução do PCA ${ano}`, 'CGLIC', proximo);
}
