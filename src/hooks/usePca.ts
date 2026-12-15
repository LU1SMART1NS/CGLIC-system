import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import type { AppRole } from '../types/rbac';
import {
  buscarItensDoDfd,
  definirAreaPca,
  listarAreasPca,
  type AreaDoPca,
  importarCargaPca,
  listarCargasPca,
  listarDfdsDaUasg,
  type CargaRegistrada,
  type DfdDoPca,
  type ItemDoDfd,
  desfazerDevolucaoPca,
  listarAlteracoesDoDfd,
  listarAtasDosItensPca,
  listarContratosDosItensPca,
  listarDevolucoesPca,
  listarItensDoPca,
  registrarDevolucaoPca,
  type AlteracaoDoDfd,
  gravarPlanejamentoPca,
  listarContratacoesPca,
  listarPlanejamentoPca,
  listarAlteracoesDoPublicadoPca,
  listarLeiturasDoPublicadoPca,
  listarPublicadoPca,
  pedirLeituraPcaPublicado,
  listarComprasDaUasg,
  listarPrecosDeReferencia,
  ligarCompraPca,
  pedirLeituraPcaCompras,
  ajustarExecucaoPca,
  buscarInstrumentosParaVincular,
  desvincularContratacaoPca,
  listarAjustesDaExecucaoPca,
  listarVinculosDaExecucaoPca,
  vincularContratacaoPca,
  type InstrumentoParaVincular
} from '../services/pcaService';
import type { AjusteDaExecucao, CompraDaUasg, VinculoDaContratacao } from '../utils/pcaExecucao';
import type { ContratacaoDoPca, PlanejamentoDaContratacao } from '../utils/pcaConsolidacao';
import type { AlteracaoDoPublicado, ItemPublicado, LeituraDoPublicadoPca } from '../utils/pcaPublicado';
import type { AtaDoItemPca, DevolucaoPca, PrecoDeReferencia } from '../utils/pcaDetector';
import type { ContratoDoItemPca } from '../utils/pcaInstrumentos';

/** PCA (migration 333): o gestor de PCA e o coordenador importam; a consulta lê. */
export function podeVerPca(role: AppRole | null | undefined): boolean {
  return role === 'admin' || role === 'gestor_pca' || role === 'leitor';
}

export function podeImportarPca(role: AppRole | null | undefined): boolean {
  return role === 'admin' || role === 'gestor_pca';
}

export const PCA_KEY = ['pca'] as const;

export function usePcaDfdsDaUasg(uasg: string) {
  const { role } = useAuth();
  return useQuery<DfdDoPca[], Error>({
    queryKey: [...PCA_KEY, 'dfds', uasg],
    queryFn: () => listarDfdsDaUasg(uasg),
    enabled: podeVerPca(role) && Boolean(uasg),
    staleTime: 60 * 1000
  });
}

export function usePcaItensDoDfd(uasg: string, numeroDfd: string | null) {
  const { role } = useAuth();
  return useQuery<ItemDoDfd[], Error>({
    queryKey: [...PCA_KEY, 'itens', uasg, numeroDfd],
    queryFn: () => buscarItensDoDfd(uasg, numeroDfd as string),
    enabled: podeVerPca(role) && Boolean(uasg && numeroDfd),
    staleTime: 60 * 1000
  });
}

export function usePcaCargas() {
  const { role } = useAuth();
  return useQuery<CargaRegistrada[], Error>({
    queryKey: [...PCA_KEY, 'cargas'],
    queryFn: () => listarCargasPca(),
    enabled: podeVerPca(role),
    staleTime: 60 * 1000
  });
}

/** Última carga do CSV de um PCA (UASG + ano): data da posição do PGC no Início e na Execução. */
export function usePcaUltimaCarga(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<CargaRegistrada | null, Error>({
    queryKey: [...PCA_KEY, 'cargas', uasg, anoPca],
    queryFn: async () => (await listarCargasPca(1, { uasg, anoPca: anoPca as number }))[0] ?? null,
    enabled: podeVerPca(role) && anoPca !== null,
    staleTime: 60 * 1000
  });
}

/** Prévia e gravação usam a mesma RPC; só a gravação limpa as leituras do PCA. */
export function useImportarCargaPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: importarCargaPca,
    onSuccess: (_r, input) => (input.aplicar ? qc.invalidateQueries({ queryKey: PCA_KEY }) : undefined)
  });
}

export function usePcaAreas() {
  const { role } = useAuth();
  return useQuery<AreaDoPca[], Error>({
    queryKey: [...PCA_KEY, 'areas'],
    queryFn: listarAreasPca,
    enabled: podeVerPca(role),
    staleTime: 60 * 1000
  });
}

/** Ligar a área muda a sigla nos DFDs e itens: limpa todas as leituras do PCA e o "em uso" das unidades internas. */
export function useDefinirAreaPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: definirAreaPca,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PCA_KEY });
      void qc.invalidateQueries({ queryKey: ['internal-departments'] });
    }
  });
}

// Entrega 2 (migration 338): triagem e devolução.

/** Itens do PCA inteiro (UASG + ano), base do detector. */
export function usePcaItensDoPca(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<ItemDoDfd[], Error>({
    queryKey: [...PCA_KEY, 'itens-do-pca', uasg, anoPca],
    queryFn: () => listarItensDoPca(uasg, anoPca as number),
    enabled: podeVerPca(role) && Boolean(uasg && anoPca),
    staleTime: 60 * 1000
  });
}

/** Itens do PCA com ata vigente no ano do PCA e com saldo (Q8 e Atas e contratos). */
export function usePcaAtasDosItens(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<AtaDoItemPca[], Error>({
    queryKey: [...PCA_KEY, 'atas-dos-itens', uasg, anoPca],
    queryFn: () => listarAtasDosItensPca(uasg, anoPca as number),
    enabled: podeVerPca(role) && Boolean(uasg && anoPca),
    staleTime: 5 * 60 * 1000
  });
}

/** Itens do PCA com contrato vigente no ano do PCA (Atas e contratos; migration 339). */
export function usePcaContratosDosItens(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<ContratoDoItemPca[], Error>({
    queryKey: [...PCA_KEY, 'contratos-dos-itens', uasg, anoPca],
    queryFn: () => listarContratosDosItensPca(uasg, anoPca as number),
    enabled: podeVerPca(role) && Boolean(uasg && anoPca),
    staleTime: 5 * 60 * 1000
  });
}

export function usePcaDevolucoes(uasg: string) {
  const { role } = useAuth();
  return useQuery<DevolucaoPca[], Error>({
    queryKey: [...PCA_KEY, 'devolucoes', uasg],
    queryFn: () => listarDevolucoesPca(uasg),
    enabled: podeVerPca(role) && Boolean(uasg),
    staleTime: 60 * 1000
  });
}

export function usePcaAlteracoesDoDfd(uasg: string, numeroDfd: string | null) {
  const { role } = useAuth();
  return useQuery<AlteracaoDoDfd[], Error>({
    queryKey: [...PCA_KEY, 'alteracoes', uasg, numeroDfd],
    queryFn: () => listarAlteracoesDoDfd(uasg, numeroDfd as string),
    enabled: podeVerPca(role) && Boolean(uasg && numeroDfd),
    staleTime: 60 * 1000
  });
}

export function useRegistrarDevolucaoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: registrarDevolucaoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'devolucoes'] })
  });
}

export function useDesfazerDevolucaoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: desfazerDevolucaoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'devolucoes'] })
  });
}

// Entrega 3 (migration 340): consolidação.

export function usePcaContratacoes(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<ContratacaoDoPca[], Error>({
    queryKey: [...PCA_KEY, 'contratacoes', uasg, anoPca],
    queryFn: () => listarContratacoesPca(uasg, anoPca as number),
    enabled: podeVerPca(role) && Boolean(uasg && anoPca),
    staleTime: 60 * 1000
  });
}

export function usePcaPlanejamento(uasg: string) {
  const { role } = useAuth();
  return useQuery<PlanejamentoDaContratacao[], Error>({
    queryKey: [...PCA_KEY, 'planejamento', uasg],
    queryFn: () => listarPlanejamentoPca(uasg),
    enabled: podeVerPca(role) && Boolean(uasg),
    staleTime: 60 * 1000
  });
}

export function useGravarPlanejamentoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: gravarPlanejamentoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'planejamento'] })
  });
}

/** PCA publicado (migration 341): itens, alterações e leituras do servidor de uma UASG e ano. */
export function usePcaPublicado(uasg: string, anoPca: number | null) {
  const { role } = useAuth();
  const ativo = podeVerPca(role) && Boolean(uasg && anoPca);
  const itens = useQuery<ItemPublicado[], Error>({
    queryKey: [...PCA_KEY, 'publicado', uasg, anoPca],
    queryFn: () => listarPublicadoPca(uasg, anoPca as number),
    enabled: ativo,
    staleTime: 5 * 60 * 1000
  });
  const alteracoes = useQuery<AlteracaoDoPublicado[], Error>({
    queryKey: [...PCA_KEY, 'publicado-alteracoes', uasg, anoPca],
    queryFn: () => listarAlteracoesDoPublicadoPca(uasg, anoPca as number),
    enabled: ativo,
    staleTime: 5 * 60 * 1000
  });
  const leituras = useQuery<LeituraDoPublicadoPca[], Error>({
    queryKey: [...PCA_KEY, 'publicado-leituras', uasg, anoPca],
    queryFn: () => listarLeiturasDoPublicadoPca(uasg, anoPca as number),
    enabled: ativo,
    staleTime: 60 * 1000
  });
  return { itens, alteracoes, leituras };
}

export function usePedirLeituraPcaPublicado() {
  return useMutation({ mutationFn: pedirLeituraPcaPublicado });
}

/** Execução (migration 343): situação ajustada pela gestora e vínculos com a ata ou o contrato, da UASG. */
export function usePcaExecucaoGravada(uasg: string) {
  const { role } = useAuth();
  const ativo = podeVerPca(role) && Boolean(uasg);
  const ajustes = useQuery<AjusteDaExecucao[], Error>({
    queryKey: [...PCA_KEY, 'execucao-ajustes', uasg],
    queryFn: () => listarAjustesDaExecucaoPca(uasg),
    enabled: ativo,
    staleTime: 60 * 1000
  });
  const vinculos = useQuery<VinculoDaContratacao[], Error>({
    queryKey: [...PCA_KEY, 'execucao-vinculos', uasg],
    queryFn: () => listarVinculosDaExecucaoPca(uasg),
    enabled: ativo,
    staleTime: 60 * 1000
  });
  return { ajustes, vinculos };
}

export function useAjustarExecucaoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ajustarExecucaoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'execucao-ajustes'] })
  });
}

export function useVincularContratacaoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: vincularContratacaoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'execucao-vinculos'] })
  });
}

export function useDesvincularContratacaoPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: desvincularContratacaoPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'execucao-vinculos'] })
  });
}

/** Busca da janela "Ligar ata ou contrato" (3 letras ou mais). */
export function useBuscarInstrumentosParaVincular(termo: string) {
  const { role } = useAuth();
  const t = termo.trim();
  return useQuery<InstrumentoParaVincular[], Error>({
    queryKey: [...PCA_KEY, 'instrumentos-busca', t],
    queryFn: () => buscarInstrumentosParaVincular(t),
    enabled: podeImportarPca(role) && t.length >= 3,
    staleTime: 60 * 1000
  });
}

/** Compras da UASG publicadas no ano do PCA, com a ligação da gestora (entrega 6b, migration 347). */
export function usePcaComprasDaUasg(uasg: string, ano: number | null) {
  const { role } = useAuth();
  return useQuery<CompraDaUasg[], Error>({
    queryKey: [...PCA_KEY, 'compras-da-uasg', uasg, ano],
    queryFn: () => listarComprasDaUasg(uasg, ano as number),
    enabled: podeVerPca(role) && Boolean(uasg && ano),
    staleTime: 60 * 1000
  });
}

export function useLigarCompraPca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ligarCompraPca,
    onSuccess: () => qc.invalidateQueries({ queryKey: [...PCA_KEY, 'compras-da-uasg'] })
  });
}

export function usePedirLeituraPcaCompras() {
  return useMutation({ mutationFn: pedirLeituraPcaCompras });
}

/** Preço do mesmo item no PCA de outros órgãos (entrega 6c, migration 348): Q10 e a coluna Referência. */
export function usePcaPrecosDeReferencia(anoPca: number | null) {
  const { role } = useAuth();
  return useQuery<PrecoDeReferencia[], Error>({
    queryKey: [...PCA_KEY, 'precos-de-referencia', anoPca],
    queryFn: () => listarPrecosDeReferencia(anoPca as number),
    enabled: podeVerPca(role) && Boolean(anoPca),
    staleTime: 10 * 60 * 1000
  });
}
