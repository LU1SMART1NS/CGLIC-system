import React, { useCallback, useMemo, useState } from 'react';
import { useEntregasDoPedido } from '../../../hooks/useFiscalizacao';
import { entregaDoPedido } from '../../../utils/emendasEntrega';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { FileText, Layers, ListTodo, Wallet } from 'lucide-react';
import { Instrument360Page } from '../../instrument360/Instrument360Page';
import { Instrument360Head } from '../../instrument360/Instrument360Head';
import { Instrument360Tabs } from '../../instrument360/Instrument360Tabs';
import { Instrument360TabPanel } from '../../instrument360/Instrument360TabPanel';
import { InstrumentPageState } from '../../instrument360/InstrumentPageState';
import { InstrumentSection } from '../../instrument360/InstrumentSection';
import { useInstrumentTab } from '../../instrument360/useInstrumentTab';
import { useBackTarget, useNavigateWithOrigin } from '../../../hooks/useDetailOrigin';
import { rotaDaEmenda } from '../emendas360/rotaDaEmenda';
import {
  hojeEmBrasilia,
  useAutoresEmendas,
  useBeneficiariosEmendas,
  useCredorDiferente,
  useDiferencasDeEmpenho,
  useItensCaep,
  useKitsEmendas,
  useNotasDasLinhas,
  usePedidosEmendas,
  usePodeGerirEmendas,
  usePodeVerContratos,
  usePrecosDaNota,
  useMapaGruposBeneficiarios
} from '../../../hooks/useEmendas';
import { fatiasDaCaptacao } from '../../../config/captacaoEmendas';
import { CaptacaoBotao, CaptacaoNoTopo } from '../CaptacaoDoPedido';
import { usePrecosParaEmenda } from '../../../hooks/useEmendasQuadro';
import { avisosDoPedido, linhasAtivas, reservadoPorItem, ultimoContatoPorAutor, valorDoPedidoNaEtapa, AUTOR_A_DEFINIR } from '../../../utils/emendasPedidos';
import { valorDaLinhaNoPedido } from '../../../utils/emendasConferenciaOficio';
import { nomeDoPedido, rotaDoPedido } from '../../../utils/emendasNomeDoPedido';
import type { AutorEmenda, NotaDaLinha } from '../../../services/emendasService';
import type { CredorNoPedido } from '../../../utils/emendasConferenciaNota';
import { LinhasPorAta, RodadasDoPedido } from '../PedidoAberto';
import { mesaDoPedido } from '../../../utils/emendasMesa';
import { pedidoDoEndereco } from './pedidoDoEndereco';
import { QuadroGabinete } from '../QuadroGabinete';
import { emendaDoPedidoNoQuadro } from '../../../utils/emendasQuadro';
import { PedidoModal } from '../PedidoModal';
import { EtapaPedidoModal, type AcaoDaJanela, type ContextoDaJanela } from '../EtapaPedidoModal';
import { AnulacaoModal } from '../AnulacaoModal';
import { OrdemFornecimentoModal } from '../OrdemFornecimentoModal';
import { AutorizacaoQuadrosModal } from '../AutorizacaoQuadrosModal';
import { DesfazerEnvioCcgaModal, EnviarCcgaModal, VoltarEtapaModal } from '../CcgaModais';
import { atasParaDesfazer, atasParaEnviar, temSituacaoNaCcga, voltaDaEtapa } from '../../../utils/emendasCcga';
import { Pedido360Header } from './Pedido360Header';
import { AndamentoDoPedido } from './AndamentoDoPedido';
import { ExecucaoDoPedidoAba } from './ExecucaoDoPedidoAba';
import { ConferenciaDoOficio } from './ConferenciaDoOficio';
import { ConferirEmpenhoModal } from './ConferirEmpenhoModal';
import { InformarBeneficiarioModal } from '../InformarBeneficiarioModal';
import { jaEmpenhado } from '../../../utils/emendasPedidos';
import { PEDIDO360_ABAS, type Pedido360Aba } from './pedido360Abas';

const SEM_NOTAS = new Map<string, NotaDaLinha>();
// Ofício retificador: da conferência no SIOP ao envio à CGOFI (migration 249) e, depois do empenho, com acréscimos
// complementares (migration 251).
const ETAPAS_DO_RETIFICADOR = new Set(['CONFERIDO', 'SOLICITADO', 'AUTORIZADO', 'CGOFI', 'EMPENHADO', 'CONTRATACAO']);
const SEM_CREDOR: CredorNoPedido[] = [];
const IDS_DAS_ABAS = PEDIDO360_ABAS.map((a) => a.id);

/**
 * Pedido 360 (protótipo aprovado em 27/10/2026): o pedido de emenda na mesma casca das telas Ata, Contrato e Item,
 * com cartão no topo e as abas Andamento · Itens · Execução · Quadro do ofício. As ações abrem as mesmas janelas da
 * lista de antes. Lê o mesmo cache da lista de Pedidos.
 */
export const Pedido360Page: React.FC = () => {
  const params = useParams<{ autorId?: string; ano?: string; ordem?: string; id?: string }>();
  const location = useLocation();
  const back = useBackTarget({ path: '/emendas/pedidos', label: 'Voltar para Pedidos' });
  const navegar = useNavigateWithOrigin();
  const { data: pedidos = [], isLoading, isError, error, refetch } = usePedidosEmendas();
  const { data: notas = SEM_NOTAS } = useNotasDasLinhas();
  const { conferencia, diferencas, porItem: conferenciaPorItem, resolvidos } = useDiferencasDeEmpenho();
  const { porPedido: credorPendente, todosPorPedido: credorDoPedido } = useCredorDiferente();
  const { data: itensLista = [], isLoading: carregandoItens } = useItensCaep();
  const { data: autores = [] } = useAutoresEmendas();
  const { data: beneficiariosLista = [] } = useBeneficiariosEmendas();
  const { data: kits = [] } = useKitsEmendas();
  const podeGerir = usePodeGerirEmendas();
  const podeVerContratos = usePodeVerContratos();
  const { precos } = usePrecosParaEmenda();
  const hoje = hojeEmBrasilia();

  const itens = useMemo(() => new Map(itensLista.map((i) => [i.itemKey, i])), [itensLista]);
  const autorPorId = useMemo(() => new Map<string, AutorEmenda>(autores.map((a) => [a.id, a])), [autores]);
  const beneficiarios = useMemo(() => new Map(beneficiariosLista.map((b) => [b.id, b])), [beneficiariosLista]);
  const nomeDoBeneficiario = useCallback((id: string | null) => {
    const b = id ? beneficiarios.get(id) : undefined;
    return b ? b.sigla || b.nome : '';
  }, [beneficiarios]);
  const pedido = useMemo(() => pedidoDoEndereco(pedidos, params), [pedidos, params]);

  const { activeTab, goToTab, tabsRef, searchParams } = useInstrumentTab<Pedido360Aba>({ tabs: IDS_DAS_ABAS, defaultTab: 'andamento' });
  // Vindo do Item 360 › Emendas (?item=): as linhas daquele item ficam em destaque e o parâmetro acompanha as abas.
  const itemDeOrigem = searchParams.get('item');
  const irPara = (aba: Pedido360Aba) => goToTab(aba, itemDeOrigem ? { item: itemDeOrigem } : undefined);

  const [editando, setEditando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  // Item "a informar" num pedido empenhado (migration 358): o órgão que já estava no ofício.
  const [informandoBeneficiario, setInformandoBeneficiario] = useState(false);
  // Informação e Ordem de Fornecimento por contrato (migration 250).
  const [ordem, setOrdem] = useState<{ modo: 'INFORMACAO' | 'ORDEM'; contratos: string[] } | null>(null);
  const [janela, setJanela] = useState<{ acao: AcaoDaJanela; contexto?: ContextoDaJanela } | null>(null);
  // Envio à CCGA por ata, desfazer o envio e voltar etapa (migration 248).
  const [ccga, setCcga] = useState<'ENVIAR' | 'DESFAZER' | 'VOLTAR' | null>(null);
  // Conferência do ofício (protótipo aprovado em 28/10/2026): abre no lugar das abas, numa área larga, e não em janela.
  const [conferindo, setConferindo] = useState<{ devolvendo: boolean } | null>(null);
  // Ofício retificador (migration 249): o pedido inteiro abre no mesmo lugar da conferência.
  const [retificando, setRetificando] = useState(false);
  // Preço do item na nota de cada linha (migration 336): o valor empenhado na aba Itens, na captação e no retificador.
  const temNota = Boolean(pedido && (jaEmpenhado(pedido.etapa) || linhasAtivas(pedido).some((l) => notas.get(l.id)?.nota)));
  const { data: precosDaNota, isLoading: carregandoPrecosDaNota } = usePrecosDaNota(pedido && (retificando || temNota) ? pedido.id : null);
  // Captação principal (migration 218): botão no cartão e gaveta entre o cartão e as abas, como na Ata 360.
  const gruposDosBeneficiarios = useMapaGruposBeneficiarios();
  const [captacaoAberta, setCaptacaoAberta] = useState(false);
  // Entregas da Fiscalização por linha: a mesma leitura da régua da aba Andamento (o cache é o mesmo).
  const { porLinha: entregasDasLinhas } = useEntregasDoPedido(pedido?.id);

  if (isLoading || carregandoItens) {
    return (
      <Instrument360Page>
        <InstrumentPageState kind="loading" title="Carregando o pedido" />
      </Instrument360Page>
    );
  }
  if (isError) {
    return (
      <Instrument360Page>
        <InstrumentPageState
          kind="error"
          title="Não foi possível carregar o pedido"
          message={(error as Error | null)?.message || 'Falha ao consultar os pedidos.'}
          onRetry={() => void refetch()}
          backLabel={back.label}
          onBack={back.back}
        />
      </Instrument360Page>
    );
  }
  if (!pedido) {
    return (
      <Instrument360Page>
        <InstrumentPageState
          kind="notFound"
          title="Pedido não encontrado"
          message="O endereço não corresponde a nenhum pedido. Ele pode ter mudado de número ao ganhar a emenda; procure pelo parlamentar na lista de Pedidos."
          backLabel={back.label}
          onBack={back.back}
        />
      </Instrument360Page>
    );
  }
  // Aberto pelo identificador interno, mas já tem número: vai para o endereço do número, levando a aba e a origem.
  if (params.id && pedido.numeroNoAno) {
    return <Navigate to={`${rotaDoPedido(pedido)}${location.search}`} replace state={location.state} />;
  }

  const p = pedido;
  // Empenho por ata (migration 345): o pedido com itens avulsos registra a nota de cada ata; o de kits, como antes.
  const empenhoPorAta = linhasAtivas(p).some((l) => l.tipo === 'ITEM');
  const autor = p.autorId ? autorPorId.get(p.autorId) : undefined;
  const nomeDoAutor = autor?.nome ?? (p.autorId ?? AUTOR_A_DEFINIR);
  const entrega = entregaDoPedido(p, notas, entregasDasLinhas, hoje);
  const avisos = avisosDoPedido(p, itens, hoje, notas, diferencas.get(p.id), credorPendente.get(p.id), precos, entrega);
  // Só para o número do indicador Etapa ("2 com você"); a aba monta a mesma mesa, com as mesmas entregas.
  const mesa = mesaDoPedido(p, itens, notas, avisos, hoje, podeGerir, beneficiarios, precos, entregasDasLinhas);
  const valor = valorDoPedidoNaEtapa(p, itens, precos);
  const captacao = fatiasDaCaptacao([p], gruposDosBeneficiarios, itens, precos, (l) => valorDaLinhaNoPedido(l, p, notas.get(l.id), itens, precos, { precos: precosDaNota }).valor ?? 0);
  // Com a migration 248, o envio para contratação é por ata (cada uma vai ao seu gestor); sem ela, o pedido inteiro.
  const porAta = temSituacaoNaCcga(p);
  const onAcao = (acao: AcaoDaJanela, contexto?: ContextoDaJanela) =>
    acao === 'CONFERIDO' || acao === 'DIVERGENCIA'
      ? setConferindo({ devolvendo: acao === 'DIVERGENCIA' })
      : acao === 'CONTRATACAO' && porAta
        ? setCcga('ENVIAR')
        : setJanela({ acao, contexto });
  const acoesCcga =
    podeGerir && porAta
      ? {
          enviar: atasParaEnviar(p, notas).length > 0 && p.etapa === 'CONTRATACAO' ? () => setCcga('ENVIAR') : undefined,
          desfazer: atasParaDesfazer(p, notas).length > 0 ? () => setCcga('DESFAZER') : undefined,
          voltar: voltaDaEtapa(p) ? () => setCcga('VOLTAR') : undefined
        }
      : undefined;
  // Só com o ofício recebido: depois de registrar, o pedido muda de etapa e a tela volta às abas.
  const podeRetificar = podeGerir && ETAPAS_DO_RETIFICADOR.has(p.etapa);
  const naConferencia = Boolean(conferindo && podeGerir && p.etapa === 'OFICIO') || (retificando && podeRetificar);
  const tabs = PEDIDO360_ABAS.map((a) => (a.id === 'itens' ? { ...a, label: `Itens (${linhasAtivas(p).length})` } : a));

  return (
    <Instrument360Page>
      <Instrument360Head resumoNoCelular>
        <Pedido360Header
          p={p}
          autor={autor}
          itens={itens}
          beneficiarios={beneficiarios}
          notas={notas}
          avisos={avisos}
          entrega={entrega}
          valor={valor}
          podeGerir={podeGerir}
          back={back}
          onAlterar={() => setEditando(true)}
          onCancelar={() => onAcao('CANCELAR')}
          comVoce={mesa.comVoce.length}
          onRetificador={podeRetificar && !naConferencia ? () => setRetificando(true) : undefined}
          ccga={acoesCcga}
          onAba={irPara}
          onAbrirParlamentar={p.autorId ? () => navegar(`/emendas/parlamentares/${encodeURIComponent(p.autorId!)}`) : undefined}
          onAbrirEmenda={p.siopEmenda ? () => navegar(rotaDaEmenda({ ano: p.siopEmendaAno ?? null, numero: p.siopEmenda! })) : undefined}
          verMais={<CaptacaoBotao fatias={captacao} aberto={captacaoAberta} onToggle={() => setCaptacaoAberta((v) => !v)} />}
        />
        <CaptacaoNoTopo fatias={captacao} beneficiarios={beneficiarios} aberto={captacaoAberta} onFechar={() => setCaptacaoAberta(false)} />
        {!naConferencia && (
          <Instrument360Tabs ref={tabsRef} tabs={tabs} active={activeTab} onSelect={irPara} idPrefix="pedido" ariaLabel={`Seções do ${nomeDoPedido(p).toLowerCase()}`} />
        )}
      </Instrument360Head>

      {naConferencia ? (
        <ConferenciaDoOficio
          pedido={p}
          pedidos={pedidos}
          itens={itens}
          itensLista={itensLista}
          beneficiarios={beneficiarios}
          beneficiariosLista={beneficiariosLista}
          autor={autor}
          nomeDoAutor={nomeDoAutor}
          precos={precos}
          reservadoFora={reservadoPorItem(pedidos, p.id)}
          hoje={hoje}
          iniciarDevolvendo={conferindo?.devolvendo}
          retificador={retificando && podeRetificar}
          precosDaNota={precosDaNota}
          notas={notas}
          entregas={entregasDasLinhas}
          onSair={() => {
            setConferindo(null);
            setRetificando(false);
          }}
          onNovaMinuta={() => {
            setConferindo(null);
            irPara('quadro');
          }}
        />
      ) : (
        <Instrument360TabPanel idPrefix="pedido" activeTab={activeTab}>
          {activeTab === 'andamento' && (
            <InstrumentSection id="pedido-andamento" title="Andamento" subtitle="O que é com você, o que está com outros e onde está cada item" icon={ListTodo}>
              <AndamentoDoPedido
                p={p}
                itens={itens}
                notas={notas}
                beneficiarios={beneficiarios}
                avisos={avisos}
                hoje={hoje}
                podeGerir={podeGerir}
                onAcao={onAcao}
                onAlterar={() => setEditando(true)}
                onAnular={() => setAnulando(true)}
                ccga={acoesCcga}
                onOrdem={(modo, contratos) => setOrdem({ modo, contratos })}
              />
            </InstrumentSection>
          )}
          {activeTab === 'itens' && (
            <InstrumentSection id="pedido-itens" title="Itens por ata" subtitle="Cada item com o beneficiário, a solicitação, a nota e o contrato" icon={Layers}>
              <LinhasPorAta
                p={p}
                itens={itens}
                beneficiarios={beneficiarios}
                notas={notas}
                precos={precos}
                daNota={{ precos: precosDaNota, carregando: carregandoPrecosDaNota }}
                podeGerir={podeGerir}
                podeVerContratos={podeVerContratos}
                hoje={hoje}
                itemDeOrigem={itemDeOrigem}
                onAcao={onAcao}
                conferencia={conferenciaPorItem}
                resolvidos={resolvidos}
                entregas={entregasDasLinhas}
                onInformarBeneficiario={podeGerir && jaEmpenhado(p.etapa) ? () => setInformandoBeneficiario(true) : undefined}
              />
              {/* As rodadas de empenho saíram do Andamento (protótipo v7); o envio à CGOFI fica só em "Com você". */}
              <div style={{ marginTop: '1rem' }}>
                <RodadasDoPedido p={p} notas={notas} podeGerir={false} onAcao={onAcao} />
              </div>
              {(() => {
                const tiradas = p.linhas.filter((l) => l.cancelada);
                if (!tiradas.length) return null;
                return (
                  <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: '0.75rem' }} data-testid={`pedido360-tiradas-${p.id}`}>
                    {tiradas.length} {tiradas.length === 1 ? 'item tirado' : 'itens tirados'} do pedido: {[...new Set(tiradas.map((l) => l.canceladaMotivo).filter(Boolean))].join(' ')}
                  </div>
                );
              })()}
            </InstrumentSection>
          )}
          {activeTab === 'execucao' && (
            <InstrumentSection id="pedido-execucao" title="Execução" subtitle="Da nota de empenho ao pagamento, nota por nota" icon={Wallet}>
              <ExecucaoDoPedidoAba
                p={p}
                itens={itens}
                notas={notas}
                conferencia={conferencia}
                credor={credorDoPedido.get(p.id) ?? SEM_CREDOR}
                podeGerir={podeGerir}
                podeVerContratos={podeVerContratos}
              />
            </InstrumentSection>
          )}
          {activeTab === 'quadro' && (
            <InstrumentSection id="pedido-quadro" title="Quadro do ofício" subtitle="O quadro da minuta do ofício, para copiar" icon={FileText}>
              <QuadroGabinete autor={autor} linhas={linhasAtivas(p)} data={p.reservadoEm} minutaValidaAte={p.minutaValidaAte} emenda={emendaDoPedidoNoQuadro(p)} testId="pedido360-quadro" />
            </InstrumentSection>
          )}
        </Instrument360TabPanel>
      )}

      {editando && (
        <PedidoModal
          pedido={p}
          autores={autores}
          itens={itensLista}
          kits={kits}
          beneficiarios={beneficiariosLista}
          reservadoFora={reservadoPorItem(pedidos, p.id)}
          ultimoContato={ultimoContatoPorAutor(pedidos)}
          hoje={hoje}
          onClose={() => setEditando(false)}
        />
      )}
      {ordem && (
        <OrdemFornecimentoModal
          modo={ordem.modo}
          pedido={p}
          pedidos={pedidos}
          notas={notas}
          contratos={ordem.contratos}
          nomeDoOutro={(q) => `${nomeDoPedido(q)} · ${(q.autorId && autorPorId.get(q.autorId)?.nome) || AUTOR_A_DEFINIR}`}
          onClose={() => setOrdem(null)}
        />
      )}
      {informandoBeneficiario && (
        <InformarBeneficiarioModal
          pedido={p}
          itens={itens}
          beneficiariosLista={beneficiariosLista}
          ufDoAutor={autor?.uf ?? null}
          nomeDoAutor={nomeDoAutor}
          entregas={entregasDasLinhas}
          onClose={() => setInformandoBeneficiario(false)}
        />
      )}
      {anulando && <AnulacaoModal pedido={p} itens={itens} notas={notas} nomeDoAutor={nomeDoAutor} onClose={() => setAnulando(false)} />}
      {janela?.acao === 'QUADROS_AUTORIZACAO' && janela.contexto?.ataKey && (
        <AutorizacaoQuadrosModal pedido={p} ataKey={janela.contexto.ataKey} pedidos={pedidos} itens={itens} autores={autorPorId} beneficiarios={beneficiarios} podeGerir={podeGerir} onClose={() => setJanela(null)} />
      )}
      {ccga === 'ENVIAR' && <EnviarCcgaModal pedido={p} itens={itens} notas={notas} nomeDoAutor={nomeDoAutor} onClose={() => setCcga(null)} />}
      {ccga === 'DESFAZER' && <DesfazerEnvioCcgaModal pedido={p} itens={itens} notas={notas} nomeDoAutor={nomeDoAutor} onClose={() => setCcga(null)} />}
      {ccga === 'VOLTAR' && <VoltarEtapaModal pedido={p} nomeDoAutor={nomeDoAutor} onClose={() => setCcga(null)} />}
      {janela && empenhoPorAta && (janela.acao === 'EMPENHADO' || janela.acao === 'MAIS_EMPENHADO') && (
        <ConferirEmpenhoModal pedido={p} itens={itens} notas={notas} nomeDoBeneficiario={nomeDoBeneficiario} onClose={() => setJanela(null)} />
      )}
      {janela && janela.acao !== 'QUADROS_AUTORIZACAO' && !(empenhoPorAta && (janela.acao === 'EMPENHADO' || janela.acao === 'MAIS_EMPENHADO')) && (
        <EtapaPedidoModal pedido={p} acao={janela.acao} contexto={janela.contexto} itens={itens} nomeDoAutor={nomeDoAutor} onClose={() => setJanela(null)} />
      )}
    </Instrument360Page>
  );
};

