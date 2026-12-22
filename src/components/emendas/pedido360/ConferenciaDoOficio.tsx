import React, { useMemo, useState } from 'react';
import { AppButton } from '../../../design-system/components/AppButton';
import { ActionButton } from '../../../design-system/components/ActionButton';
import { AppDateInput, AppInput, AppSelect, AppTextarea } from '../../../design-system/components/FormFields';
import { useToast } from '../../../design-system/components/Toast';
import { hojeEmBrasilia, useAutoresEmendas, useConferirOficio, useEmendasSiop, usePedidoEmDiaNaTela, useRegistrarOficioRetificador } from '../../../hooks/useEmendas';
import { formatCurrency, formatNumber } from '../../../utils/format';
import {
  ataDoItem,
  conferirNumeroDaEmenda,
  documentoSeiDaEtapaValido,
  identificacaoDoPedido,
  jaEmpenhado,
  lerNumeroDaEmenda,
  numeroDaEmendaEmTexto,
  precoParaEmenda,
  linhasAtivas,
  rodadaDoPedido
} from '../../../utils/emendasPedidos';
import {
  ajustesFeitos,
  cabeNaEmenda,
  linhaSemEmpenho,
  linhasParaConferir,
  linhasParaSalvar,
  livrePorItem,
  passaDoSaldo,
  PONTOS_SIOP,
  oficioForaDoPrazo,
  precosQueMudaram,
  precoUnitarioDeHoje,
  precoUnitarioEmpenhado,
  sobraDaEmendaParaOPedido,
  travaDoBeneficiario,
  trocouBeneficiario,
  type TravaDoBeneficiario,
  type PistasDoPrecoEmpenhado,
  type PrecoDaNota,
  type PrecoEmpenhado,
  valorDosItens,
  type LinhaConferida
} from '../../../utils/emendasConferenciaOficio';
import { curto, dataBR, diasEntre, passouDoCorte } from '../../../utils/emendasKits';
import { podeReservar, reajusteDoItem } from '../../../utils/emendasReajuste';
import { daUfDoParlamentar } from '../../../utils/emendasBeneficiarios';
import { lerValorBR, mascaraValorBR } from '../../../utils/mascaras';
import { rotuloBeneficiario, type AutorEmenda, type BeneficiarioEmenda, type ItemCaep, type NotaDaLinha, type PedidoEmenda } from '../../../services/emendasService';
import type { PrecoDoItem } from '../../../services/emendasQuadroService';
import type { EntregaDaLinha } from '../../../services/fiscalizacaoService';
import { BeneficiarioDaLinha } from '../emendasPartes';

interface Props {
  pedido: PedidoEmenda;
  pedidos: PedidoEmenda[];
  itens: Map<string, ItemCaep>;
  itensLista: ItemCaep[];
  beneficiarios: Map<string, BeneficiarioEmenda>;
  beneficiariosLista: BeneficiarioEmenda[];
  autor: AutorEmenda | undefined;
  nomeDoAutor: string;
  precos: Map<string, PrecoDoItem> | undefined;
  reservadoFora: Map<string, number>;
  hoje: string;
  /** Aberta pelo "Ofício com divergência": já começa no pedido da nova minuta. */
  iniciarDevolvendo?: boolean;
  onSair: () => void;
  /** Nova minuta registrada: o pedido voltou para a reserva e a tela vai para o quadro do ofício. */
  onNovaMinuta: () => void;
  /**
   * Ofício retificador (migration 249): o pedido já conferido abre igual, sem a parte do SIOP e sem as marcas. A CAEP
   * informa o SEI do retificador, ajusta os itens e confirma que a soma bate com ele.
   */
  retificador?: boolean;
  /** Preço unitário do item na nota de cada linha (migration 336), para o retificador depois do empenho. */
  precosDaNota?: Map<string, PrecoDaNota>;
  /** A nota ligada a cada linha: o item fora da nota ou complementar sem nota não está empenhado (migration 356). */
  notas?: Map<string, NotaDaLinha>;
  /** Entregas da Fiscalização por linha: a troca do beneficiário trava depois de entregue e a entrega acompanha a troca. */
  entregas?: Map<string, EntregaDaLinha[]>;
}

const centavosDe = (v: number): number => Math.round(v * 100) / 100;

const valorBR = (v: number) =>
  v.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

/**
 * Conferência do ofício (protótipo aprovado em 28/10/2026): dentro do Pedido 360, numa área larga. (1) O ofício pede o
 * que está no pedido? Cada item com ✓, e o pedido se ajusta ao ofício (quantidade, retirar, acrescentar). (2) A emenda
 * no SIOP bate? Os 6 pontos que o SIOP mostra, e o pedido cabe no que sobra da emenda. Desde 29/10/2026 (migration 246)
 * o ofício tem de pedir o valor do pedido pelo preço de hoje, centavo a centavo, chegar no prazo da minuta e com o preço
 * que a minuta levou; o banco confere o prazo e o preço.
 * No fim, "Tudo confere" grava os ajustes e a conferência juntos; "Não bate: gerar nova minuta" grava os ajustes e
 * devolve o ofício (o pedido volta para a reserva e o quadro sai com o preço de hoje). As marcas não ficam gravadas.
 */
export const ConferenciaDoOficio: React.FC<Props> = ({
  pedido,
  pedidos,
  itens,
  itensLista,
  beneficiarios,
  beneficiariosLista,
  autor,
  nomeDoAutor,
  precos,
  reservadoFora,
  hoje,
  iniciarDevolvendo = false,
  onSair,
  onNovaMinuta,
  retificador = false,
  precosDaNota,
  notas,
  entregas
}) => {
  const toast = useToast();
  const conferir = useConferirOficio();
  const registrarRetificador = useRegistrarOficioRetificador();
  // Retificador: o SEI e o dia em que chegou; "Não confere" só explica, não grava.
  const [seiRetificador, setSeiRetificador] = useState('');
  const [dataRetificador, setDataRetificador] = useState(hojeEmBrasilia());
  const [naoConfere, setNaoConfere] = useState(false);
  const oficioQueVale = pedido.oficioValorDocumentoSei ?? pedido.oficioDocumentoSei;
  // Depois do empenho (migration 251): os itens empenhados não descem nem saem; o que sobe ou entra é complementar.
  const depoisDoEmpenho = retificador && jaEmpenhado(pedido.etapa);
  // Migration 356 (21/12/2026): no pedido empenhado, o item fora da nota da ata (ou complementar ainda sem nota) não está
  // empenhado: vale pelo preço de hoje e pode ser retirado.
  const semEmpenho = useMemo(
    () => new Set(depoisDoEmpenho ? linhasAtivas(pedido).filter((l) => linhaSemEmpenho(l, notas?.get(l.id))).map((l) => l.id) : []),
    [depoisDoEmpenho, pedido, notas]
  );
  const empenhada = (l: LinhaConferida) => depoisDoEmpenho && l.original > 0 && !(l.id && semEmpenho.has(l.id));
  const emDiaNaTela = usePedidoEmDiaNaTela();
  const { data: emendasSiop } = useEmendasSiop();
  const { data: autores = [] } = useAutoresEmendas();

  // Parte 1: as linhas do pedido ajustadas ao ofício.
  const [linhas, setLinhas] = useState<LinhaConferida[]>(() => linhasParaConferir(pedido).map((l) => (retificador ? { ...l, confere: true } : l)));
  const [seiOficio, setSeiOficio] = useState(pedido.oficioValorDocumentoSei ?? pedido.oficioDocumentoSei ?? '');
  const [acrescentando, setAcrescentando] = useState(false);
  const [novoItem, setNovoItem] = useState('');
  const [novoBeneficiario, setNovoBeneficiario] = useState('');
  const [novaQuantidade, setNovaQuantidade] = useState('1');
  const [todasUfs, setTodasUfs] = useState(false);
  const [erroNovo, setErroNovo] = useState<string | null>(null);

  // Parte 2: a emenda no SIOP. Pedido criado a partir da emenda registrada (migration 205) já vem com ela.
  const daEmenda = pedido.emendaId ? emendasSiop?.find((e) => e.id === pedido.emendaId) : undefined;
  const anoDeHoje = Number(hojeEmBrasilia().slice(0, 4));
  const [emenda, setEmenda] = useState(pedido.siopEmenda ? numeroDaEmendaEmTexto(pedido.siopEmenda) : '');
  const [anoEmenda, setAnoEmenda] = useState(pedido.siopEmendaAno ?? anoDeHoje);
  const [valor, setValor] = useState(pedido.siopValor != null ? valorBR(pedido.siopValor) : '');
  const [gnd, setGnd] = useState(pedido.siopGnd ?? 'GND-4');
  const [preenchido, setPreenchido] = useState(false);
  // Ajuste durante a renderização (a emenda pode chegar depois de a tela abrir), uma vez só.
  if (!preenchido && daEmenda && !pedido.siopEmenda) {
    setPreenchido(true);
    setEmenda(numeroDaEmendaEmTexto(daEmenda.numero));
    setAnoEmenda(daEmenda.ano);
    setValor(daEmenda.valor != null ? valorBR(daEmenda.valor) : '');
    setGnd(daEmenda.gnd ?? 'GND-4');
  }
  // Migration 243 (D5): o nº vem da reserva e só se confirma; trocar a emenda pede o motivo.
  const numeroDaReserva = pedido.siopEmenda ?? daEmenda?.numero ?? null;
  const anoDaReserva = pedido.siopEmendaAno ?? daEmenda?.ano ?? null;
  const [trocandoEmenda, setTrocandoEmenda] = useState(false);
  const [motivoTroca, setMotivoTroca] = useState('');
  const emendaTravada = Boolean(numeroDaReserva) && !trocandoEmenda;
  const [corrigindoSiop, setCorrigindoSiop] = useState(false);
  const [data, setData] = useState(hojeEmBrasilia());
  const [pontos, setPontos] = useState<Record<string, boolean>>({});

  // Rodapé: a nova minuta.
  const [devolvendo, setDevolvendo] = useState(iniciarDevolvendo);
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);

  const anosDaEmenda = [...new Set([...Array.from({ length: 5 }, (_, i) => anoDeHoje - i), anoEmenda])].sort((a, b) => b - a);
  const digitarEmenda = (texto: string) => {
    const lido = lerNumeroDaEmenda(texto);
    if (lido?.ano) {
      setAnoEmenda(lido.ano);
      setEmenda(numeroDaEmendaEmTexto(lido.numero));
    } else setEmenda(texto);
  };
  const emendaLida = lerNumeroDaEmenda(emenda);
  const conferenciaDaEmenda = emendaLida ? conferirNumeroDaEmenda(pedido, emendaLida.numero, emendaLida.ano ?? anoEmenda, pedidos) : null;
  const nomeDe = (autorId: string | null) => autores.find((a) => a.id === autorId)?.nome ?? 'outro parlamentar';
  // A emenda dividida em vários pedidos do mesmo processo: o processo uma vez só ("todos do Processo …").
  const idsDosOutros = [...new Set((conferenciaDaEmenda?.mesmaEmenda ?? []).map((x) => identificacaoDoPedido(x)))];
  const identificacoesDosOutros = idsDosOutros.length === 1 && (conferenciaDaEmenda?.mesmaEmenda.length ?? 0) > 1 ? `todos do ${idsDosOutros[0]}` : idsDosOutros.join(', ');
  const registrada = emendaLida ? emendasSiop?.find((e) => e.numero === emendaLida.numero && e.ano === (emendaLida.ano ?? anoEmenda)) : undefined;
  // Emenda registrada na reserva sem o valor: o valor do SIOP entra aqui.
  const digitaValorDaEmenda = !registrada || registrada.valor == null || corrigindoSiop;
  const valorDigitado = lerValorBR(valor);
  const valorDaEmenda = digitaValorDaEmenda ? valorDigitado : registrada.valor;
  const trocouEmenda = Boolean(numeroDaReserva && emendaLida && (emendaLida.numero !== numeroDaReserva || (anoDaReserva != null && (emendaLida.ano ?? anoEmenda) !== anoDaReserva)));

  const nomeDoItem = (l: Pick<LinhaConferida, 'tipo' | 'itemKey' | 'kitNome'>): string => {
    if (l.tipo === 'KIT') return `${l.kitNome ?? 'kit'} (kit)`;
    const i = l.itemKey ? itens.get(l.itemKey) : undefined;
    return i?.nomeCurto?.trim() || curto(i?.descricao ?? l.itemKey ?? '', 48);
  };
  const siglaDe = (id: string | null) => {
    const b = id ? beneficiarios.get(id) : undefined;
    return b ? b.sigla || b.nome : 'sem beneficiário';
  };
  const nomeParaHistorico = (l: LinhaConferida) => `${nomeDoItem(l)} → ${siglaDe(l.beneficiarioId)}`;

  const livre = useMemo(() => livrePorItem(linhas, itens, reservadoFora), [linhas, itens, reservadoFora]);
  // O pedido pelo preço de hoje tem de caber no que sobra da emenda (28/10/2026) e ser o valor do ofício (29/10/2026).
  const valorDosItensDoPedido = valorDosItens(linhas, itens, precos);
  // Migration 336 (D1, 10/12/2026): o que já foi empenhado vale pelo preço do empenho (nota, minuta ou informado).
  const [informados, setInformados] = useState<Record<string, { valor: string; sei: string }>>({});
  // D2: o retificador pode vir pelo preço do empenho ou pelo reajustado; a CAEP decide, item a item, se mantém o valor
  // do empenho (padrão) ou passa ao preço de hoje. Passar ao preço de hoje = anular a nota e empenhar de novo.
  const [peloPrecoDeHoje, setPeloPrecoDeHoje] = useState<Set<string>>(
    () => new Set(linhasAtivas(pedido).filter((l) => l.reempenharPrecoDeHoje).map((l) => l.id))
  );
  const escolher = (chave: string, hoje: boolean) =>
    setPeloPrecoDeHoje((s) => {
      const n = new Set(s);
      if (hoje) n.add(chave);
      else n.delete(chave);
      return n;
    });
  const informadoDaLinha = new Map(
    Object.entries(informados)
      .filter(([, v]) => (lerValorBR(v.valor) ?? 0) > 0 && documentoSeiDaEtapaValido(v.sei.replace(/\D/g, '')))
      .map(([k, v]) => [k, { unitario: lerValorBR(v.valor) as number, sei: v.sei.replace(/\D/g, '') }])
  );
  const pistas: PistasDoPrecoEmpenhado = { notaDaLinha: precosDaNota, informadoDaLinha };
  const empenhadoDaLinha = (l: LinhaConferida) => (empenhada(l) && !l.retirada ? precoUnitarioEmpenhado(l, pedido, pistas) : null);
  const reempenha = (l: LinhaConferida) => peloPrecoDeHoje.has(l.chave) && empenhadoDaLinha(l) != null;
  /** Valor da linha: a parte empenhada pelo preço do empenho (ou pelo de hoje, se for empenhada de novo) e o resto pelo de hoje. */
  const valorDaLinhaConferida = (l: LinhaConferida): number | null => {
    if (l.retirada) return 0;
    const hojeUn = precoUnitarioDeHoje(l, itens, precos);
    const emp = empenhadoDaLinha(l);
    if (!emp || reempenha(l)) return centavosDe(l.quantidade * hojeUn);
    if (emp.unitario == null) return null;
    const parteEmpenhada = Math.min(l.quantidade, l.original);
    return centavosDe(parteEmpenhada * emp.unitario + (l.quantidade - parteEmpenhada) * hojeUn);
  };
  const aReempenhar = linhas.filter(reempenha);
  const semPrecoDoEmpenho = depoisDoEmpenho ? linhas.filter((l) => !l.retirada && valorDaLinhaConferida(l) == null) : [];
  const valorEmpenhado = depoisDoEmpenho
    ? centavosDe(
        linhas.reduce((s, l) => {
          const emp = empenhadoDaLinha(l);
          return s + (emp?.unitario != null ? l.original * emp.unitario : 0);
        }, 0)
      )
    : 0;
  // Diferença dos itens empenhados de novo: o preço de hoje menos o do empenho, na quantidade empenhada.
  const diferencaDoReempenho = centavosDe(
    aReempenhar.reduce((s, l) => {
      const emp = empenhadoDaLinha(l);
      return s + (emp?.unitario != null ? l.original * (precoUnitarioDeHoje(l, itens, precos) - emp.unitario) : 0);
    }, 0)
  );
  // Acréscimos depois do empenho: a quantidade a mais de cada item e os itens novos, pelo preço de hoje.
  const acrescimos = depoisDoEmpenho
    ? linhas
        .filter((l) => !l.retirada && l.quantidade > l.original)
        .map((l) => ({ linha: l, quantidade: l.quantidade - l.original, valor: (l.quantidade - l.original) * precoUnitarioDeHoje(l, itens, precos) }))
    : [];
  // A soma depois do empenho é a das linhas (migration 336): o empenhado pelo preço do empenho, o que será empenhado de
  // novo e os acréscimos pelo preço de hoje. Antes era o ofício anterior mais os acréscimos, que não batia com o
  // empenhado em pedidos antigos. Antes do empenho, os itens pelo preço de hoje.
  const total = depoisDoEmpenho ? centavosDe(linhas.reduce((s, l) => s + (valorDaLinhaConferida(l) ?? 0), 0)) : valorDosItensDoPedido;
  // Anulação registrada depois do ofício que vale: o valor anterior pode incluir itens que saíram.
  const desdeOOficio = [...(pedido.movimentos ?? [])].reverse().find((m) => m.acao === 'RETIFICADOR')?.data ?? pedido.oficioEm;
  const anuladoDepois = depoisDoEmpenho && (pedido.anulacoes ?? []).some((a) => !desdeOOficio || a.anuladoEm >= desdeOOficio.slice(0, 10));
  const conta = valorDaEmenda != null && valorDaEmenda > 0 ? sobraDaEmendaParaOPedido(valorDaEmenda, conferenciaDaEmenda?.mesmaEmenda ?? [], itens, precos) : null;
  // Pedido completado com outra emenda (migration 211): o sistema não tem o valor dela, então não trava; a CAEP confere.
  const comOutraEmenda = pedido.outrasEmendas.length > 0;
  const cabe = conta != null && (comOutraEmenda || cabeNaEmenda(total, conta.sobra));
  // O preço e o prazo da minuta são do primeiro ofício: o retificador usa o preço de hoje.
  const mudaram = retificador ? [] : precosQueMudaram(linhas, pedido, itens, precos);
  const ajustes = ajustesFeitos(linhas, nomeParaHistorico, siglaDe);
  const trocas = linhas.filter(trocouBeneficiario);
  const ficam = linhas.filter((l) => !l.retirada);
  const conferidas = linhas.filter((l) => l.retirada || l.confere).length;
  const pontosMarcados = PONTOS_SIOP.filter((x) => pontos[x.chave]).length;
  const foraDoPrazo = !retificador && oficioForaDoPrazo(pedido);
  const semBeneficiario = ficam.filter((l) => !l.beneficiarioId).length;
  const foraDoSaldo = linhas.filter((l) => passaDoSaldo(l, livre));
  const rodada = rodadaDoPedido(pedido);

  // Grupos por ata, na ordem em que aparecem; os kits juntos no fim.
  const grupos = useMemo(() => {
    const m = new Map<string, LinhaConferida[]>();
    for (const l of linhas) {
      const chave = l.tipo === 'KIT' || !l.itemKey ? 'KITS' : ataDoItem(l.itemKey);
      if (!m.has(chave)) m.set(chave, []);
      m.get(chave)!.push(l);
    }
    return [...m.entries()].sort(([a], [b]) => (a === 'KITS' ? 1 : b === 'KITS' ? -1 : 0));
  }, [linhas]);

  const mudar = (chave: string, f: (l: LinhaConferida) => LinhaConferida) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? f(l) : l)));
  const retirar = (l: LinhaConferida) => (l.original === 0 ? setLinhas((ls) => ls.filter((x) => x.chave !== l.chave)) : mudar(l.chave, (x) => ({ ...x, retirada: true })));

  // Acrescentar: item com alocação da CAEP, saldo livre e ata dentro do prazo de indicação; órgão da UF do parlamentar.
  const ufDoAutor = autor?.uf ?? null;
  const itensParaAcrescentar = useMemo(
    () =>
      itensLista
        .filter(
          (i) =>
            !i.ataEncerrada &&
            !(i.vigenciaFinal && passouDoCorte(diasEntre(hoje, i.vigenciaFinal))) &&
            podeReservar(reajusteDoItem(precos?.get(i.itemKey), hoje)) &&
            livre(i.itemKey) > 0
        )
        .sort(
          (a, b) =>
            a.numeroAta.localeCompare(b.numeroAta) ||
            a.numeroItem.localeCompare(b.numeroItem, 'pt-BR', {
              numeric: true
            })
        ),
    [itensLista, hoje, livre, precos]
  );
  const beneficiariosParaAcrescentar = useMemo(() => {
    const doPedido = new Set(linhas.map((l) => l.beneficiarioId).filter(Boolean));
    return (
      beneficiariosLista
        .filter((b) => b.ativo && (todasUfs || daUfDoParlamentar(b, ufDoAutor)))
        // Os órgãos que já estão no pedido vêm primeiro.
        .sort((a, b) => Number(doPedido.has(b.id)) - Number(doPedido.has(a.id)) || rotuloBeneficiario(a).localeCompare(rotuloBeneficiario(b), 'pt-BR'))
    );
  }, [beneficiariosLista, linhas, todasUfs, ufDoAutor]);
  const acrescentar = () => {
    const i = itens.get(novoItem);
    const q = Number(novaQuantidade.replace(/\D/g, ''));
    if (!i) return setErroNovo('Escolha o item da ata.');
    if (!novoBeneficiario) return setErroNovo('Escolha o órgão que recebe.');
    if (!(q > 0)) return setErroNovo('Informe a quantidade.');
    if (q > livre(i.itemKey)) return setErroNovo(`A CAEP tem ${formatNumber(livre(i.itemKey))} livres deste item. Sem saldo, gere nova minuta sem ele.`);
    setLinhas((ls) => [
      ...ls,
      {
        chave: `nova-${ls.length}-${i.itemKey}`,
        id: null,
        tipo: 'ITEM',
        itemKey: i.itemKey,
        kitId: null,
        kitNome: null,
        kitComposicao: null,
        beneficiarioId: novoBeneficiario,
        quantidade: q,
        original: 0,
        retirada: false,
        confere: true
      }
    ]);
    setAcrescentando(false);
    setNovoItem('');
    setNovaQuantidade('1');
    setErroNovo(null);
  };

  const pendencias: string[] = [];
  if (conferidas < linhas.length) pendencias.push(`marcar os itens que batem com o ofício (${linhas.length - conferidas} sem marca)`);
  if (ficam.length === 0) pendencias.push('pelo menos um item no pedido (se o ofício não pede nenhum, cancele o pedido)');
  if (foraDoSaldo.length) pendencias.push('quantidade dentro do saldo livre da CAEP');
  if (semBeneficiario) pendencias.push(`beneficiário em ${semBeneficiario === 1 ? 'um item' : `${semBeneficiario} itens`} (use "Alterar itens")`);
  if (semPrecoDoEmpenho.length) pendencias.push(`o preço da nota em ${semPrecoDoEmpenho.length === 1 ? '1 item empenhado' : `${semPrecoDoEmpenho.length} itens empenhados`} (a nota ainda não foi lida)`);
  if (!(total > 0)) pendencias.push('itens com valor (a soma dos itens é o valor do ofício)');
  if (foraDoPrazo) pendencias.push(`ofício dentro do prazo da minuta (${dataBR(pedido.minutaValidaAte)}): gere nova minuta`);
  if (mudaram.length) pendencias.push('o preço da minuta (mudou depois dela): gere nova minuta');
  if (conta && !cabe) pendencias.push('o pedido caber no valor a indicar da emenda (ajuste os itens ou gere nova minuta)');
  if (seiOficio.trim() && !documentoSeiDaEtapaValido(seiOficio.replace(/\D/g, ''))) pendencias.push('documento SEI do ofício (só números, 7 a 10 dígitos)');
  if (!emenda.trim()) pendencias.push('número da emenda');
  else if (!emendaLida) pendencias.push('nº da emenda com 8 dígitos (ex.: 4095 0004), ou 12 com o ano na frente');
  if (digitaValorDaEmenda && !(valorDigitado != null && valorDigitado > 0)) pendencias.push('valor da emenda no SIOP');
  if (trocouEmenda && !motivoTroca.trim()) pendencias.push('motivo da troca da emenda');
  if (pontosMarcados < PONTOS_SIOP.length) pendencias.push('marcar os 6 pontos do SIOP');

  const seiDoRetificador = seiRetificador.replace(/\D/g, '');
  const pendenciasDoRetificador: string[] = [];
  if (!documentoSeiDaEtapaValido(seiDoRetificador)) pendenciasDoRetificador.push('documento SEI do retificador (só números, 7 a 10 dígitos)');
  else if (seiDoRetificador === oficioQueVale) pendenciasDoRetificador.push('o SEI do retificador (este é o do ofício que vale hoje)');
  if (!dataRetificador) pendenciasDoRetificador.push('dia em que o retificador chegou');
  if (ficam.length === 0) pendenciasDoRetificador.push('pelo menos um item no pedido');
  if (foraDoSaldo.length) pendenciasDoRetificador.push('quantidade dentro do saldo livre da CAEP');
  if (semBeneficiario) pendenciasDoRetificador.push(`beneficiário em ${semBeneficiario === 1 ? 'um item' : `${semBeneficiario} itens`}`);
  if (semPrecoDoEmpenho.length) pendenciasDoRetificador.push(`o preço da nota em ${semPrecoDoEmpenho.length === 1 ? '1 item empenhado' : `${semPrecoDoEmpenho.length} itens empenhados`} (a nota ainda não foi lida: digite o preço e o SEI da nota)`);
  if (acrescimos.some((a) => a.linha.tipo === 'KIT')) pendenciasDoRetificador.push('kit não aumenta depois do empenho (acrescente os itens da ata)');

  const confereRetificador = async () => {
    setTentou(true);
    if (pendenciasDoRetificador.length) return;
    try {
      const gravado = await registrarRetificador.mutateAsync({
        id: pedido.id,
        versao: pedido.versao,
        documentoSei: seiDoRetificador,
        data: dataRetificador,
        valorOficio: total,
        ajustes,
        linhas: depoisDoEmpenho ? null : linhasParaSalvar(linhas),
        ...(depoisDoEmpenho
          ? {
              acrescimos: acrescimos.map((a) => ({ itemKey: a.linha.itemKey!, quantidade: a.quantidade, beneficiarioId: a.linha.beneficiarioId! })),
              retirar: linhas.filter((l) => l.retirada && l.id && semEmpenho.has(l.id)).map((l) => l.id as string),
              beneficiarios: trocas.map((l) => ({ linhaId: l.id as string, beneficiarioId: l.beneficiarioId as string })),
              reempenhar: aReempenhar.map((l) => l.id as string),
              precosDoEmpenho: linhas
                .filter((l) => empenhadoDaLinha(l)?.unitario != null)
                .map((l) => {
                  const e = empenhadoDaLinha(l)!;
                  return { linhaId: l.id as string, preco: e.unitario as number, fonte: e.fonte, detalhe: e.detalhe };
                })
            }
          : {})
      });
      toast.success(
        `${nomeDoAutor}: ofício retificador SEI ${seiDoRetificador} registrado (${formatCurrency(total)})${ajustes.length ? `, com ${ajustes.length === 1 ? '1 ajuste' : `${ajustes.length} ajustes`} nos itens` : ''}.`
      );
      if (!emDiaNaTela(gravado.id, gravado.versao)) toast.show('Registrado, mas a tela ainda não mostra a mudança. Clique em "Atualizar" no alto da tela.', 'warning');
      onSair();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const motivoSugerido = (): string => {
    if (foraDoPrazo) return `O ofício chegou em ${dataBR(pedido.oficioEm)}, depois do prazo da minuta (${dataBR(pedido.minutaValidaAte)}). Nova minuta com o preço do dia.`;
    if (mudaram.length)
      return `O preço mudou depois da minuta (${[...new Set(mudaram.map((m) => `ata ${m.numeroAta ?? '?'}`))].join(', ')}). Nova minuta com o preço do dia.`;
    if (conta && !cabe)
      return `O valor dos itens (${formatCurrency(total)}) passa do valor a indicar da emenda (${formatCurrency(conta.sobra)})${mudaram.length ? `: o preço mudou depois da minuta (${[...new Set(mudaram.map((m) => `ata ${m.numeroAta ?? '?'}`))].join(', ')})` : ''}.`;
    return '';
  };
  const abrirDevolucao = () => {
    if (!motivo.trim()) setMotivo(motivoSugerido());
    setDevolvendo(true);
  };

  const ocupado = conferir.isPending || registrarRetificador.isPending;
  const motivoDoAjuste = `Ajustado ao ofício${seiOficio.replace(/\D/g, '') ? ` SEI ${seiOficio.replace(/\D/g, '')}` : ''}`;

  const tudoConfere = async () => {
    setTentou(true);
    if (pendencias.length) return;
    try {
      const gravado = await conferir.mutateAsync({
        id: pedido.id,
        versao: pedido.versao,
        acao: 'CONFERIDO',
        linhas: linhasParaSalvar(linhas),
        motivo: motivoDoAjuste,
        dados: {
          data,
          emenda: emendaLida?.numero,
          ano: emendaLida?.ano ?? anoEmenda,
          ...(digitaValorDaEmenda ? { valor_emenda: valorDigitado } : {}),
          ...(trocouEmenda ? { motivo_troca: motivoTroca.trim() } : {}),
          // Migration 249: o ofício pede a soma dos itens, centavo a centavo; a CAEP só confere.
          valor_oficio: total,
          oficio_valor_documento_sei: seiOficio.replace(/\D/g, '') || null,
          gnd,
          conferencia: {
            ...pontos,
            itens_do_oficio: true,
            valor_do_pedido: total,
            ...(conta ? { sobra_da_emenda: conta.sobra } : {}),
            ajustes
          }
        }
      });
      toast.success(`${nomeDoAutor}: ofício conferido${ajustes.length ? ` e pedido ajustado (${ajustes.length === 1 ? '1 ajuste' : `${ajustes.length} ajustes`})` : ''}.`);
      if (!emDiaNaTela(gravado.id, gravado.versao)) toast.show('Registrado, mas a tela ainda não mostra a mudança. Clique em "Atualizar" no alto da tela.', 'warning');
      onSair();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const gerarNovaMinuta = async () => {
    if (!motivo.trim()) {
      setTentou(true);
      return;
    }
    if (foraDoSaldo.length || ficam.length === 0) {
      toast.error(ficam.length === 0 ? 'Deixe pelo menos um item no pedido.' : 'Há quantidade acima do saldo livre da CAEP: corrija antes de gerar a nova minuta.');
      return;
    }
    try {
      await conferir.mutateAsync({
        id: pedido.id,
        versao: pedido.versao,
        acao: 'DIVERGENCIA',
        linhas: linhasParaSalvar(linhas),
        motivo: motivoDoAjuste,
        dados: {
          data,
          texto: `${motivo.trim()}${ajustes.length ? ` Ajustes ao ofício: ${ajustes.join('; ')}.` : ''}`
        }
      });
      toast.success(
        `Ofício devolvido. O pedido voltou para a reserva (${rodada + 1}ª minuta): o quadro do ofício já está com ${ajustes.length ? 'os ajustes e ' : ''}o preço de hoje.`
      );
      onNovaMinuta();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="conferencia-oficio" data-testid="conferencia-oficio">
      <div className="conferencia-oficio__topo">
        <div>
          <h2 className="conferencia-oficio__titulo">{retificador ? 'Ofício retificador' : 'Conferência do ofício'}</h2>
          <div className="conferencia-oficio__sub">
            {nomeDoAutor} · {identificacaoDoPedido(pedido)}
            {retificador ? (oficioQueVale ? ` · substitui o ofício SEI ${oficioQueVale}` : '') : pedido.oficioDocumentoSei ? ` · ofício SEI ${pedido.oficioDocumentoSei}` : ''}
          </div>
        </div>
        <AppButton variant="outline" size="sm" onClick={onSair} disabled={ocupado} data-testid="conferencia-sair">
          {retificador ? 'Sair sem gravar' : 'Sair da conferência'}
        </AppButton>
      </div>

      {retificador && (
        <section className="conferencia-oficio__parte" aria-labelledby="retificador-parte-0">
          <div className="conferencia-oficio__parte-cab">
            <h3 id="retificador-parte-0">Qual é o ofício retificador?</h3>
            <span className="conferencia-oficio__dica">
              {depoisDoEmpenho
                ? 'Ele substitui o ofício anterior, que fica no histórico do pedido. O pedido continua na etapa; os itens empenhados não mudam e o que o retificador acrescenta pede empenho complementar (nova solicitação).'
                : 'Ele substitui o ofício anterior, que fica no histórico do pedido. Se os itens mudarem, o pedido volta para "Conferido no SIOP" e a solicitação de empenho é refeita.'}
            </span>
          </div>
          <div className="conferencia-oficio__grade">
            <AppInput
              label="Documento SEI do retificador *"
              hint="Só números, 7 a 10 dígitos."
              inputMode="numeric"
              value={seiRetificador}
              onChange={(e) => setSeiRetificador(e.target.value)}
              error={tentou && !documentoSeiDaEtapaValido(seiDoRetificador) ? 'Informe o SEI do retificador.' : undefined}
              data-testid="retificador-sei"
            />
            <AppDateInput label="Recebido em *" value={dataRetificador} onValueChange={setDataRetificador} />
          </div>
        </section>
      )}

      <section className="conferencia-oficio__parte" aria-labelledby="conferencia-parte-1">
        <div className="conferencia-oficio__parte-cab">
          {!retificador && <span className="conferencia-oficio__num">1</span>}
          <h3 id="conferencia-parte-1">{retificador ? 'Ajuste os itens ao retificador' : 'O ofício pede o que está no pedido?'}</h3>
          <span className="conferencia-oficio__dica">
            {depoisDoEmpenho
              ? 'Aumente ou acrescente itens como o retificador pede. Os itens empenhados não diminuem: para baixar, registre a anulação antes. O item que ficou fora da nota pode ser retirado.'
              : retificador
              ? 'Mude as quantidades, retire ou acrescente itens como o retificador pede.'
              : 'Marque cada item que bate com o ofício. Se o ofício mudou a quantidade, ajuste; se tirou um item, retire; se pediu outro, acrescente.'}
          </span>
        </div>

        {grupos.map(([chave, ls]) => {
          const item = chave === 'KITS' ? undefined : itensLista.find((i) => ataDoItem(i.itemKey) === chave);
          const ok = ls.filter((l) => l.retirada || l.confere).length;
          return (
            <div key={chave} className="emendas-bloco-ata" data-testid={`conferencia-ata-${item?.numeroAta ?? 'kits'}`}>
              <div className="conferencia-oficio__ata-cab">
                <strong>{item ? `Ata ${item.numeroAta}` : 'Kits'}</strong>
                {item?.fornecedor && <span className="emendas-bloco-ata__forn">{item.fornecedor}</span>}
                <span style={{ flex: 1 }} />
                {!retificador && (
                  <span className={`conferencia-oficio__contagem${ok === ls.length ? ' conferencia-oficio__contagem--ok' : ''}`}>
                    {ok} de {ls.length} conferidos
                  </span>
                )}
              </div>
              <div className="conferencia-oficio__tabela">
                <table>
                  <thead>
                    <tr>
                      {!retificador && <th className="conferencia-oficio__c">Confere</th>}
                      <th>Item</th>
                      <th>Beneficiário</th>
                      <th className="conferencia-oficio__n">Quantidade</th>
                      <th className="conferencia-oficio__n">{depoisDoEmpenho ? 'Preço' : 'Preço de hoje'}</th>
                      <th className="conferencia-oficio__n">Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {ls.map((l) => {
                      const unitario = precoUnitarioDeHoje(l, itens, precos);
                      const passa = passaDoSaldo(l, livre);
                      const classe = l.retirada ? 'retirada' : l.original === 0 ? 'nova' : l.confere ? 'ok' : '';
                      return (
                        <tr key={l.chave} className={classe ? `conferencia-oficio__linha--${classe}` : undefined} data-testid={`conferencia-linha-${l.chave}`}>
                          {!retificador && (
                          <td className="conferencia-oficio__c">
                            {l.retirada ? (
                              <span className="conferencia-oficio__etiqueta">retirado</span>
                            ) : (
                              <input
                                type="checkbox"
                                className="conferencia-oficio__chk"
                                checked={l.confere}
                                onChange={(e) =>
                                  mudar(l.chave, (x) => ({
                                    ...x,
                                    confere: e.target.checked
                                  }))
                                }
                                aria-label={`Confere: ${nomeDoItem(l)}`}
                                data-testid={`conferencia-confere-${l.chave}`}
                              />
                            )}
                          </td>
                          )}
                          <td className="conferencia-oficio__item">
                            <strong>{nomeDoItem(l)}</strong>
                            {l.original === 0 && <span className="conferencia-oficio__nota conferencia-oficio__nota--nova">acrescentado pelo {retificador ? 'retificador' : 'ofício'}</span>}
                            {l.original > 0 && !l.retirada && l.quantidade !== l.original && (
                              <span className="conferencia-oficio__nota">{retificador ? 'no ofício anterior' : 'no pedido'}: {formatNumber(l.original)}</span>
                            )}
                            {retificador && l.retirada && <span className="conferencia-oficio__nota">retirado pelo retificador</span>}
                            {!l.retirada && l.id && semEmpenho.has(l.id) && (
                              <span className="conferencia-oficio__nota conferencia-oficio__nota--erro" data-testid={`retificador-sem-empenho-${l.chave}`}>
                                {notas?.get(l.id)?.motivo === 'FORA_DA_NOTA' ? 'fora da nota da ata · não empenhado' : 'complementar · ainda sem nota'}
                              </span>
                            )}
                            {passa && <span className="conferencia-oficio__nota conferencia-oficio__nota--erro">passa do saldo livre da CAEP</span>}
                          </td>
                          <td>
                            {retificador && !l.retirada && l.original > 0 ? (
                              <BeneficiarioDoRetificador
                                linha={l}
                                beneficiarios={beneficiarios}
                                opcoes={beneficiariosParaAcrescentar}
                                trava={travaDoBeneficiario(l.id ? entregas?.get(l.id) : undefined)}
                                siglaDe={siglaDe}
                                ufDoAutor={ufDoAutor}
                                todasUfs={todasUfs}
                                onTodasUfs={() => setTodasUfs(true)}
                                onEscolher={(id) => mudar(l.chave, (x) => ({ ...x, beneficiarioId: id }))}
                              />
                            ) : (
                              <BeneficiarioDaLinha linha={l} beneficiarios={beneficiarios} />
                            )}
                          </td>
                          <td className="conferencia-oficio__n">
                            {l.retirada ? (
                              formatNumber(l.original)
                            ) : (
                              <span className="conferencia-oficio__passo">
                                <AppButton
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => mudar(l.chave, (x) => ({ ...x, quantidade: Math.max(depoisDoEmpenho ? Math.max(1, x.original) : 1, x.quantidade - 1) }))}
                                  aria-label="Diminuir"
                                  disabled={l.quantidade <= (depoisDoEmpenho ? Math.max(1, l.original) : 1)}
                                >
                                  −
                                </AppButton>
                                <input
                                  inputMode="numeric"
                                  value={l.quantidade}
                                  onChange={(e) =>
                                    mudar(l.chave, (x) => ({
                                      ...x,
                                      quantidade: Math.max(depoisDoEmpenho ? Math.max(1, x.original) : 1, Number(e.target.value.replace(/\D/g, '')) || 1)
                                    }))
                                  }
                                  aria-label={`Quantidade de ${nomeDoItem(l)}`}
                                  data-testid={`conferencia-qtd-${l.chave}`}
                                />
                                <AppButton
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => mudar(l.chave, (x) => ({ ...x, quantidade: x.quantidade + 1 }))}
                                  aria-label="Aumentar"
                                  disabled={depoisDoEmpenho && l.tipo === 'KIT'}
                                >
                                  +
                                </AppButton>
                              </span>
                            )}
                          </td>
                          <td className="conferencia-oficio__n">
                            <PrecoDaLinha
                              linha={l}
                              hojeUn={unitario}
                              emp={empenhadoDaLinha(l)}
                              informado={informados[l.chave]}
                              onInformar={(v) => setInformados((m) => ({ ...m, [l.chave]: v }))}
                              mostrarErro={tentou}
                              peloPrecoDeHoje={peloPrecoDeHoje.has(l.chave)}
                              onEscolher={(hoje) => escolher(l.chave, hoje)}
                            />
                          </td>
                          <td className="conferencia-oficio__n">
                            {l.retirada ? '—' : valorDaLinhaConferida(l) == null ? <span className="conferencia-oficio__nota conferencia-oficio__nota--erro">falta o preço</span> : formatCurrency(valorDaLinhaConferida(l) as number)}
                          </td>
                          <td className="conferencia-oficio__n">
                            {l.retirada ? (
                              <ActionButton action="desfazer" size="xs" onClick={() => mudar(l.chave, (x) => ({ ...x, retirada: false }))} />
                            ) : empenhada(l) ? (
                              <span className="conferencia-oficio__nota">empenhado</span>
                            ) : (
                              <AppButton size="xs" variant="link" onClick={() => retirar(l)} data-testid={`conferencia-retirar-${l.chave}`}>
                                Retirar
                              </AppButton>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}

        {acrescentando ? (
          <div className="conferencia-oficio__acrescentar" data-testid="conferencia-acrescentar">
            <strong>Acrescentar item pedido no ofício</strong>
            <div className="conferencia-oficio__grade">
              <AppSelect label="Item da ata *" value={novoItem} onChange={(e) => setNovoItem(e.target.value)} data-testid="conferencia-novo-item">
                <option value="">Escolha…</option>
                {itensParaAcrescentar.map((i) => (
                  <option key={i.itemKey} value={i.itemKey}>
                    {nomeDoItem({
                      tipo: 'ITEM',
                      itemKey: i.itemKey,
                      kitNome: null
                    })}{' '}
                    · ata {i.numeroAta} · {formatCurrency(precoParaEmenda(i.itemKey, itens, precos).valor)} · {formatNumber(livre(i.itemKey))} livres
                  </option>
                ))}
              </AppSelect>
              <AppSelect label="Órgão que recebe *" value={novoBeneficiario} onChange={(e) => setNovoBeneficiario(e.target.value)} data-testid="conferencia-novo-beneficiario">
                <option value="">Escolha…</option>
                {beneficiariosParaAcrescentar.map((b) => (
                  <option key={b.id} value={b.id}>
                    {rotuloBeneficiario(b)}
                  </option>
                ))}
              </AppSelect>
              <AppInput
                label="Quantidade *"
                inputMode="numeric"
                value={novaQuantidade}
                onChange={(e) => setNovaQuantidade(e.target.value.replace(/\D/g, ''))}
                data-testid="conferencia-nova-qtd"
              />
            </div>
            {ufDoAutor && (
              <label className="conferencia-oficio__check">
                <input type="checkbox" checked={todasUfs} onChange={(e) => setTodasUfs(e.target.checked)} /> Mostrar órgãos de todas as UFs (hoje só {ufDoAutor})
              </label>
            )}
            {erroNovo && (
              <div className="conferencia-oficio__aviso conferencia-oficio__aviso--erro" role="alert">
                {erroNovo}
              </div>
            )}
            <div className="conferencia-oficio__acoes">
              <AppButton size="sm" onClick={acrescentar} data-testid="conferencia-novo-confirmar">
                Acrescentar
              </AppButton>
              <ActionButton action="cancelar" size="sm" onClick={() => (setAcrescentando(false), setErroNovo(null))} />
            </div>
          </div>
        ) : (
          <div>
            <AppButton size="sm" variant="outline" onClick={() => setAcrescentando(true)} data-testid="conferencia-abrir-acrescentar">
              + Acrescentar item pedido no ofício
            </AppButton>
          </div>
        )}

        <div className="conferencia-oficio__soma">
          <div className="conferencia-oficio__kpi conferencia-oficio__kpi--destaque">
            <span>{depoisDoEmpenho ? 'Empenhado + acréscimos' : `Os itens somam${ajustes.length ? ' (ajustado)' : ''}`}</span>
            <b data-testid="conferencia-total">{formatCurrency(total)}</b>
            <small>{depoisDoEmpenho ? (aReempenhar.length ? 'empenhado pela nota · empenhar de novo e acréscimos pelo preço de hoje' : 'empenhado pelo preço da nota · acréscimos pelo preço de hoje') : 'pelo preço de hoje das atas'}</small>
          </div>
          {depoisDoEmpenho && (
            <div className="conferencia-oficio__kpi">
              <span>Empenhado</span>
              <b>{formatCurrency(valorEmpenhado)}</b>
              <small>{semPrecoDoEmpenho.length ? `falta o preço de ${semPrecoDoEmpenho.length} ${semPrecoDoEmpenho.length === 1 ? 'item' : 'itens'}` : 'itens já empenhados, pelas notas'}</small>
            </div>
          )}
          {depoisDoEmpenho && aReempenhar.length > 0 && (
            <div className="conferencia-oficio__kpi" data-testid="retificador-reempenhar">
              <span>Empenhar de novo</span>
              <b>{formatCurrency(diferencaDoReempenho)}</b>
              <small>a mais em {aReempenhar.length === 1 ? '1 item' : `${aReempenhar.length} itens`}: anular a nota e empenhar pelo preço de hoje</small>
            </div>
          )}
          {retificador ? (
            <div className="conferencia-oficio__kpi">
              <span>Ofício anterior</span>
              <b>{pedido.oficioValor != null ? formatCurrency(pedido.oficioValor) : '—'}</b>
              <small>
                {pedido.oficioValor != null && Math.abs(total - pedido.oficioValor) > 0.004
                  ? `${total < pedido.oficioValor ? 'menos' : 'mais'} ${formatCurrency(Math.abs(total - pedido.oficioValor))} com o retificador`
                  : 'mesmo valor'}
              </small>
            </div>
          ) : (
            <AppInput label="Documento SEI do ofício" hint="Só números, 7 a 10 dígitos." inputMode="numeric" value={seiOficio} onChange={(e) => setSeiOficio(e.target.value)} />
          )}
        </div>
        <span className="conferencia-oficio__dica" data-testid="conferencia-soma-dica">
          {retificador
            ? 'O retificador tem de pedir exatamente esta soma, centavo a centavo: ela vira o valor do ofício. Confira com o valor escrito nele.'
            : 'O ofício tem de pedir exatamente esta soma, centavo a centavo: ela vira o valor do ofício. Se o parlamentar mudou algum item, ajuste acima; se o valor do ofício é outro, gere nova minuta.'}
        </span>
        {depoisDoEmpenho && pedido.oficioValor != null && !semPrecoDoEmpenho.length && valorEmpenhado > 0 && Math.abs(pedido.oficioValor - valorEmpenhado) > 0.004 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status" data-testid="retificador-oficio-x-empenhado">
            O ofício anterior ({formatCurrency(pedido.oficioValor)}) não bate com o empenhado ({formatCurrency(valorEmpenhado)}): {pedido.oficioValor > valorEmpenhado ? `${formatCurrency(pedido.oficioValor - valorEmpenhado)} ficavam presos` : `${formatCurrency(valorEmpenhado - pedido.oficioValor)} faltavam`} na sobra da emenda. Com o retificador, o pedido passa a valer o empenhado mais os acréscimos.
          </div>
        )}
        {depoisDoEmpenho && aReempenhar.length > 0 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status" data-testid="retificador-reempenhar-aviso">
            {aReempenhar.length === 1 ? '1 item empenhado passa' : `${aReempenhar.length} itens empenhados passam`} ao preço de hoje, como pede o retificador. A regra é
            anular a nota e empenhar de novo: o pedido fica com o aviso até a anulação. Ao registrá-la, escolha &quot;Anular e empenhar de novo&quot;; os itens voltam
            ao pedido como complementares, com nova solicitação de empenho.
          </div>
        )}
        {anuladoDepois && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status" data-testid="retificador-anulado-depois">
            Houve anulação de empenho depois do ofício anterior: o valor dele pode incluir itens que saíram do pedido. Confira a soma com o retificador com mais cuidado.
          </div>
        )}
        {retificador && naoConfere && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status" data-testid="retificador-nao-confere">
            Nada foi gravado. Se o retificador pede outras quantidades ou outros itens, ajuste acima até a soma bater. Se ele usa um preço diferente do preço de hoje da
            ata, o gabinete precisa mandar novo ofício com o preço certo.
          </div>
        )}
        {foraDoPrazo && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--erro" role="status" data-testid="conferencia-fora-do-prazo">
            O ofício chegou em {dataBR(pedido.oficioEm)}, depois do prazo da minuta ({dataBR(pedido.minutaValidaAte)}). Gere uma nova minuta com o preço do dia.
          </div>
        )}
        {mudaram.length > 0 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--erro" role="status" data-testid="conferencia-preco-mudou">
            O preço mudou depois da minuta e o ofício saiu com o preço antigo: gere uma nova minuta.{' '}
            {mudaram
              .map(
                (m) => `${nomeDoItem({ tipo: 'ITEM', itemKey: m.itemKey, kitNome: null })} (ata ${m.numeroAta ?? '?'}): ${formatCurrency(m.naMinuta)} → ${formatCurrency(m.hoje)}`
              )
              .join('; ')}
            .
          </div>
        )}
      </section>

      {!retificador && (
      <section className="conferencia-oficio__parte" aria-labelledby="conferencia-parte-2">
        <div className="conferencia-oficio__parte-cab">
          <span className="conferencia-oficio__num">2</span>
          <h3 id="conferencia-parte-2">A emenda no SIOP bate com o ofício?</h3>
        </div>
        <div className="conferencia-oficio__grade">
          <AppSelect label="Ano da emenda *" value={String(anoEmenda)} disabled={emendaTravada} onChange={(e) => setAnoEmenda(Number(e.target.value))} data-testid="conferencia-emenda-ano">
            {anosDaEmenda.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </AppSelect>
          <AppInput
            label="Nº da emenda *"
            placeholder="Ex.: 4095 0004"
            hint={emendaTravada ? 'Informado na reserva: confira no SIOP.' : '8 dígitos. Pode colar o código do SIOP com o ano.'}
            inputMode="numeric"
            readOnly={emendaTravada}
            value={emenda}
            onChange={(e) => digitarEmenda(e.target.value)}
            data-testid="conferencia-emenda"
          />
          {digitaValorDaEmenda && (
            <AppInput
              label={registrada ? 'Valor novo da emenda no SIOP (R$) *' : 'Valor da emenda no SIOP (R$) *'}
              hint="Só a parte de compra direta pelo MJ."
              inputMode="decimal"
              placeholder="1.200.000,00"
              value={valor}
              onChange={(e) => setValor(mascaraValorBR(e.target.value, valor))}
              data-testid="conferencia-valor-emenda"
            />
          )}
          <AppSelect label="GND" value={gnd} onChange={(e) => setGnd(e.target.value)}>
            <option value="GND-4">GND-4 Investimento</option>
            <option value="GND-3">GND-3 Custeio</option>
          </AppSelect>
          <AppDateInput label="Conferido em" value={data} onValueChange={setData} />
        </div>
        {numeroDaReserva && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--info" data-testid="conferencia-emenda-da-reserva">
            {trocandoEmenda ? 'Trocando a emenda informada na reserva: digite o nº e o ano que o ofício cita.' : 'A emenda foi informada na reserva e saiu na minuta.'}{' '}
            <AppButton
              type="button"
              variant="link"
              size="xs"
              onClick={() => {
                if (trocandoEmenda) {
                  setEmenda(numeroDaEmendaEmTexto(numeroDaReserva));
                  if (anoDaReserva != null) setAnoEmenda(anoDaReserva);
                  setMotivoTroca('');
                }
                setTrocandoEmenda((t) => !t);
              }}
              data-testid="conferencia-trocar-emenda"
            >
              {trocandoEmenda ? 'Manter a emenda da reserva' : 'Trocar a emenda'}
            </AppButton>
          </div>
        )}
        {trocouEmenda && (
          <AppInput
            label="Motivo da troca da emenda *"
            hint="Fica registrado no pedido."
            placeholder="Ex.: o ofício cita outra emenda do parlamentar"
            value={motivoTroca}
            onChange={(e) => setMotivoTroca(e.target.value)}
            error={tentou && !motivoTroca.trim() ? 'Informe o motivo.' : undefined}
            data-testid="conferencia-motivo-troca"
          />
        )}
        {registrada && registrada.valor != null && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--info" data-testid="conferencia-valor-registrado">
            Valor da emenda no SIOP: <b>{formatCurrency(registrada.valor)}</b> · {registrada.gnd} · lido em {registrada.vistaEm.split('-').reverse().join('/')}
            {total > 0 && !corrigindoSiop && (
              <>
                {' '}
                ·{' '}
                {total - registrada.valor > 0.004
                  ? `o ofício pede ${formatCurrency(total - registrada.valor)} a mais que a emenda`
                  : `a indicar depois deste ofício: ${formatCurrency(registrada.valor - total)} (os outros pedidos da emenda também descontam)`}
              </>
            )}{' '}
            <AppButton type="button" variant="link" size="xs" onClick={() => setCorrigindoSiop((c) => !c)} data-testid="conferencia-corrigir-siop">
              {corrigindoSiop ? 'Manter o valor lido' : 'O SIOP mudou? Corrigir'}
            </AppButton>
          </div>
        )}
        {!registrada && valorDaEmenda != null && total - valorDaEmenda > 0.004 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status">
            O ofício pede {formatCurrency(total - valorDaEmenda)} a mais que o valor da emenda no SIOP.
          </div>
        )}
        {conferenciaDaEmenda && conferenciaDaEmenda.outroAutor.length > 0 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status" data-testid="conferencia-emenda-outro-autor">
            Os 4 primeiros dígitos ({emendaLida!.numero.slice(0, 4)}) são o código do autor, e nos pedidos{' '}
            {conferenciaDaEmenda.outroAutor.map((x) => `${nomeDe(x.autorId)} (emenda ${numeroDaEmendaEmTexto(x.siopEmenda!)})`).join(', ')} eles são de outro parlamentar. Confira
            se o número não está trocado.
          </div>
        )}
        {conferenciaDaEmenda && conferenciaDaEmenda.mesmaEmenda.length > 0 && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--info" data-testid="conferencia-emenda-outro-pedido">
            Esta emenda também está em {conferenciaDaEmenda.mesmaEmenda.length === 1 ? 'outro pedido' : `${conferenciaDaEmenda.mesmaEmenda.length} outros pedidos`} de {nomeDoAutor}{' '}
            ({identificacoesDosOutros}): o valor do SIOP é da emenda inteira; cada pedido tem o valor do seu ofício.
          </div>
        )}
        {conta && (
          <div className="conferencia-oficio__soma" data-testid="conferencia-cabe-na-emenda">
            <div className="conferencia-oficio__kpi">
              <span>Valor da emenda no SIOP</span>
              <b>{formatCurrency(valorDaEmenda!)}</b>
              <small>{conta.outros > 0 ? `menos ${formatCurrency(conta.outros)} dos outros pedidos da emenda` : 'nenhum outro pedido da emenda'}</small>
            </div>
            <div className="conferencia-oficio__kpi">
              <span>A indicar para este pedido</span>
              <b>{formatCurrency(conta.sobra)}</b>
              <small>este pedido: {formatCurrency(total)}</small>
            </div>
            <div className="conferencia-oficio__kpi">
              <span>Cabe na emenda?</span>
              <b className={cabe ? 'conferencia-oficio__bate' : 'conferencia-oficio__nao-bate'} data-testid="conferencia-cabe">
                {cabe ? 'Cabe' : 'Não cabe'}
              </b>
              <small>
                {cabe ? (comOutraEmenda ? 'confira também a outra emenda' : `sobram ${formatCurrency(conta.sobra - total)}`) : `faltam ${formatCurrency(total - conta.sobra)}`}
              </small>
            </div>
          </div>
        )}
        {conta && !cabe && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--erro" role="status" data-testid="conferencia-nao-cabe">
            O valor dos itens passa do que sobra da emenda{mudaram.length ? ', porque o preço mudou depois da minuta' : ''}. Se o parlamentar tirou ou diminuiu algum item,
            ajuste o pedido acima; senão, gere nova minuta.
          </div>
        )}
        {comOutraEmenda && (
          <div className="conferencia-oficio__aviso conferencia-oficio__aviso--atencao" role="status">
            Este pedido também usa {pedido.outrasEmendas.map((o) => `a emenda ${o.ano} · ${numeroDaEmendaEmTexto(o.numero)}`).join(', ')}: o sistema não tem o valor dela, então a
            conta não trava. Confira o saldo das emendas no SIOP.
          </div>
        )}
        <div className="conferencia-oficio__pontos">
          {PONTOS_SIOP.map((x) => (
            <label key={x.chave} className={pontos[x.chave] ? 'conferencia-oficio__ponto conferencia-oficio__ponto--ok' : 'conferencia-oficio__ponto'}>
              <input
                type="checkbox"
                className="conferencia-oficio__chk"
                checked={Boolean(pontos[x.chave])}
                onChange={(e) => setPontos((p) => ({ ...p, [x.chave]: e.target.checked }))}
                data-testid={`conferencia-ponto-${x.chave}`}
              />
              <span>
                {x.rotulo}
                {x.dica && <small>{x.dica}</small>}
              </span>
            </label>
          ))}
        </div>
      </section>
      )}

      <div className="conferencia-oficio__rodape" data-testid="conferencia-rodape">
        {retificador ? (
          <>
            <div className="conferencia-oficio__estado">
              <b>
                {ajustes.length ? (ajustes.length === 1 ? '1 ajuste nos itens' : `${ajustes.length} ajustes nos itens`) : aReempenhar.length ? '' : 'Nenhum item mudou'}
                {aReempenhar.length ? `${ajustes.length ? ' · ' : ''}${aReempenhar.length === 1 ? '1 item a empenhar de novo' : `${aReempenhar.length} itens a empenhar de novo`}` : ''} · soma {formatCurrency(total)}
              </b>
              <span className="conferencia-oficio__sub">Nada é gravado até clicar em "Confere".</span>
              {tentou && pendenciasDoRetificador.length > 0 && (
                <span className="conferencia-oficio__falta" role="alert" data-testid="retificador-pendencias">
                  Falta: {pendenciasDoRetificador.join('; ')}.
                </span>
              )}
            </div>
            <AppButton variant="outline" onClick={() => setNaoConfere(true)} disabled={ocupado} data-testid="retificador-nao-confere-botao">
              Não confere
            </AppButton>
            <AppButton onClick={confereRetificador} isLoading={ocupado} disabled={ocupado} data-testid="retificador-confere">
              {`Confere com o ofício${seiDoRetificador ? ` SEI ${seiDoRetificador}` : ''} (${formatCurrency(total)})`}
            </AppButton>
          </>
        ) : devolvendo ? (
          <>
            <div className="conferencia-oficio__devolver">
              <AppTextarea
                label="O que não bate *"
                rows={2}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: o ofício pede rádio da ata 00031/2023, que venceu"
                error={tentou && !motivo.trim() ? 'Descreva o que não bate.' : undefined}
                data-testid="conferencia-motivo"
              />
              <span className="conferencia-oficio__sub">
                {ajustes.length
                  ? `${ajustes.length === 1 ? 'O ajuste feito aqui fica' : `Os ${ajustes.length} ajustes feitos aqui ficam`} no pedido e entram na nova minuta. `
                  : ''}
                O pedido volta para a reserva ({rodada + 1}ª minuta) e o quadro do ofício sai com o preço de hoje.
              </span>
            </div>
            <AppButton onClick={gerarNovaMinuta} isLoading={ocupado} disabled={ocupado} data-testid="conferencia-confirmar-nova-minuta">
              Gerar nova minuta
            </AppButton>
            <ActionButton action="voltar" onClick={() => setDevolvendo(false)} disabled={ocupado} />
          </>
        ) : (
          <>
            <div className="conferencia-oficio__estado">
              <b>
                Itens {conferidas} de {linhas.length} · SIOP {pontosMarcados} de {PONTOS_SIOP.length}
              </b>
              {ajustes.length > 0 && (
                <span className="conferencia-oficio__etiqueta conferencia-oficio__etiqueta--ajuste">
                  {ajustes.length === 1 ? '1 ajuste' : `${ajustes.length} ajustes`} no pedido
                </span>
              )}
              <span className="conferencia-oficio__sub">{ajustes.length ? 'Os ajustes só valem ao concluir.' : 'Nenhum ajuste no pedido.'}</span>
              {tentou && pendencias.length > 0 && (
                <span className="conferencia-oficio__falta" role="alert" data-testid="conferencia-pendencias">
                  Falta: {pendencias.join('; ')}.
                </span>
              )}
            </div>
            <AppButton variant="ghostDanger" onClick={abrirDevolucao} disabled={ocupado} data-testid="conferencia-nova-minuta">
              Não bate: gerar nova minuta
            </AppButton>
            <AppButton onClick={tudoConfere} isLoading={ocupado} disabled={ocupado} data-testid="conferencia-tudo-confere">
              {`Tudo confere com o ofício${seiOficio.replace(/\D/g, '') ? ` SEI ${seiOficio.replace(/\D/g, '')}` : ''} (${formatCurrency(total)})`}
            </AppButton>
          </>
        )}
      </div>
    </div>
  );
};

const NOTA_DA_FONTE: Record<string, (d: string | null) => string> = {
  NOTA: (d) => `pela nota ${d ?? ''}`.trim(),
  MINUTA: () => 'pela minuta',
  INFORMADO: (d) => `informado · SEI ${d ?? ''}`.trim()
};

/** O preço da linha: o do empenho para o que já foi empenhado (migration 336), o de hoje para o resto. */
const PrecoDaLinha: React.FC<{
  linha: LinhaConferida;
  hojeUn: number;
  emp: PrecoEmpenhado | null;
  informado: { valor: string; sei: string } | undefined;
  onInformar: (v: { valor: string; sei: string }) => void;
  mostrarErro: boolean;
  peloPrecoDeHoje: boolean;
  onEscolher: (hoje: boolean) => void;
}> = ({ linha, hojeUn, emp, informado, onInformar, mostrarErro, peloPrecoDeHoje, onEscolher }) => {
  if (!emp) return <>{formatCurrency(hojeUn)}</>;
  const extra = linha.retirada ? 0 : linha.quantidade - linha.original;
  if (emp.unitario == null || emp.fonte === 'INFORMADO') {
    const v = informado ?? { valor: '', sei: '' };
    return (
      <span className="conferencia-oficio__informar" data-testid={`retificador-informar-${linha.chave}`}>
        <AppInput
          label="Preço na nota"
          inputMode="decimal"
          value={v.valor}
          onChange={(e) => onInformar({ ...v, valor: mascaraValorBR(e.target.value) })}
          error={mostrarErro && !(lerValorBR(v.valor) ?? 0) ? 'Informe' : undefined}
        />
        <AppInput
          label="SEI da nota"
          inputMode="numeric"
          value={v.sei}
          onChange={(e) => onInformar({ ...v, sei: e.target.value })}
          error={mostrarErro && !documentoSeiDaEtapaValido(v.sei.replace(/\D/g, '')) ? 'Informe' : undefined}
        />
        <span className="conferencia-oficio__nota">nota ainda não lida · hoje {formatCurrency(hojeUn)}</span>
      </span>
    );
  }
  const diferente = Math.abs(emp.unitario - hojeUn) > 0.004;
  const origem = NOTA_DA_FONTE[emp.fonte]?.(emp.detalhe) ?? '';
  if (diferente && peloPrecoDeHoje) {
    return (
      <span className="conferencia-oficio__preco" data-testid={`retificador-preco-${linha.chave}`}>
        <span>{formatCurrency(hojeUn)}</span>
        <span className="conferencia-oficio__nota conferencia-oficio__nota--hoje">preço de hoje · anular e empenhar de novo</span>
        <span className="conferencia-oficio__nota">
          {origem}: {formatCurrency(emp.unitario)}
        </span>
        <AppButton size="xs" variant="link" onClick={() => onEscolher(false)}>
          Manter o valor do empenho
        </AppButton>
      </span>
    );
  }
  return (
    <span className="conferencia-oficio__preco" data-testid={`retificador-preco-${linha.chave}`}>
      <span>{formatCurrency(emp.unitario)}</span>
      <span className="conferencia-oficio__nota">{origem}</span>
      {diferente && <span className="conferencia-oficio__nota conferencia-oficio__nota--hoje">hoje {formatCurrency(hojeUn)}</span>}
      {extra > 0 && <span className="conferencia-oficio__nota conferencia-oficio__nota--nova">+{formatNumber(extra)} a {formatCurrency(hojeUn)} (hoje)</span>}
      {diferente && linha.tipo === 'ITEM' && (
        <AppButton size="xs" variant="link" onClick={() => onEscolher(true)} data-testid={`retificador-usar-hoje-${linha.chave}`}>
          Usar o preço de hoje
        </AppButton>
      )}
    </span>
  );
};

/**
 * Beneficiário no retificador (migration 358): o item "a informar" pede o órgão; o que já tem pode ser trocado,
 * empenhado ou não (a nota é do MJ com o fornecedor e não cita o órgão). Depois de entregue, não troca. A entrega na
 * Fiscalização acompanha a troca; com a Ordem de Fornecimento já enviada, avisa para falar com o fornecedor.
 */
const BeneficiarioDoRetificador: React.FC<{
  linha: LinhaConferida;
  beneficiarios: Map<string, BeneficiarioEmenda>;
  opcoes: BeneficiarioEmenda[];
  trava: TravaDoBeneficiario;
  siglaDe: (id: string | null) => string;
  ufDoAutor: string | null;
  todasUfs: boolean;
  onTodasUfs: () => void;
  onEscolher: (id: string | null) => void;
}> = ({ linha, beneficiarios, opcoes, trava, siglaDe, ufDoAutor, todasUfs, onTodasUfs, onEscolher }) => {
  const [escolhendo, setEscolhendo] = useState(false);
  const antes = linha.beneficiarioOriginal ?? null;
  const trocou = trocouBeneficiario(linha);
  if ((!linha.beneficiarioId || escolhendo) && !trava.trava) {
    return (
      <span className="conferencia-oficio__informar" data-testid={`retificador-beneficiario-${linha.chave}`}>
        <AppSelect
          label={antes ? 'Trocar para' : 'Órgão que recebe *'}
          value={escolhendo ? '' : (linha.beneficiarioId ?? '')}
          onChange={(e) => {
            if (e.target.value === '__todas') return onTodasUfs();
            if (!e.target.value) return;
            onEscolher(e.target.value);
            setEscolhendo(false);
          }}
        >
          <option value="">Escolha…</option>
          {opcoes
            .filter((b) => b.id !== antes)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {rotuloBeneficiario(b)}
              </option>
            ))}
          {!todasUfs && <option value="__todas">— mostrar órgãos de todas as UFs (hoje só {ufDoAutor}) —</option>}
        </AppSelect>
        {escolhendo && (
          <ActionButton action="cancelar" size="xs" onClick={() => setEscolhendo(false)} />
        )}
      </span>
    );
  }
  return (
    <span data-testid={`retificador-beneficiario-${linha.chave}`}>
      <BeneficiarioDaLinha linha={linha} beneficiarios={beneficiarios} />
      {trocou && (
        <span className="conferencia-oficio__nota conferencia-oficio__nota--nova">
          {antes ? `antes: ${siglaDe(antes)}` : 'informado pelo retificador'}
        </span>
      )}
      {trocou && trava.temEntrega && <span className="conferencia-oficio__nota">a entrega na Fiscalização passa para {siglaDe(linha.beneficiarioId)}</span>}
      {trocou && trava.ordemEnviada && (
        <span className="conferencia-oficio__nota conferencia-oficio__nota--erro">a Ordem de Fornecimento já saiu com {antes ? siglaDe(antes) : 'o órgão em branco'}: avise o fornecedor do novo endereço</span>
      )}
      {trava.trava ? (
        <span className="conferencia-oficio__nota">{trava.trava}</span>
      ) : trocou ? (
        <ActionButton action="desfazer" size="xs" onClick={() => onEscolher(antes)} />
      ) : (
        <AppButton size="xs" variant="link" onClick={() => setEscolhendo(true)} data-testid={`retificador-trocar-beneficiario-${linha.chave}`}>
          Trocar
        </AppButton>
      )}
    </span>
  );
};
