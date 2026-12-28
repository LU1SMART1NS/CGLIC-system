import { useMemo } from 'react';
import { DEMANDANTE_ROLE_ID } from '../types/user';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useUsers } from './useUsers';
import { podeSerFiscal } from '../utils/fiscalizacao';
import {
  definirFiscalizacaoContrato,
  definirResponsavelEntregas,
  encerrarEntregas,
  dividirEntrega,
  fetchEntregasDoPedido,
  fetchEntregasDasEmendas,
  fetchEntregasFiscalizacao,
  fetchMovimentosDaEntrega,
  mudarEtapaEntregas,
  corrigirEtapaEntregas,
  voltarEtapaEntrega,
  trocarBeneficiarioEntrega,
  repartirEntregaEntreBeneficiarios,
  incluirEntregasContrato,
  type EntregaDaLinha,
  type EntregaFiscalizacao,
  type MovimentoEntrega,
  fetchContratosFiscalizacao,
  registrarProcessoFiscalizacao,
  registrarAutuacaoFiscalizacao,
  registrarRecebimentoOrdem,
  prorrogarPrazoEntregas,
  definirPrazoDoContrato,
  definirPrazoDeRecebimento,
  registrarComissaoRecebimento,
  registrarOcorrencia,
  fetchPrazoDeSubstituicao,
  type ContratoFiscalizacao,
  type DefinirFiscalizacaoInput,
  desfazerTransferenciaFiscal,
  fetchTransferenciasFiscal,
  transferirContratosFiscal,
  transferirContratosFiscalTemporaria,
  type TransferenciaFiscal,
  definirProgramaDasEntregas,
  excluirProgramaFiscalizacao,
  fetchProgramasFiscalizacao,
  salvarProgramaFiscalizacao,
  type ProgramaFiscalizacao,
  fetchItensDaAtaDoContrato,
  ligarItensAoItemDaAta,
  ligarItensAoBeneficiario,
  type ItemDaAtaDoContrato
} from '../services/fiscalizacaoService';

export const FISCALIZACAO_CONTRATOS_KEY = ['fiscalizacao', 'contratos'] as const;
export const FISCALIZACAO_ENTREGAS_KEY = ['fiscalizacao', 'entregas'] as const;
export const FISCALIZACAO_TRANSFERENCIAS_KEY = ['fiscalizacao', 'transferencias'] as const;
export const FISCALIZACAO_PROGRAMAS_KEY = ['fiscalizacao', 'programas'] as const;

/** Quem lê a fiscalização (fiscalizacao.view, migration 259). */
export function podeVerFiscalizacao(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'gestor_fiscalizacao' || role === 'gestor' || role === 'leitor';
}

/** Contratos com a situação da fiscalização (decisão do coordenador ou padrão). */
export function useContratosFiscalizacao({ enabled = true }: { enabled?: boolean } = {}) {
  const { role } = useAuth();
  return useQuery<ContratoFiscalizacao[], Error>({
    queryKey: FISCALIZACAO_CONTRATOS_KEY,
    queryFn: fetchContratosFiscalizacao,
    enabled: enabled && podeVerFiscalizacao(role),
    staleTime: 60 * 1000
  });
}

/** A fiscalização de um contrato (mesma consulta e cache da lista). */
export function useFiscalizacaoDoContrato(contractKey: string | null | undefined) {
  const consulta = useContratosFiscalizacao();
  const contrato = useMemo(() => (contractKey ? (consulta.data ?? []).find((c) => c.contractKey === contractKey) ?? null : null), [consulta.data, contractKey]);
  return { consulta, contrato };
}

/**
 * Servidores ativos para a Fiscalização. `fiscais`: quem pode receber contratos (Gestor de Fiscalização e Coordenador —
 * o banco aceita os mesmos). `servidores`: todos os ativos, com o perfil, para mostrar quem já tem contrato como fiscal
 * mesmo com outro perfil (fiscaisVisiveis / cargaPorFiscal).
 */
export function useFiscaisAtivos() {
  const usuarios = useUsers();
  const { fiscais, servidores } = useMemo(() => {
    const ativos = (usuarios.data ?? [])
      .filter((u) => u.ativo && u.perfil !== DEMANDANTE_ROLE_ID)
      .map((u) => ({ id: u.id, nome: u.nome, perfil: u.perfil as string }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return { servidores: ativos, fiscais: ativos.filter((u) => podeSerFiscal(u.perfil)) };
  }, [usuarios.data]);
  return { fiscais, servidores, consulta: usuarios };
}

export function useDefinirFiscalizacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DefinirFiscalizacaoInput) => definirFiscalizacaoContrato(input),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY }), qc.invalidateQueries({ queryKey: FISCALIZACAO_ENTREGAS_KEY })])
  });
}

export function useRegistrarProcessoFiscalizacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { contractKey: string; processoSei: string; autuadoEm: string }) => registrarProcessoFiscalizacao(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY })
  });
}

export function useRegistrarAutuacaoFiscalizacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { contractKey: string; processoNup: string; autuadoEm: string }) => registrarAutuacaoFiscalizacao(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY })
  });
}

/** Entregas de um contrato (ou de todos, sem contrato). */
export function useEntregasFiscalizacao(contractKey?: string | null, { enabled = true }: { enabled?: boolean } = {}) {
  const { role } = useAuth();
  return useQuery<EntregaFiscalizacao[], Error>({
    queryKey: [...FISCALIZACAO_ENTREGAS_KEY, contractKey ?? 'todas'],
    queryFn: () => fetchEntregasFiscalizacao(contractKey ?? null),
    enabled: enabled && podeVerFiscalizacao(role),
    // A lista de todos (~4.000 itens, ~5,6 MB) vale 5 min, como o padrão do sistema; a de um contrato, 1 min. As
    // gravações da Fiscalização invalidam a chave, então o que o próprio usuário grava aparece na hora (10/12/2026).
    staleTime: contractKey ? 60 * 1000 : 5 * 60 * 1000
  });
}

export function useMovimentosDaEntrega(entregaId: string | null) {
  return useQuery<MovimentoEntrega[], Error>({
    queryKey: [...FISCALIZACAO_ENTREGAS_KEY, 'movimentos', entregaId],
    queryFn: () => fetchMovimentosDaEntrega(entregaId as string),
    enabled: Boolean(entregaId)
  });
}

function useMutacaoDeEntregas<I>(fn: (input: I) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: FISCALIZACAO_ENTREGAS_KEY })
  });
}

export const useMudarEtapaEntregas = () => useMutacaoDeEntregas(mudarEtapaEntregas);
export const useCorrigirEtapaEntregas = () => useMutacaoDeEntregas(corrigirEtapaEntregas);
export const useVoltarEtapaEntrega = () => useMutacaoDeEntregas(voltarEtapaEntrega);
export const useTrocarBeneficiarioEntrega = () => useMutacaoDeEntregas(trocarBeneficiarioEntrega);
export const useRepartirEntregaEntreBeneficiarios = () => useMutacaoDeEntregas(repartirEntregaEntreBeneficiarios);
export const useDividirEntrega = () => useMutacaoDeEntregas(dividirEntrega);
export const useIncluirEntregasContrato = () => useMutacaoDeEntregas(incluirEntregasContrato);
export const useDefinirResponsavelEntregas = () => useMutacaoDeEntregas(definirResponsavelEntregas);
export const useEncerrarEntregas = () => useMutacaoDeEntregas(encerrarEntregas);
export const useRegistrarRecebimentoOrdem = () => useMutacaoDeEntregas(registrarRecebimentoOrdem);
export const useProrrogarPrazoEntregas = () => useMutacaoDeEntregas(prorrogarPrazoEntregas);
export const useRegistrarComissaoRecebimento = () => useMutacaoDeEntregas(registrarComissaoRecebimento);
export const useRegistrarOcorrencia = () => useMutacaoDeEntregas(registrarOcorrencia);
/** Prazo de substituição do contrato (TR das atas), para a faixa do Contrato 360 e a recusa. */
export function usePrazoDeSubstituicao(contractKey: string | null | undefined) {
  return useQuery({
    queryKey: [...FISCALIZACAO_CONTRATOS_KEY, 'substituicao', contractKey],
    queryFn: () => fetchPrazoDeSubstituicao(contractKey!),
    enabled: Boolean(contractKey),
    staleTime: 10 * 60 * 1000
  });
}
export function useDefinirPrazoDoContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: definirPrazoDoContrato,
    onSuccess: () => qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY })
  });
}

export function useDefinirPrazoDeRecebimento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: definirPrazoDeRecebimento,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY });
      qc.invalidateQueries({ queryKey: ['fiscalizacao'] });
    }
  });
}

/** Ausências de fiscal em curso (migration 261). */
export function useTransferenciasFiscalizacao() {
  const { role } = useAuth();
  return useQuery<TransferenciaFiscal[], Error>({
    queryKey: FISCALIZACAO_TRANSFERENCIAS_KEY,
    queryFn: fetchTransferenciasFiscal,
    enabled: podeVerFiscalizacao(role),
    staleTime: 60 * 1000
  });
}

/** Transferir e desfazer mexem no fiscal dos contratos: recarrega contratos, entregas e ausências. */
function useMutacaoDeFiscal<I, R>(fn: (input: I) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: FISCALIZACAO_CONTRATOS_KEY }),
        qc.invalidateQueries({ queryKey: FISCALIZACAO_ENTREGAS_KEY }),
        qc.invalidateQueries({ queryKey: FISCALIZACAO_TRANSFERENCIAS_KEY })
      ])
  });
}

export const useTransferirContratosFiscal = () => useMutacaoDeFiscal(transferirContratosFiscal);
export const useTransferirFiscalTemporaria = () => useMutacaoDeFiscal(transferirContratosFiscalTemporaria);
export const useDesfazerTransferenciaFiscal = () => useMutacaoDeFiscal(desfazerTransferenciaFiscal);

/**
 * Entregas das linhas de um pedido de emenda, por linha (régua do Pedido 360). Lê quem tem fiscalizacao.view, inclusive
 * o gestor de emendas; sem permissão ou com falha, a régua segue pelas notas (o mapa vem vazio).
 */
export function useEntregasDoPedido(pedidoId: string | null | undefined) {
  const { role } = useAuth();
  const ler = role === 'admin' || role === 'gestor_emendas' || role === 'gestor_fiscalizacao' || role === 'gestor' || role === 'leitor';
  const consulta = useQuery<EntregaDaLinha[], Error>({
    queryKey: [...FISCALIZACAO_ENTREGAS_KEY, 'pedido', pedidoId],
    queryFn: () => fetchEntregasDoPedido(pedidoId as string),
    enabled: Boolean(pedidoId) && ler,
    staleTime: 60 * 1000
  });
  const porLinha = useMemo(() => {
    const m = new Map<string, EntregaDaLinha[]>();
    for (const e of consulta.data ?? []) m.set(e.linhaId, [...(m.get(e.linhaId) ?? []), e]);
    return m;
  }, [consulta.data]);
  return { consulta, porLinha };
}

/**
 * Entregas de todas as linhas de pedidos de emenda, por linha (listas de Emendas, Início, Parlamentar e Emenda 360).
 * Mesmo acesso da régua do Pedido 360; sem permissão ou com falha, o mapa vem vazio e as telas seguem pelas notas.
 */
export function useEntregasDasEmendas({ enabled = true }: { enabled?: boolean } = {}) {
  const { role } = useAuth();
  const ler = role === 'admin' || role === 'gestor_emendas' || role === 'gestor_fiscalizacao' || role === 'gestor' || role === 'leitor';
  const consulta = useQuery({
    queryKey: [...FISCALIZACAO_ENTREGAS_KEY, 'emendas'],
    queryFn: fetchEntregasDasEmendas,
    enabled: enabled && ler,
    staleTime: 60 * 1000
  });
  const porLinha = useMemo(() => {
    const m = new Map<string, EntregaDaLinha[]>();
    for (const e of consulta.data ?? []) m.set(e.linhaId, [...(m.get(e.linhaId) ?? []), e]);
    return m;
  }, [consulta.data]);
  return { consulta, porLinha };
}

/** Programas da Fiscalização (migration 265): cadastro em Ajustes › Fiscalização › Programas. */
export function useProgramasFiscalizacao() {
  const { role } = useAuth();
  return useQuery<ProgramaFiscalizacao[], Error>({
    queryKey: FISCALIZACAO_PROGRAMAS_KEY,
    queryFn: fetchProgramasFiscalizacao,
    enabled: podeVerFiscalizacao(role),
    staleTime: 60 * 1000
  });
}

function useMutacaoDePrograma<I, R>(fn: (input: I) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: FISCALIZACAO_PROGRAMAS_KEY }), qc.invalidateQueries({ queryKey: FISCALIZACAO_ENTREGAS_KEY })])
  });
}

export const useSalvarProgramaFiscalizacao = () => useMutacaoDePrograma(salvarProgramaFiscalizacao);
export const useExcluirProgramaFiscalizacao = () => useMutacaoDePrograma(excluirProgramaFiscalizacao);
export const useDefinirProgramaDasEntregas = () => useMutacaoDePrograma(definirProgramaDasEntregas);

/** Itens da ata ligados ao contrato (para ligar os itens da planilha, migration 268). */
export function useItensDaAtaDoContrato(contractKey: string | null | undefined) {
  return useQuery<ItemDaAtaDoContrato[], Error>({
    queryKey: ['fiscalizacao', 'itens-da-ata', contractKey],
    queryFn: () => fetchItensDaAtaDoContrato(contractKey as string),
    enabled: Boolean(contractKey),
    staleTime: 5 * 60 * 1000
  });
}

export const useLigarItensAoItemDaAta = () => useMutacaoDeEntregas(async (input: { ids: string[]; itemKey: string }) => { await ligarItensAoItemDaAta(input); });

/** Ligar ao cadastro também muda as outras grafias do beneficiário (Emendas): recarrega os dois. */
export function useLigarItensAoBeneficiario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ligarItensAoBeneficiario,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: FISCALIZACAO_ENTREGAS_KEY });
      void qc.invalidateQueries({ queryKey: ['emendas', 'beneficiarios'] });
    }
  });
}
