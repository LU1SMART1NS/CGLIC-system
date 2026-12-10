import React from 'react';
import { useIsFetching, useQueries, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { CarteiraFilterBar, carteiraCounter } from '../../carteira/CarteiraFilterBar';
import { CarteiraFilterButton } from '../../carteira/CarteiraFilterButton';
import { CarteiraSegmentTabs } from '../../carteira/CarteiraSegmentTabs';
import { CarteiraNoResults } from '../../carteira/CarteiraNoResults';
import { EmptyState } from '../../../design-system/components/EmptyState';
import { CarteiraPagination } from '../../carteira/CarteiraPagination';
import { CarteiraSortHeader } from '../../carteira/CarteiraSortHeader';
import { CarteiraIdLink } from '../../carteira/CarteiraRowLink';
import { carteiraFornecedor, carteiraTableShell, carteiraTd, carteiraTh } from '../../carteira/carteiraStyles';
import { hasActiveCarteiraFilters, useCarteiraFilters, type CarteiraFilterSchema } from '../../carteira/carteiraFilters';
import { useCarteiraPagination } from '../../carteira/useCarteiraPagination';
import { useCarteiraSort, type CarteiraSortColumn } from '../../carteira/useCarteiraSort';
import { ActionButton, AppButton, NoticeBar } from '../../../design-system';
import { useConfirmDialog } from '../../../design-system/components/ConfirmDialog';
import { useToast } from '../../../design-system/components/Toast';
import { useConfirmarContratoSemAta, useDesfazerContratoSemAta } from '../../../hooks/useContratosSemAta';
import { useDescartarAta } from '../../../hooks/useDescartesAtaContrato';
import { useNavigateWithOrigin } from '../../../hooks/useDetailOrigin';
import { useVinculoEmMassa } from '../../../hooks/useVinculoEmMassa';
import { fetchContractItemQuantities, type ContractItemQuantities } from '../../../services/contractItemsService';
import type { ContratoSemAtaConfirmacao } from '../../../services/contratoSemAtaService';
import type { PlanoVinculo } from '../../../services/vinculoEmMassaService';
import type { ContractDashboardRecord } from '../../../types';
import { formatDateBR } from '../../../utils/format';
import type { MotivoVinculoManual } from '../../../services/vinculoAutomaticoService';
import { ROTULO_TIPO_MOTIVO, textoMotivoDaFila, type EstadoMotivos, type TextoMotivo, type TipoMotivo } from '../../../utils/vinculoAutomatico';
import { ConferenciaAtaModal } from './ConferenciaAtaModal';
import type { AtaSugerida, FilaAta, ItemFila, MotivoSugestao, PendenciasDistribuicao } from './contratosSemAta';
import { DescartadosLista } from './DescartadosLista';
import { EscolherAtaModal } from './EscolherAtaModal';
import { SELECIONADA_BG, SelecaoCell, SelecaoHeaderCell, useSelecaoFila } from './DistribuicaoSelecao';
import { contemBusca, PAGE_SIZE, TODAS } from './filaComum';
import {
  efeitoGestorDoVinculo,
  efeitoGestorVariasAtas,
  ordemDasAtas,
  preverVinculoVariasAtas,
  semZeros,
  textoItemQtd,
  type EfeitoGestorVariasAtas,
  type ItemDaAta,
  type PrevisaoVariasAtas
} from './vinculoEmMassa';
import { useAllAtaManagers } from '../../../hooks/useAtaManagers';

/** Mesma chave do hook useContractItemQuantities: a consulta é compartilhada com o modal "Vincular Contrato". */
const chaveApi = (c: Pick<ContractDashboardRecord, 'uasg' | 'numero' | 'ano'>) => `${c.uasg}-${c.numero}-${c.ano}`;

/**
 * ATA_PROVAVEL: mesma compra e mesmo fornecedor de uma ou mais atas (candidato ao vínculo em lote);
 * PARCIAL: só a compra ou só o fornecedor batem; SEM_PISTA: nenhuma ata parecida;
 * NAO_PERTENCE: o coordenador marcou que o contrato não veio de ata. Sem gestor, continua na lista principal até
 * receber um; com gestor, só aparece quando escolhido no filtro.
 */
type Grupo = 'ATA_PROVAVEL' | 'PARCIAL' | 'SEM_PISTA' | 'NAO_PERTENCE';

const ROTULO_GRUPO: Record<Grupo, string> = {
  ATA_PROVAVEL: 'Ata provável',
  PARCIAL: 'Pista parcial',
  SEM_PISTA: 'Sem ata provável',
  NAO_PERTENCE: 'Não pertence a ata'
};

const ROTULO_MOTIVO: Record<MotivoSugestao, string> = {
  COMPRA_E_FORNECEDOR: 'mesma compra e fornecedor',
  COMPRA: 'mesma compra',
  FORNECEDOR: 'mesmo fornecedor'
};

type Linha = ItemFila & {
  grupo: Grupo;
  /** Atas com mesma compra e fornecedor. */
  fortes: AtaSugerida[];
};

interface Filtros {
  busca: string;
  situacao: string;
  gestor: string;
  motivo: string;
}

const SCHEMA: CarteiraFilterSchema<Filtros> = {
  busca: { param: 'busca', default: '' },
  situacao: { param: 'situacao', default: TODAS, values: [TODAS, 'ATA_PROVAVEL', 'PARCIAL', 'SEM_PISTA', 'NAO_PERTENCE'] },
  gestor: { param: 'gestor', default: TODAS },
  motivo: { param: 'motivo', default: TODAS, values: [TODAS, 'GESTOR', 'DADO', 'EQUIPE'] }
};

const SEM_GESTOR_DA_ATA = '__SEM_GESTOR__';

const COLUNAS: Record<string, CarteiraSortColumn<Linha>> = {
  contrato: { value: (l) => l.numero },
  ata: { value: (l) => (l.fortes[0] ?? l.sugestoes[0])?.numeroAta }
};

const chave = (l: Linha) => l.contractKey;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Resultado da conferência pela API, numa linha curta embaixo da ata. */
const StatusApi: React.FC<{ previsao: PrevisaoVariasAtas; testId: string; parcial?: boolean }> = ({ previsao, testId, parcial }) => {
  if (previsao.status === 'CONFERINDO') {
    return (
      <span data-testid={testId} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: '#64748b' }}>
        <Loader2 size={11} className="animate-spin" aria-hidden="true" /> Conferindo na API...
      </span>
    );
  }
  if (previsao.status === 'PRONTO') {
    const itens = previsao.porAta.flatMap((p) => p.itens);
    const texto = parcial
      ? `Vínculo parcial: falta ${itens.length === 1 ? 'o item' : 'os itens'} ${itens.map((i) => semZeros(i.numeroItem)).join(', ')}`
      : previsao.porAta.length > 1
        ? `Pronto: ${previsao.porAta.length} atas, ${itens.length} itens confirmados`
        : itens.length === 1
          ? `Item ${semZeros(itens[0].numeroItem)} · Qtd ${itens[0].quantidade != null ? itens[0].quantidade.toLocaleString('pt-BR') : '—'}`
          : `${itens.length} itens confirmados`;
    return (
      <span data-testid={testId} title={itens.map(textoItemQtd).join('\n')} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: 'var(--color-success-text)' }}>
        <CheckCircle2 size={11} aria-hidden="true" /> {texto}
      </span>
    );
  }
  return (
    <span data-testid={testId} style={{ fontSize: '0.75rem', color: 'var(--color-warning-text)', fontWeight: 600 }}>
      {previsao.motivo}
    </span>
  );
};

interface ContratosSemVinculoFilaProps {
  pendencias: PendenciasDistribuicao;
  confirmacoes: Record<string, ContratoSemAtaConfirmacao>;
  /** Vincula contrato à ata (coordenador e gestor); o leitor consulta. */
  podeAgir: boolean;
  /** Decide pelo contrato: descartar ata, marcar "não pertence", atribuir gestor (só o coordenador). Padrão: igual a `podeAgir`. */
  podeDecidir?: boolean;
  /** Abre o "Para quem atribuo?" para os contratos. */
  onAtribuir: (itens: ItemFila[], done?: () => void) => void;
  /** Itens da ata no banco (a previsão do vínculo cruza com os itens do contrato na API). */
  itensDaAta: (numeroAta: string, uasg: string) => ItemDaAta[];
  /** Dados completos da ata, para o painel de conferência. */
  ataDe: (numeroAta: string, uasg: string) => FilaAta | undefined;
  /** Todas as atas do catálogo (inclusive encerradas), para o "Escolher ata". */
  atas: FilaAta[];
  /** Por que o vínculo automático (migration 95) deixou cada contrato para a equipe, por chave do contrato. */
  motivos?: ReadonlyMap<string, MotivoVinculoManual>;
  /** Como está a leitura dos motivos: enquanto carrega ou se falhou, a linha não diz que o sistema vai vincular. */
  motivosEstado?: EstadoMotivos;
  /** Tenta ler os motivos de novo (aviso quando a leitura falhou). */
  onRelerMotivos?: () => void;
}

/**
 * Contratos sem vínculo: uma fila só para a pergunta "este contrato pertence a qual ata, ou a nenhuma?". Primeiro os
 * que têm ata provável (mesma compra e fornecedor; os que a API confirma entram no vínculo em lote), depois os de pista
 * parcial e os sem pista (o coordenador confere a ata ou marca "não pertence a nenhuma ata" e escolhe o gestor). O nome
 * da ata abre o painel de conferência; descartar tira a ata das sugestões do contrato.
 */
export const ContratosSemVinculoFila: React.FC<ContratosSemVinculoFilaProps> = ({ pendencias, confirmacoes, podeAgir, podeDecidir = podeAgir, onAtribuir, itensDaAta, ataDe: ataCompleta, atas, motivos, motivosEstado = 'OK', onRelerMotivos }) => {
  const navigate = useNavigateWithOrigin();
  const queryClient = useQueryClient();
  const confirmDialog = useConfirmDialog();
  const toast = useToast();
  const { filters, setFilter, resetFilters } = useCarteiraFilters(SCHEMA);
  // A situação fica no trilho: "Limpar" da barra aparece só pelos demais filtros.
  const hasActive = hasActiveCarteiraFilters(SCHEMA, { ...filters, situacao: TODAS });
  const lote = useVinculoEmMassa();
  const descartar = useDescartarAta();
  const confirmar = useConfirmarContratoSemAta();
  const desfazer = useDesfazerContratoSemAta();
  const [ataEscolhida, setAtaEscolhida] = React.useState<Record<string, string>>({});
  const [conferindo, setConferindo] = React.useState<{ item: ItemFila; ata: FilaAta } | null>(null);
  // "Escolher ata": contrato cuja ata não foi sugerida; a ata escolhida segue para a mesma conferência.
  const [escolhendo, setEscolhendo] = React.useState<ItemFila | null>(null);
  const descartadasDe = React.useCallback(
    (contractKey: string) => new Set(pendencias.descartados.filter((d) => d.contractKey === contractKey).map((d) => d.ataKey)),
    [pendencias.descartados]
  );
  const descartadasDoEscolhido = React.useMemo(() => (escolhendo ? descartadasDe(escolhendo.contractKey) : new Set<string>()), [escolhendo, descartadasDe]);

  const todas = React.useMemo<Linha[]>(() => {
    const comFortes = (i: ItemFila, grupo: Grupo): Linha => ({ ...i, grupo, fortes: i.sugestoes.filter((s) => s.motivo === 'COMPRA_E_FORNECEDOR') });
    return [
      ...pendencias.aVincular.map((i) => comFortes(i, 'ATA_PROVAVEL')),
      ...pendencias.precisamDecisao.map((i) => comFortes(i, i.sugestoes.length > 0 ? 'PARCIAL' : 'SEM_PISTA')),
      ...pendencias.naoPertencem.map((i) => comFortes(i, 'NAO_PERTENCE'))
    ];
  }, [pendencias]);
  // "Não pertence a ata" sem gestor ainda é pendência (falta escolher o gestor): fica na lista principal.
  const pendentes = React.useMemo(() => todas.filter((l) => l.grupo !== 'NAO_PERTENCE' || !l.gestorNome), [todas]);
  // Sem escolha de situação, os pendentes; com escolha, o grupo escolhido (inclusive os marcados com gestor).
  const universo = filters.situacao === TODAS ? pendentes : todas.filter((l) => l.grupo === filters.situacao);

  /** Ata que o vínculo usaria: a única provável, a escolhida na linha quando há várias, ou a da pista parcial. */
  const ataDaLinha = React.useCallback(
    (l: Linha): AtaSugerida | undefined =>
      l.fortes.find((s) => `${s.numeroAta}|${s.uasg}` === ataEscolhida[l.contractKey]) ?? l.fortes[0] ?? l.sugestoes[0],
    [ataEscolhida]
  );
  const conferir = (l: Linha, s?: AtaSugerida) => {
    const alvo = s ?? ataDaLinha(l);
    const ata = alvo && ataCompleta(alvo.numeroAta, alvo.uasg);
    if (ata) setConferindo({ item: l, ata });
  };

  const gestoresDasAtas = React.useMemo(
    () => Array.from(new Set(pendentes.flatMap((l) => l.fortes.map((s) => s.gestorNome).filter((g): g is string => Boolean(g))))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [pendentes]
  );
  const temAtaSemGestor = pendentes.some((l) => l.fortes.some((s) => !s.gestorNome));
  const contagem = (g: Grupo) => todas.filter((l) => l.grupo === g).length;

  /** Por que o contrato ficou para a equipe (coluna e filtro "Motivo"). */
  const motivoDe = React.useCallback(
    (l: Linha): TextoMotivo => {
      const s = l.fortes[0] ?? l.sugestoes[0];
      return textoMotivoDaFila(motivos?.get(l.contractKey), l.grupo, {
        numeroAta: s?.numeroAta,
        gestorAta: s?.gestorNome,
        gestorContrato: l.gestorNome,
        vinculoParcial: Boolean(l.atasVinculadas?.length),
        motivos: motivosEstado,
        marcaDesfeita: l.marcaDesfeita
      });
    },
    [motivos, motivosEstado]
  );
  // Depois de vincular (aqui ou na conferência), a lista só muda quando os vínculos e a carteira recarregam.
  const atualizandoLista =
    useIsFetching({ queryKey: ['all-arp-item-contract-links'] }) + useIsFetching({ queryKey: ['management-dashboard'] }) + useIsFetching({ queryKey: ['contratos-sem-ata'] }) > 0;
  const contagemMotivo = (t: TipoMotivo) => universo.filter((l) => motivoDe(l).tipo === t).length;

  const filtradas = React.useMemo(
    () =>
      universo.filter((l) => {
        if (filters.motivo !== TODAS && motivoDe(l).tipo !== filters.motivo) return false;
        if (filters.gestor !== TODAS) {
          const bate = l.fortes.some((s) => (filters.gestor === SEM_GESTOR_DA_ATA ? !s.gestorNome : s.gestorNome === filters.gestor));
          if (!bate) return false;
        }
        return contemBusca(filters.busca, l.numero, l.fornecedorNome, l.fornecedorCnpj, l.objeto, ...l.sugestoes.map((s) => s.numeroAta), ...l.sugestoes.map((s) => s.gestorNome));
      }),
    [universo, filters, motivoDe]
  );
  const { sorted, sortKey, sortDir, toggle } = useCarteiraSort(filtradas, COLUNAS);
  const { currentPage, setPage, pageItems } = useCarteiraPagination(sorted, chave, PAGE_SIZE);
  const sort = { activeKey: sortKey, activeDir: sortDir, onSort: toggle };

  // Itens do contrato na API oficial, só das linhas da página com ata provável que tem itens: é a conferência do lote.
  const paraConsultar = React.useMemo(
    () => pageItems.filter((l) => l.grupo === 'ATA_PROVAVEL' && l.fortes.some((s) => itensDaAta(s.numeroAta, s.uasg).length > 0)),
    [pageItems, itensDaAta]
  );
  const consultas = useQueries({
    queries: paraConsultar.map((l) => ({
      queryKey: ['contract-item-quantities', chaveApi(l.contract)] as const,
      queryFn: () => fetchContractItemQuantities(l.contract),
      staleTime: 10 * 60 * 1000,
      retry: 1
    }))
  });
  const consultaPorContrato = React.useMemo(() => new Map(paraConsultar.map((l, i) => [l.contractKey, consultas[i]])), [paraConsultar, consultas]);

  /**
   * Previsão do vínculo (só para ata provável): cada item do contrato vai para a ata provável que o tem (contrato em
   * mais de uma ata, migration 86). A das linhas de outras páginas sai do cache da consulta.
   */
  const previsaoDe = (l: Linha): PrevisaoVariasAtas | null => {
    if (l.grupo !== 'ATA_PROVAVEL') return null;
    const consulta = consultaPorContrato.get(l.contractKey);
    const doCache = queryClient.getQueryData<ContractItemQuantities>(['contract-item-quantities', chaveApi(l.contract)]);
    return preverVinculoVariasAtas({
      atas: l.fortes.map((s) => ({ numeroAta: s.numeroAta, uasg: s.uasg, itensDaAta: itensDaAta(s.numeroAta, s.uasg) })),
      apiQuantidades: consulta?.data ?? doCache,
      apiCarregando: consulta ? consulta.isLoading : false,
      apiErro: consulta?.isError,
      itensJaVinculados: new Set((l.atasVinculadas ?? []).flatMap((a) => a.itens))
    });
  };
  const gestorDaSugestao = (l: Linha, numeroAta: string, uasg: string) => l.fortes.find((s) => s.numeroAta === numeroAta && s.uasg === uasg)?.gestorNome;
  /** Efeito no gestor: atas já vinculadas + atas que o vínculo vai gravar (ou a ata da linha, antes da previsão). */
  const efeitoDe = (l: Linha, previsao: PrevisaoVariasAtas | null): EfeitoGestorVariasAtas => {
    const novas =
      previsao?.status === 'PRONTO'
        ? previsao.porAta.map((p) => ({ numeroAta: p.numeroAta, gestorNome: gestorDaSugestao(l, p.numeroAta, p.uasg) }))
        : [ataDaLinha(l)].filter((a): a is AtaSugerida => Boolean(a)).map((a) => ({ numeroAta: a.numeroAta, gestorNome: a.gestorNome }));
    const ja = (l.atasVinculadas ?? []).map((a) => ({ numeroAta: a.numeroAta, gestorNome: a.gestorNome, jaVinculada: true }));
    return efeitoGestorVariasAtas(l.gestorNome, [...ja, ...novas]);
  };
  // Atas de gestores diferentes: o coordenador escolhe na linha quem fica com o contrato.
  const [gestorEscolhido, setGestorEscolhido] = React.useState<Record<string, string>>({});
  const pronta = (l: Linha) => {
    const previsao = previsaoDe(l);
    return previsao?.status === 'PRONTO' && (!efeitoDe(l, previsao).conflito || Boolean(gestorEscolhido[l.contractKey]));
  };
  const decidivel = (l: Linha) => podeDecidir && (l.grupo === 'PARCIAL' || l.grupo === 'SEM_PISTA');
  const selecionavel = (l: Linha) => pronta(l) || decidivel(l);

  const chavesSelecionaveisDaPagina = pageItems.filter(selecionavel).map(chave);
  const selecao = useSelecaoFila(React.useMemo(() => todas.map(chave), [todas]));
  const selecionadas = todas.filter((l) => selecao.selecionadas.has(chave(l)));
  const selecionadasProntas = selecionadas.filter(pronta);
  const selecionadasDecisao = selecionadas.filter(decidivel);

  const { data: ataManagers } = useAllAtaManagers();
  const userIdDoGestor = (nome: string) => Object.values(ataManagers ?? {}).find((m) => m.gestorNome === nome)?.gestorUserId ?? null;

  /** Um plano por ata, na ordem que leva o banco ao gestor certo; com conflito, o gestor escolhido vai no último. */
  const planosDe = (l: Linha): PlanoVinculo[] => {
    const previsao = previsaoDe(l);
    if (previsao?.status !== 'PRONTO' || !pronta(l)) return [];
    const ordenadas = ordemDasAtas(
      l.gestorNome,
      previsao.porAta.map((p) => ({ ...p, gestorNome: gestorDaSugestao(l, p.numeroAta, p.uasg) }))
    );
    const escolhido = efeitoDe(l, previsao).conflito ? gestorEscolhido[l.contractKey] : undefined;
    return ordenadas.map((p, i) => ({
      contractKey: l.contractKey,
      numero: l.numero,
      contract: l.contract,
      numeroAta: p.numeroAta,
      uasg: p.uasg,
      itens: p.itens.map((it) => ({ itemKey: it.itemKey, numeroItem: it.numeroItem, valorUnitario: it.valorUnitario, quantidade: it.quantidade })),
      // Sempre grava o escolhido no fim: o primeiro vínculo ainda é de "ata única" e o banco pode ter levado o contrato
      // ao gestor dessa ata antes de o contrato estar nas outras.
      ...(escolhido && i === ordenadas.length - 1 ? { gestorFinal: { nome: escolhido, userId: userIdDoGestor(escolhido) } } : {})
    }));
  };

  const vincular = async (alvo: Linha[]) => {
    const prontos = alvo.flatMap((l) => planosDe(l).map((plano) => ({ linha: l, plano })));
    if (prontos.length === 0) {
      toast.error('Nenhum dos contratos marcados está pronto para vincular. Clique no nome da ata para conferir um a um.');
      return;
    }
    const contratosNoLote = new Set(prontos.map((x) => x.plano.contractKey)).size;
    const linhasNoLote = alvo.filter((l) => planosDe(l).length > 0);
    const efeitos = linhasNoLote.filter((l) => planosDe(l).length === 1 && !l.atasVinculadas).map((l) => efeitoGestorDoVinculo(l.gestorNome, ataDaLinha(l)?.gestorNome));
    const muda = efeitos.filter((e) => e.tipo === 'MUDA').length;
    const ataAssume = efeitos.filter((e) => e.tipo === 'ATA_ASSUME').length;
    const variasAtas = linhasNoLote.filter((l) => planosDe(l).length > 1 || l.atasVinculadas);
    const ok = await confirmDialog({
      title: prontos.length === 1 ? 'Vincular contrato à ata' : contratosNoLote === 1 ? `Vincular o contrato a ${prontos.length} atas` : `Vincular ${contratosNoLote} contratos às atas`,
      message: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }} data-testid="sem-vinculo-confirmar-lista">
            {prontos.map((x) => (
              <div key={`${x.plano.contractKey}|${x.plano.numeroAta}`}>
                <strong>Contrato {x.plano.numero} ↔ Ata {x.plano.numeroAta}</strong>
                {x.plano.itens.map((i) => (
                  <div key={i.itemKey} style={{ paddingLeft: '1.1rem', fontSize: '0.85rem', color: '#334155' }}>
                    {textoItemQtd({ numeroItem: i.numeroItem, quantidade: i.quantidade ?? null })}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <span>
            A quantidade contratada passa a contar no saldo
            {variasAtas.length < linhasNoLote.length ? <> e {linhasNoLote.length - variasAtas.length === 1 ? 'o contrato de uma ata só passa' : 'os contratos de uma ata só passam'} ao gestor da ata</> : null}.
          </span>
          {variasAtas.map((l) => (
            <span key={l.contractKey} style={{ color: '#334155' }}>
              Contrato {l.numero} em mais de uma ata:{' '}
              {gestorEscolhido[l.contractKey] && efeitoDe(l, previsaoDe(l)).conflito
                ? `fica com ${gestorEscolhido[l.contractKey]}.`
                : `${efeitoDe(l, previsaoDe(l)).textos.join('; ')}.`}
            </span>
          ))}
          {muda > 0 && <strong style={{ color: 'var(--color-warning-text)' }}>{plural(muda, 'contrato muda', 'contratos mudam')} de gestor para seguir a ata.</strong>}
          {ataAssume > 0 && (
            <strong style={{ color: 'var(--color-warning-text)' }}>{plural(ataAssume, 'ata sem gestor passa', 'atas sem gestor passam')} a ser do gestor do contrato vinculado.</strong>
          )}
        </div>
      ),
      confirmLabel: contratosNoLote === 1 ? 'Vincular' : `Vincular ${contratosNoLote}`
    });
    if (!ok) return;
    const resultados = await lote.executar(prontos.map((x) => x.plano));
    selecao.limpar();
    const feitos = new Set(resultados.filter((r) => r.ok).map((r) => r.contractKey)).size;
    if (feitos > 0) toast.success(`${plural(feitos, 'contrato vinculado', 'contratos vinculados')}.`);
  };

  /** "Não pertence a nenhuma ata": o coordenador confirma, o contrato é marcado e abre o "Para quem atribuo?". */
  const naoPertence = async (alvo: Linha[], done?: () => void) => {
    const ok = await confirmDialog({
      title: alvo.length === 1 ? 'Contrato que não pertence a nenhuma ata' : `${alvo.length} contratos que não pertencem a nenhuma ata`,
      message: (
        <>
          {alvo.length === 1 ? (
            <>Confirmar que o contrato <strong>{alvo[0].numero}</strong> não veio de ata de registro de preços?</>
          ) : (
            <>Confirmar que estes {alvo.length} contratos não vieram de ata de registro de preços?</>
          )}{' '}
          {alvo.length === 1 ? 'Ele deixa' : 'Eles deixam'} de aparecer nas sugestões de vínculo e {alvo.length === 1 ? 'recebe' : 'recebem'} gestor direto,
          escolhido a seguir. Dá para desfazer filtrando a situação "Não pertence a ata".
        </>
      ),
      confirmLabel: 'Confirmar e escolher o gestor'
    });
    if (!ok) return;
    try {
      for (const l of alvo) await confirmar.mutateAsync(l.contractKey);
    } catch (err: any) {
      toast.error(`Não foi possível marcar: ${err?.message || 'erro desconhecido'}`);
      return;
    }
    onAtribuir(alvo, done);
  };

  const descartarAta = async (l: Linha) => {
    const ata = ataDaLinha(l);
    if (!ata) return;
    try {
      await descartar.mutateAsync({ contractKey: l.contractKey, ataKey: `${ata.numeroAta}-${ata.uasg}` });
      selecao.limpar();
      toast.success(`Ata ${ata.numeroAta} descartada para o contrato ${l.numero}.`);
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível descartar a ata.');
    }
  };

  /** Desfazer o "não pertence": o contrato volta à fila (migration 152), com o gestor atual até a nova decisão. */
  const desfazerMarcacao = async (l: Linha) => {
    const ok = await confirmDialog({
      title: `Desfazer a marca do contrato ${l.numero}?`,
      message: (
        <>
          <p style={{ margin: '0 0 0.75rem' }}>
            Ele volta para a fila de Vínculos para você decidir de novo: vincular a uma ata ou marcar outra vez que não pertence a nenhuma.
          </p>
          {l.gestorNome && <p style={{ margin: 0, color: '#64748b' }}>O gestor continua o mesmo ({l.gestorNome}) até você decidir.</p>}
        </>
      ),
      confirmLabel: 'Desfazer a marca'
    });
    if (!ok) return;
    try {
      await desfazer.mutateAsync(l.contractKey);
      const destino = l.fortes.length > 0 ? ROTULO_GRUPO.ATA_PROVAVEL : l.sugestoes.length > 0 ? ROTULO_GRUPO.PARCIAL : ROTULO_GRUPO.SEM_PISTA;
      toast.success(`Marca desfeita. O contrato ${l.numero} voltou para a fila em "${destino}".`);
    } catch (err: any) {
      toast.error(`Não foi possível desfazer: ${err?.message || 'erro desconhecido'}`);
    }
  };

  const { estado } = lote;
  const falhas = estado.resultados.filter((r) => !r.ok);
  const comAviso = estado.resultados.filter((r) => r.ok && r.avisos.length > 0);
  const ocupado = estado.rodando;

  const nomeAta = (l: Linha, s: AtaSugerida, prefixo = 'Ata') => (
    <AppButton type="button" variant="link" onClick={() => conferir(l, s)} title="Conferir esta ata" data-testid={`sem-vinculo-ata-${l.contractKey}-${s.numeroAta}`} style={{ fontWeight: 700 }}>
      {prefixo} {s.numeroAta}
    </AppButton>
  );

  return (
    <section data-testid="distribuicao-sem-vinculo" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {motivosEstado === 'FALHOU' && (
        <NoticeBar
          tone="warning"
          testId="sem-vinculo-motivos-falhou"
          action={
            onRelerMotivos && (
              <AppButton type="button" variant="outline" size="sm" onClick={onRelerMotivos}>
                Tentar de novo
              </AppButton>
            )
          }
        >
          Não foi possível ler por que o sistema deixou cada contrato para a equipe. A fila continua válida; só a coluna "Por que ficou para a equipe" fica sem
          o motivo.
        </NoticeBar>
      )}
      {atualizandoLista && !estado.rodando && (
        <div role="status" data-testid="sem-vinculo-atualizando" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: '#475569' }}>
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Atualizando a lista com os vínculos gravados…
        </div>
      )}
      {(estado.rodando || estado.resultados.length > 0) && (
        <div
          role="status"
          data-testid="sem-vinculo-progresso"
          style={{ border: `1px solid ${falhas.length ? 'var(--color-danger-border)' : 'var(--color-info-border)'}`, background: falhas.length ? 'var(--color-danger-bg)' : 'var(--color-info-bg)', borderRadius: '8px', padding: '0.65rem 0.85rem', fontSize: '0.82rem', color: '#0f172a' }}
        >
          {estado.rodando ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              <strong>Vinculando {Math.min(estado.feitos + 1, estado.total)} de {estado.total}</strong>
              {estado.atual && <span style={{ color: '#475569' }}>contrato {estado.atual}</span>}
              <progress value={estado.feitos} max={estado.total} style={{ flex: '1 1 160px', height: '8px' }} />
              <AppButton type="button" variant="outline" size="sm" onClick={lote.parar} data-testid="sem-vinculo-parar">
                Parar depois deste
              </AppButton>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {falhas.length ? <AlertTriangle size={16} color="var(--color-danger-text)" aria-hidden="true" /> : <CheckCircle2 size={16} color="var(--color-success-text)" aria-hidden="true" />}
                <strong>
                  {plural(new Set(estado.resultados.filter((r) => r.ok).map((r) => r.contractKey)).size, 'contrato vinculado', 'contratos vinculados')} ({estado.resultados.reduce((n, r) => n + r.itens, 0)} itens)
                  {falhas.length > 0 && `, ${plural(falhas.length, 'falha', 'falhas')}`}
                  {estado.resultados.length < estado.total && ` — parou em ${estado.resultados.length} de ${estado.total}`}
                </strong>
                <ActionButton action="fechar" iconOnly label="Fechar resumo" onClick={lote.limpar} style={{ marginLeft: 'auto' }} />
              </div>
              {falhas.map((r, i) => (
                <div key={`${r.contractKey}|${i}`} style={{ color: 'var(--color-danger-text-strong)' }}>
                  Contrato {r.numero}: {r.erro}
                </div>
              ))}
              {comAviso.length > 0 && (
                <div style={{ color: 'var(--color-warning-text-strong)' }}>
                  Vinculados, mas a API não respondeu para: {comAviso.map((r) => `${r.numero} (${r.avisos.join(', ')})`).join('; ')}. A quantidade é lida de novo ao abrir o item.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <CarteiraSegmentTabs
        testIdPrefix="sem-vinculo-situacao"
        ariaLabel="Situação do contrato"
        active={filters.situacao}
        onSelect={(v) => setFilter('situacao', v)}
        segments={[
          { id: 'ATA_PROVAVEL', label: ROTULO_GRUPO.ATA_PROVAVEL, count: contagem('ATA_PROVAVEL'), dot: 'var(--color-success)', title: 'Mesma compra e mesmo fornecedor de uma ata' },
          { id: 'PARCIAL', label: ROTULO_GRUPO.PARCIAL, count: contagem('PARCIAL'), dot: 'var(--color-warning-solid)', title: 'Só a compra ou só o fornecedor batem' },
          { id: 'SEM_PISTA', label: ROTULO_GRUPO.SEM_PISTA, count: contagem('SEM_PISTA'), dot: 'var(--color-danger)', title: 'Nenhuma ata parecida' },
          { id: 'NAO_PERTENCE', label: ROTULO_GRUPO.NAO_PERTENCE, count: contagem('NAO_PERTENCE'), title: 'O coordenador marcou que o contrato não veio de ata' },
          { id: TODAS, label: 'Todos', count: pendentes.length, title: 'Contratos pendentes (sem os "não pertence" que já têm gestor)' }
        ]}
      />

      {/* Situação vazia: busca e filtros não teriam o que procurar. */}
      {universo.length > 0 && (
        <CarteiraFilterBar
          busca={filters.busca}
          searchPlaceholder="Buscar por contrato, fornecedor, CNPJ, ata, gestor..."
          onChangeBusca={(v) => setFilter('busca', v)}
          hasActiveFilters={hasActive}
          onResetFilters={resetFilters}
          counter={carteiraCounter(filtradas.length, pendentes.length, hasActive, 'contrato', 'contratos')}
          testIdPrefix="sem-vinculo"
        >
          <CarteiraFilterButton
            label="Motivo"
            value={filters.motivo}
            emptyValue={TODAS}
            options={(['GESTOR', 'DADO', 'EQUIPE'] as const).map((t) => ({ value: t, label: ROTULO_TIPO_MOTIVO[t], count: contagemMotivo(t) }))}
            onChange={(v) => setFilter('motivo', v)}
            testId="sem-vinculo-filter-motivo"
          />
          <CarteiraFilterButton
            label="Gestor da ata"
            value={filters.gestor}
            emptyValue={TODAS}
            options={[...(temAtaSemGestor ? [{ value: SEM_GESTOR_DA_ATA, label: 'Sem gestor' }] : []), ...gestoresDasAtas.map((g) => ({ value: g, label: g }))]}
            onChange={(v) => setFilter('gestor', v)}
            testId="sem-vinculo-filter-gestor"
          />
        </CarteiraFilterBar>
      )}

      {podeAgir && selecionadas.length > 0 && (
        <div
          role="region"
          aria-label="Ações em lote"
          data-testid="sem-vinculo-selecao"
          style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', padding: '0.55rem 0.85rem', background: SELECIONADA_BG, border: '1px solid var(--color-info-border)', borderRadius: '8px', fontSize: '0.8rem', color: 'var(--color-info-text-strong)' }}
        >
          <strong>{plural(selecionadas.length, 'contrato selecionado', 'contratos selecionados')}</strong>
          <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <ActionButton action="limpar" size="sm" onClick={selecao.limpar} disabled={ocupado} />
            {selecionadasDecisao.length > 0 && (
              <ActionButton
                action="naoPertence"
                size="sm"
                onClick={() => naoPertence(selecionadasDecisao, selecao.limpar)}
                disabled={ocupado || confirmar.isPending}
                data-testid="sem-vinculo-nao-pertencem-selecionados"
              >
                {selecionadasDecisao.length === 1 ? 'Não pertence a nenhuma ata' : `${selecionadasDecisao.length} não pertencem a nenhuma ata`}
              </ActionButton>
            )}
            {selecionadasProntas.length > 0 && (
              <ActionButton action="vincular" size="sm" onClick={() => vincular(selecionadasProntas)} disabled={ocupado} data-testid="sem-vinculo-vincular-selecionados">
                Vincular {selecionadasProntas.length}
              </ActionButton>
            )}
          </span>
        </div>
      )}

      {universo.length === 0 && filters.situacao === TODAS ? (
        // Só restam os "não pertence a ata" que já têm gestor: nada pendente.
        <EmptyState
          title="Todos os contratos têm ata vinculada."
          description={`Os marcados como "${ROTULO_GRUPO.NAO_PERTENCE}" ficam na situação do mesmo nome, no trilho acima.`}
          testId="sem-vinculo-vazio"
        />
      ) : universo.length === 0 ? (
        <EmptyState title="Nenhum contrato nesta situação." description="Escolha outra situação no trilho acima." testId="sem-vinculo-vazio" />
      ) : filtradas.length === 0 ? (
        <CarteiraNoResults title="Nenhum contrato encontrado" description="Nenhum contrato sem vínculo atende aos filtros." onResetFilters={resetFilters} />
      ) : (
        <div style={carteiraTableShell}>
          <div style={{ overflowX: 'auto' }}>
            <table className="carteira-stack" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {podeAgir && (
                    <SelecaoHeaderCell
                      chavesDaPagina={chavesSelecionaveisDaPagina}
                      selecionadas={selecao.selecionadas}
                      onToggle={() => selecao.alternarVarias(chavesSelecionaveisDaPagina)}
                      testId="sem-vinculo-selecionar-pagina"
                    />
                  )}
                  <CarteiraSortHeader label="Contrato" sortKey="contrato" {...sort} />
                  <th style={carteiraTh}>Por que ficou para a equipe</th>
                  <CarteiraSortHeader label="Ata provável" sortKey="ata" {...sort} />
                  <th style={carteiraTh}>Gestor</th>
                  {podeAgir && <th style={{ ...carteiraTh, textAlign: 'right' }}>Ação</th>}
                </tr>
              </thead>
              <tbody>
                {pageItems.map((l) => {
                  const ata = ataDaLinha(l);
                  const previsao = previsaoDe(l);
                  const marcada = selecao.selecionadas.has(chave(l));
                  const conf = confirmacoes[l.contractKey];
                  const efeito = l.grupo === 'ATA_PROVAVEL' ? efeitoDe(l, previsao) : null;
                  // Mais de uma ata (ou vínculo parcial): uma linha por ata com os itens de cada uma.
                  const porAta = previsao?.status === 'PRONTO' && (previsao.porAta.length > 1 || l.atasVinculadas) ? previsao.porAta : null;
                  return (
                    <tr key={chave(l)} data-testid={`sem-vinculo-${l.contractKey}`} style={marcada ? { background: SELECIONADA_BG } : undefined}>
                      {podeAgir && (
                        <SelecaoCell
                          checked={marcada}
                          onToggle={() => selecao.alternar(chave(l))}
                          label={`Selecionar contrato ${l.numero}`}
                          testId={`sem-vinculo-selecionar-${l.contractKey}`}
                          disabled={!selecionavel(l) || ocupado}
                        />
                      )}
                      <td style={{ ...carteiraTd, minWidth: '180px', maxWidth: '320px' }}>
                        <CarteiraIdLink onClick={() => navigate(`/contratos/${encodeURIComponent(l.contractKey)}`)} label={`Abrir contrato ${l.numero}`}>
                          Contrato {l.numero}
                        </CarteiraIdLink>
                        {l.fornecedorNome && (
                          <div title={l.fornecedorNome} style={carteiraFornecedor}>
                            {l.fornecedorNome}
                          </div>
                        )}
                      </td>
                      <td data-label="Por que ficou para a equipe" style={{ ...carteiraTd, minWidth: '220px', maxWidth: '340px' }}>
                        {(() => {
                          const m = motivoDe(l);
                          return (
                            <div data-testid={`sem-vinculo-motivo-${l.contractKey}`} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: m.tipo === 'GESTOR' ? 'var(--color-warning-text)' : '#0f172a' }}>{m.titulo}</span>
                              <span style={{ fontSize: '0.76rem', color: '#475569' }}>{m.detalhe}</span>
                            </div>
                          );
                        })()}
                      </td>
                      <td data-label="Ata provável" style={{ ...carteiraTd, minWidth: '190px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.2rem' }}>
                          {l.grupo === 'ATA_PROVAVEL' && (l.atasVinculadas ?? []).map((v) => (
                            <span key={`ja-${v.numeroAta}`} data-testid={`sem-vinculo-ja-vinculada-${l.contractKey}-${v.numeroAta}`} style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              Ata {v.numeroAta} → {v.itens.length === 1 ? 'item' : 'itens'} {v.itens.join(', ')} vinculado{v.itens.length === 1 ? '' : 's'}
                            </span>
                          ))}
                          {l.grupo === 'ATA_PROVAVEL' && porAta && (
                            <>
                              {porAta.map((p) => {
                                const s = l.fortes.find((f) => f.numeroAta === p.numeroAta && f.uasg === p.uasg);
                                return (
                                  <span key={`${p.numeroAta}|${p.uasg}`} data-testid={`sem-vinculo-por-ata-${l.contractKey}-${p.numeroAta}`} style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.35rem', flexWrap: 'wrap' }}>
                                    {s ? nomeAta(l, s) : <strong>Ata {p.numeroAta}</strong>}
                                    <span style={{ fontSize: '0.78rem', color: '#334155' }}>→ {p.itens.map(textoItemQtd).join(' · ')}</span>
                                  </span>
                                );
                              })}
                              {previsao && <StatusApi previsao={previsao} parcial={Boolean(l.atasVinculadas)} testId={`sem-vinculo-api-${l.contractKey}`} />}
                            </>
                          )}
                          {l.grupo === 'ATA_PROVAVEL' && ata && !porAta && (
                            <>
                              {l.fortes.length > 1 ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <select
                                    value={`${ata.numeroAta}|${ata.uasg}`}
                                    onChange={(e) => setAtaEscolhida((prev) => ({ ...prev, [l.contractKey]: e.target.value }))}
                                    aria-label={`Ata para o contrato ${l.numero}`}
                                    className="form-input"
                                    style={{ maxWidth: '160px' }}
                                  >
                                    {l.fortes.map((s) => (
                                      <option key={`${s.numeroAta}|${s.uasg}`} value={`${s.numeroAta}|${s.uasg}`}>
                                        Ata {s.numeroAta}
                                      </option>
                                    ))}
                                  </select>
                                </span>
                              ) : (
                                nomeAta(l, ata)
                              )}
                              {previsao && <StatusApi previsao={previsao} testId={`sem-vinculo-api-${l.contractKey}`} />}
                            </>
                          )}
                          {l.grupo === 'PARCIAL' && ata && (
                            <span>
                              Pista parcial: {nomeAta(l, ata, 'ata')} <span style={{ color: '#64748b' }}>({ROTULO_MOTIVO[ata.motivo]})</span>
                            </span>
                          )}
                          {l.grupo === 'SEM_PISTA' && <span style={{ color: 'var(--text-muted)' }}>Nenhuma ata provável</span>}
                          {l.grupo === 'NAO_PERTENCE' && (
                            <span style={{ color: '#64748b' }}>
                              Não pertence a ata
                              {conf && <>{conf.confirmadoPorNome ? ` · marcado por ${conf.confirmadoPorNome}` : ''}{conf.confirmadoEm ? ` em ${formatDateBR(conf.confirmadoEm)}` : ''}</>}
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label="Gestor" style={{ ...carteiraTd, fontSize: '0.78rem', color: efeito?.atencao ? 'var(--color-warning-text)' : '#0f172a', fontWeight: efeito?.atencao ? 700 : 500 }}>
                        {efeito ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            {efeito.textos.map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                            {efeito.conflito && podeDecidir && (
                              <select
                                value={gestorEscolhido[l.contractKey] ?? ''}
                                onChange={(e) => setGestorEscolhido((prev) => ({ ...prev, [l.contractKey]: e.target.value }))}
                                aria-label={`Quem fica com o contrato ${l.numero}`}
                                data-testid={`sem-vinculo-gestor-${l.contractKey}`}
                                className="form-input"
                                style={{ maxWidth: '200px' }}
                              >
                                <option value="">Quem fica com o contrato?</option>
                                {efeito.candidatos.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                    {g === l.gestorNome ? ' (atual)' : ''}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        ) : (
                          l.gestorNome || <span style={{ color: 'var(--color-warning-text)' }}>sem gestor</span>
                        )}
                      </td>
                      {podeAgir && (
                        <td data-role="action" style={{ ...carteiraTd, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                            {/* Ordem fixa: Vincular · Escolher ata · Conferir · Descartar (ou Não pertence). Conferir e o último só com ícone. */}
                            {l.grupo === 'ATA_PROVAVEL' && pronta(l) && (
                              <ActionButton action="vincular" size="sm" onClick={() => vincular([l])} disabled={ocupado} title="Vincular este contrato à ata" data-testid={`sem-vinculo-vincular-${l.contractKey}`} />
                            )}
                            {(l.grupo === 'ATA_PROVAVEL' || l.grupo === 'PARCIAL' || l.grupo === 'SEM_PISTA') && (
                              <ActionButton
                                action="escolherAta"
                                size="sm"
                                onClick={() => setEscolhendo(l)}
                                disabled={ocupado}
                                title={l.grupo === 'ATA_PROVAVEL' ? 'A sugestão não é a ata certa: escolher outra' : 'Procurar a ata entre todas as do catálogo e conferir os itens'}
                                data-testid={`sem-vinculo-escolher-${l.contractKey}`}
                              />
                            )}
                            {l.grupo === 'ATA_PROVAVEL' || l.grupo === 'PARCIAL' ? (
                              <ActionButton
                                action="conferir"
                                iconOnly
                                onClick={() => conferir(l)}
                                disabled={ocupado}
                                title={l.grupo === 'PARCIAL' ? 'Conferir a ata da pista' : 'Conferir a ata e escolher os itens'}
                                data-testid={`sem-vinculo-conferir-${l.contractKey}`}
                              />
                            ) : (
                              // Sem pista não há ata para conferir: reserva o lugar para os ícones seguintes ficarem alinhados.
                              l.grupo === 'SEM_PISTA' && <span aria-hidden="true" style={{ display: 'inline-block', width: '32px', flexShrink: 0 }} />
                            )}
                            {l.grupo === 'ATA_PROVAVEL' && podeDecidir && (
                              <ActionButton action="descartar" iconOnly onClick={() => descartarAta(l)} disabled={ocupado || descartar.isPending} title={`Este contrato não pertence a esta ata (${ata?.numeroAta})`} data-testid={`sem-vinculo-descartar-${l.contractKey}`} />
                            )}
                            {decidivel(l) && (
                              <ActionButton
                                action="naoPertence"
                                iconOnly
                                onClick={() => naoPertence([l])}
                                disabled={ocupado || confirmar.isPending}
                                title="Não pertence a nenhuma ata: este contrato não veio de ata; marcar e escolher o gestor"
                                data-testid={`sem-vinculo-nao-pertence-${l.contractKey}`}
                              />
                            )}
                            {l.grupo === 'NAO_PERTENCE' && podeDecidir && (
                              <>
                                {!l.gestorNome && (
                                  <ActionButton action="atribuir" size="sm" label="Atribuir gestor" onClick={() => onAtribuir([l])} title="Escolher o gestor do contrato" />
                                )}
                                <ActionButton action="desfazer" size="sm" onClick={() => desfazerMarcacao(l)} disabled={desfazer.isPending} title="Voltar a tratar o contrato como possível de ata" />
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <CarteiraPagination page={currentPage} pageSize={PAGE_SIZE} total={sorted.length} onChange={setPage} testIdPrefix="sem-vinculo" />
        </div>
      )}

      <DescartadosLista descartados={pendencias.descartados} podeRestaurar={podeDecidir} testIdPrefix="sem-vinculo" />

      {escolhendo && (
        <EscolherAtaModal
          contrato={escolhendo}
          atas={atas}
          descartadas={descartadasDoEscolhido}
          onClose={() => setEscolhendo(null)}
          onEscolher={(ata) => {
            setConferindo({ item: escolhendo, ata });
            setEscolhendo(null);
          }}
        />
      )}

      {conferindo && (
        <ConferenciaAtaModal
          contrato={conferindo.item}
          ata={conferindo.ata}
          itensDaAta={itensDaAta(conferindo.ata.numeroAta, conferindo.ata.uasg)}
          podeAgir={podeAgir}
          podeDecidir={podeDecidir}
          onClose={() => setConferindo(null)}
        />
      )}
    </section>
  );
};
