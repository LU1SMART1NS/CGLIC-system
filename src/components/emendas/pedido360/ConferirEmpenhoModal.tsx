import React, { useMemo, useState } from 'react';
import { Modal } from '../../../design-system/components/Modal';
import { AppButton } from '../../../design-system/components/AppButton';
import { ActionButton } from '../../../design-system/components/ActionButton';
import { StatusBadge } from '../../../design-system/components/StatusBadge';
import { ProgressBar } from '../../../design-system/components/ProgressBar';
import { NoticeBar } from '../../../design-system/components/NoticeBar';
import { AppDateInput, AppInput } from '../../../design-system/components/FormFields';
import { useToast } from '../../../design-system/components/Toast';
import { COR_DA_SITUACAO } from '../../../design-system/coresDaSituacao';
import { formatCurrency, formatNumber } from '../../../utils/format';
import { dataBR } from '../../../utils/emendasKits';
import { hojeEmBrasilia, useDesfazerEmpenhoDaAta, usePrecosDaNota, useQuantidadesDaNota, useRegistrarEmpenhoDasAtas } from '../../../hooks/useEmendas';
import type { ItemCaep, NotaDaLinha, PedidoEmenda } from '../../../services/emendasService';
import {
  autorizacaoDaAta,
  conferirPorAta,
  linhasParaConferirEmpenho,
  registrosDasAtas,
  seiDasNotas,
  ROTULO_DA_ATA,
  ROTULO_DA_SITUACAO,
  type AtaDoEmpenho,
  type RegistroDaAta,
  type SituacaoDaAta,
  type SituacaoDoEmpenho
} from '../../../utils/emendasConferenciaEmpenho';

type Cor = (typeof COR_DA_SITUACAO)[keyof typeof COR_DA_SITUACAO];
const COR_DO_ITEM: Record<SituacaoDoEmpenho, Cor> = {
  CONFERE: COR_DA_SITUACAO.CONCLUIDO,
  QUANTIDADE: COR_DA_SITUACAO.ATENCAO,
  PRECO: COR_DA_SITUACAO.ATENCAO,
  QUANTIDADE_E_PRECO: COR_DA_SITUACAO.ATENCAO,
  SEM_NOTA: COR_DA_SITUACAO.CONFERENCIA
};
const COR_DA_ATA: Record<SituacaoDaAta, Cor> = {
  CONFERE: COR_DA_SITUACAO.ANDAMENTO,
  DIFERENCA: COR_DA_SITUACAO.ATENCAO,
  PARCIAL: COR_DA_SITUACAO.CONFERENCIA,
  SEM_ITENS: COR_DA_SITUACAO.CONFERENCIA,
  SEM_NOTA: COR_DA_SITUACAO.NEUTRO
};

/** A solicitação de autorização de empenho da ata (migration 178), da rodada que cobre os itens ainda sem registro. */
interface AutorizacaoDaAta {
  sei: string;
  assinadaEm: string | null;
}

/** O que a CAEP informa ao registrar uma ata. */
interface NovoRegistro {
  data: string;
  sei: string;
  justificativa: string | null;
  semNotaLida: boolean;
}

type Filtro = 'PRONTAS' | 'DIFERENCA' | 'AGUARDANDO' | 'SEM_AUTORIZACAO' | 'REGISTRADAS' | 'TODAS';

const seiValido = (s: string) => /^\d{7,10}$/.test(s.replace(/\D/g, ''));
const SEM_QUANTIDADES = new Map<string, { nota: string | null; quantidade: number }>();
const SEM_PRECOS = new Map<string, { nota: string | null; unitario: number }>();

/**
 * Registrar o empenho por ata (protótipo aprovado em 14/12/2026, migration 345). Cada ata é de um fornecedor e tem a
 * sua nota; o sistema acha a nota pelo Portal e confere cada item (quantidade e preço) com o pedido. A CAEP registra a
 * ata quando a nota dela chega, com o SEI da nota (uma nota, um documento); o pedido passa a "Empenhado" na primeira
 * (D4) e mostra "empenho parcial: X de Y atas" até a última.
 */
export const ConferirEmpenhoModal: React.FC<{
  pedido: PedidoEmenda;
  itens: Map<string, ItemCaep>;
  notas: Map<string, NotaDaLinha>;
  nomeDoBeneficiario: (id: string | null) => string;
  onClose: () => void;
}> = ({ pedido, itens, notas, nomeDoBeneficiario, onClose }) => {
  const toast = useToast();
  const hoje = hojeEmBrasilia();
  const { data: quantidades = SEM_QUANTIDADES } = useQuantidadesDaNota(pedido.id);
  const { data: precos = SEM_PRECOS } = usePrecosDaNota(pedido.id);
  const registrarMut = useRegistrarEmpenhoDasAtas();
  const desfazerMut = useDesfazerEmpenhoDaAta();
  const ocupado = registrarMut.isPending || desfazerMut.isPending;
  const linhas = useMemo(
    () => linhasParaConferirEmpenho(pedido, itens, notas, quantidades, precos, nomeDoBeneficiario),
    [pedido, itens, notas, quantidades, precos, nomeDoBeneficiario]
  );
  const registradas = useMemo(() => registrosDasAtas(pedido), [pedido]);
  const autorizacoes = useMemo(() => {
    const m = new Map<string, AutorizacaoDaAta>();
    for (const ata of new Set(linhas.map((l) => l.ata))) {
      const d = autorizacaoDaAta(pedido, ata);
      if (d) m.set(ata, { sei: d.numero, assinadaEm: d.assinadaEm });
    }
    return m;
  }, [pedido, linhas]);
  const seiDaNota = useMemo(() => seiDasNotas(pedido), [pedido]);
  const oficioValor = pedido.oficioValor;
  const onRegistrar = async (registros: Array<[AtaDoEmpenho, NovoRegistro]>) => {
    const antes = registradas.size;
    try {
      await registrarMut.mutateAsync({
        pedidoId: pedido.id,
        versao: pedido.versao,
        atas: registros.map(([a, r]) => ({ ataKey: a.ata, documentoSei: r.sei, data: r.data, nota: a.notas[0] ?? null, justificativa: r.justificativa, semNotaLida: r.semNotaLida }))
      });
      const total = new Set(linhas.map((l) => l.ata)).size;
      const depois = antes + registros.length;
      const qual = registros.length === 1 ? `Ata ${registros[0][0].numeroAta} registrada` : `${registros.length} atas registradas`;
      toast.success(
        depois >= total
          ? `${qual}: empenho completo.`
          : pedido.etapa === 'CGOFI'
            ? `${qual}: o pedido passou a "Empenhado" (parcial: ${depois} de ${total} atas).`
            : `${qual}: empenho parcial ${depois} de ${total} atas.`
      );
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  const onDesfazer = async (a: AtaDoEmpenho) => {
    try {
      const r = await desfazerMut.mutateAsync({ pedidoId: pedido.id, versao: pedido.versao, ataKey: a.ata });
      toast.success(r.voltouParaCgofi ? `Registro da ata ${a.numeroAta} desfeito: o pedido voltou a "Enviado à CGOFI".` : `Registro da ata ${a.numeroAta} desfeito.`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  const atas = useMemo(() => conferirPorAta(linhas), [linhas]);
  const registrada = (a: AtaDoEmpenho) => registradas.has(a.ata);
  const prontas = atas.filter((a) => !registrada(a) && (a.situacao === 'CONFERE' || a.situacao === 'PARCIAL'));
  const comDiferenca = atas.filter((a) => !registrada(a) && a.situacao === 'DIFERENCA');
  const autorizada = (a: AtaDoEmpenho) => Boolean(autorizacoes.get(a.ata)?.assinadaEm);
  // Sem nota: só é pendência de empenho a ata já autorizada; a outra espera a assinatura da Diretora do FNSP.
  const semNotaLida = (a: AtaDoEmpenho) => a.situacao === 'SEM_NOTA' || a.situacao === 'SEM_ITENS';
  const aguardando = atas.filter((a) => !registrada(a) && semNotaLida(a) && (autorizada(a) || a.situacao === 'SEM_ITENS'));
  const semAutorizacao = atas.filter((a) => !registrada(a) && a.situacao === 'SEM_NOTA' && !autorizada(a));
  const seiLido = (a: AtaDoEmpenho) => a.notas.map((n) => seiDaNota.get(n)).find(Boolean) ?? '';
  const jaRegistradas = atas.filter(registrada);
  const [filtro, setFiltro] = useState<Filtro>(comDiferenca.length ? 'DIFERENCA' : prontas.length ? 'PRONTAS' : 'TODAS');
  const lista =
    filtro === 'PRONTAS' ? prontas : filtro === 'DIFERENCA' ? comDiferenca : filtro === 'AGUARDANDO' ? aguardando : filtro === 'SEM_AUTORIZACAO' ? semAutorizacao : filtro === 'REGISTRADAS' ? jaRegistradas : atas;
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(() => new Set(comDiferenca.map((a) => a.ata)));
  const abrir = (ata: string) => setAbertas((s) => (s.has(ata) ? new Set([...s].filter((x) => x !== ata)) : new Set([...s, ata])));

  // Lote: uma data para todas as que conferem, mas um SEI por ata (cada nota é um documento no SEI).
  const [seiDoLote, setSeiDoLote] = useState<Record<string, string>>({});
  const [foraDoLote, setForaDoLote] = useState<ReadonlySet<string>>(new Set());
  const [dataLote, setDataLote] = useState(hoje);
  const [tentouLote, setTentouLote] = useState(false);
  const noLote = prontas.filter((a) => !foraDoLote.has(a.ata));
  const registrarLote = () => {
    setTentouLote(true);
    if (!dataLote || !noLote.length || noLote.some((a) => !seiValido(seiDoLote[a.ata] ?? seiLido(a)))) return;
    void onRegistrar(
      noLote.map((a) => [a, { data: dataLote, sei: (seiDoLote[a.ata] ?? seiLido(a)).replace(/\D/g, ''), justificativa: null, semNotaLida: false }])
    ).then(() => setTentouLote(false));
  };

  const somaNotas = Math.round(atas.reduce((s, a) => s + a.valorNotas, 0) * 100) / 100;
  const todasLidas = aguardando.length === 0 && semAutorizacao.length === 0 && atas.every((a) => a.semNota === 0);
  const diferencaOficio = oficioValor != null && todasLidas ? Math.round((somaNotas - oficioValor) * 100) / 100 : null;

  const chip = (f: Filtro, rotulo: string, n: number) => (
    <AppButton size="xs" variant={filtro === f ? 'primary' : 'outline'} onClick={() => setFiltro(f)} disabled={!n && f !== 'TODAS'} data-testid={`empenho-filtro-${f}`}>
      {rotulo} ({n})
    </AppButton>
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="xxl"
      title="Registrar empenho por ata"
      subtitle={`${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'} em ${atas.length} ${atas.length === 1 ? 'ata' : 'atas'}`}
      footer={
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
          <span style={{ flex: 1, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {jaRegistradas.length === 0
              ? 'O pedido passa a "Empenhado" na primeira ata registrada.'
              : jaRegistradas.length < atas.length
                ? `Empenho parcial: ${jaRegistradas.length} de ${atas.length} atas. As que faltam ficam no Início como "Registrar empenho da ata".`
                : 'Todas as atas registradas: empenho completo.'}
          </span>
          <ActionButton action="fechar" type="button" onClick={onClose} />
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <ProgressBar
          value={jaRegistradas.length}
          max={atas.length}
          showPercent={false}
          colorScheme={jaRegistradas.length === atas.length ? 'success' : 'primary'}
          label={`${jaRegistradas.length} de ${atas.length} atas registradas`}
          testId="empenho-progresso"
        />
        <div className="conferencia-oficio__soma" style={{ marginTop: 0 }}>
          <div className="conferencia-oficio__kpi conferencia-oficio__kpi--destaque">
            <span>Prontas para registrar</span>
            <b>{prontas.length}</b>
            <small>nota lida e tudo confere</small>
          </div>
          <div className="conferencia-oficio__kpi">
            <span>Com diferença</span>
            <b>{comDiferenca.length}</b>
            <small>registram com justificativa</small>
          </div>
          <div className="conferencia-oficio__kpi">
            <span>Aguardando nota</span>
            <b>{aguardando.length}</b>
            <small>
              autorizadas, o Portal ainda não trouxe{semAutorizacao.length ? ` · ${semAutorizacao.length} sem autorização assinada` : ''}
            </small>
          </div>
          <div className="conferencia-oficio__kpi">
            <span>Notas lidas somam</span>
            <b>{formatCurrency(somaNotas)}</b>
            <small>
              {diferencaOficio == null
                ? `ofício ${oficioValor != null ? formatCurrency(oficioValor) : '—'}; compara com todas as notas`
                : Math.abs(diferencaOficio) < 0.005
                  ? 'bate com o ofício'
                  : `${diferencaOficio < 0 ? 'abaixo' : 'acima'} do ofício em ${formatCurrency(Math.abs(diferencaOficio))}`}
            </small>
          </div>
        </div>

        {prontas.length > 0 && (
          <div className="emendas-bloco-ata" style={{ padding: '0.6rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }} data-testid="empenho-lote">
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 16rem', fontSize: '0.85rem' }}>
                <b>Registrar {prontas.length === 1 ? 'a ata que confere' : `as ${prontas.length} atas que conferem`}</b>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                  Uma data para todas; o SEI é o da nota de cada ata (já preenchido quando o sistema leu a nota no processo). Desmarque a ata que for registrar depois.
                </div>
              </div>
              <div style={{ width: '10rem' }}>
                <AppDateInput label="Empenhado em *" value={dataLote} onValueChange={setDataLote} />
              </div>
            </div>
            <div className="conferencia-oficio__tabela">
            <table style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th style={{ width: '2rem' }} />
                  <th style={{ textAlign: 'left' }}>Ata</th>
                  <th style={{ textAlign: 'left' }}>Fornecedor</th>
                  <th style={{ textAlign: 'left' }}>Nota</th>
                  <th style={{ textAlign: 'right' }}>Valor da nota</th>
                  <th style={{ textAlign: 'left', width: '11rem' }}>SEI da nota *</th>
                </tr>
              </thead>
              <tbody>
                {prontas.map((a) => {
                  const marcada = !foraDoLote.has(a.ata);
                  const sei = seiDoLote[a.ata] ?? seiLido(a);
                  const lido = seiLido(a) !== '' && sei === seiLido(a);
                  return (
                    <tr key={a.ata} style={marcada ? undefined : { opacity: 0.55 }}>
                      <td>
                        <input
                          type="checkbox"
                          checked={marcada}
                          aria-label={`Incluir a ata ${a.numeroAta} no lote`}
                          onChange={() => setForaDoLote((s) => (s.has(a.ata) ? new Set([...s].filter((x) => x !== a.ata)) : new Set([...s, a.ata])))}
                        />
                      </td>
                      <td>{a.numeroAta}</td>
                      <td>{a.fornecedor}</td>
                      <td>{a.notas.join(', ')}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(a.valorNotas)}</td>
                      <td>
                        <AppInput
                          aria-label={`SEI da nota da ata ${a.numeroAta}`}
                          inputMode="numeric"
                          value={sei}
                          disabled={!marcada}
                          onChange={(e) => setSeiDoLote((m) => ({ ...m, [a.ata]: e.target.value }))}
                          error={tentouLote && marcada && !seiValido(sei) ? '7 a 10 dígitos.' : undefined}
                          hint={lido ? 'lido do processo SEI' : undefined}
                          data-testid={`empenho-lote-sei-${a.ata}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            <div>
              <AppButton onClick={registrarLote} disabled={!noLote.length || ocupado} data-testid="empenho-lote-registrar">
                {noLote.length === 0 ? 'Marque ao menos uma ata' : `Registrar ${noLote.length === 1 ? 'a ata' : `${noLote.length} atas`}`}
              </AppButton>
            </div>
          </div>
        )}

        {diferencaOficio != null && Math.abs(diferencaOficio) > 0.004 && (
          <NoticeBar tone="warning" testId="empenho-oficio-x-notas">
            Com todas as notas lidas, elas somam {formatCurrency(somaNotas)} e o ofício diz {formatCurrency(oficioValor as number)}. O valor do pedido na sobra da emenda passa a ser o das notas
            {diferencaOficio < 0 ? `, e ${formatCurrency(-diferencaOficio)} voltam para a emenda` : ''}.
          </NoticeBar>
        )}

        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {chip('PRONTAS', 'Prontas', prontas.length)}
          {chip('DIFERENCA', 'Com diferença', comDiferenca.length)}
          {chip('AGUARDANDO', 'Aguardando nota', aguardando.length)}
          {chip('SEM_AUTORIZACAO', 'Aguardando autorização', semAutorizacao.length)}
          {chip('REGISTRADAS', 'Registradas', jaRegistradas.length)}
          {chip('TODAS', 'Todas', atas.length)}
        </div>

        {lista.map((a) => (
          <BlocoDaAta
            key={a.ata}
            ata={a}
            aberta={abertas.has(a.ata)}
            onAbrir={() => abrir(a.ata)}
            registro={registradas.get(a.ata)}
            autorizacao={autorizacoes.get(a.ata)}
            seiLido={seiLido(a)}
            hoje={hoje}
            ocupado={ocupado}
            onRegistrar={(r) => onRegistrar([[a, r]])}
            onDesfazer={() => onDesfazer(a)}
          />
        ))}
      </div>
    </Modal>
  );
};

const BlocoDaAta: React.FC<{
  ata: AtaDoEmpenho;
  aberta: boolean;
  onAbrir: () => void;
  registro: RegistroDaAta | undefined;
  hoje: string;
  ocupado: boolean;
  onRegistrar: (r: NovoRegistro) => void;
  onDesfazer: () => void;
  autorizacao: AutorizacaoDaAta | undefined;
  seiLido: string;
}> = ({ ata: a, aberta, onAbrir, registro, hoje, ocupado, onRegistrar, onDesfazer, autorizacao, seiLido }) => {
  const [sei, setSei] = useState(seiLido);
  const autorizada = Boolean(autorizacao?.assinadaEm);
  const [data, setData] = useState(a.emitidaEm ?? hoje);
  const [justificativa, setJustificativa] = useState('');
  const [semNota, setSemNota] = useState(false);
  const [tentou, setTentou] = useState(false);
  const pedeJustificativa = a.situacao === 'DIFERENCA';
  const registrar = () => {
    setTentou(true);
    if (!seiValido(sei) || !data || (pedeJustificativa && justificativa.trim().length < 10)) return;
    onRegistrar({ data, sei: sei.replace(/\D/g, ''), justificativa: pedeJustificativa ? justificativa.trim() : null, semNotaLida: a.situacao === 'SEM_NOTA' || a.situacao === 'SEM_ITENS' });
  };
  const formulario = (
    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-end', flexWrap: 'wrap', width: '100%' }}>
      <div style={{ width: '10rem' }}>
        <AppDateInput label="Empenhado em *" value={data} onValueChange={setData} />
      </div>
      <div style={{ width: '11rem' }}>
        <AppInput
          label="SEI da nota *"
          inputMode="numeric"
          value={sei}
          onChange={(e) => setSei(e.target.value)}
          error={tentou && !seiValido(sei) ? '7 a 10 dígitos.' : undefined}
          hint={seiLido && sei === seiLido ? 'lido do processo SEI' : undefined}
          data-testid={`empenho-sei-${a.ata}`}
        />
      </div>
      {pedeJustificativa && (
        <div style={{ flex: '1 1 18rem' }}>
          <AppInput
            label="Justificativa da diferença *"
            placeholder="Ex.: nota pelo preço reajustado; quantidade inclui outro pedido"
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
            error={tentou && justificativa.trim().length < 10 ? 'Explique a diferença.' : undefined}
            data-testid={`empenho-justificativa-${a.ata}`}
          />
        </div>
      )}
      <AppButton size="sm" onClick={registrar} disabled={ocupado} data-testid={`empenho-registrar-${a.ata}`}>
        {a.situacao === 'SEM_NOTA' || a.situacao === 'SEM_ITENS' ? 'Registrar sem a nota lida' : pedeJustificativa ? 'Registrar com a diferença' : 'Registrar ata'}
      </AppButton>
    </div>
  );

  return (
    <div className={`emendas-bloco-ata${!registro && a.situacao === 'DIFERENCA' ? ' emendas-bloco-ata--pend' : ''}`} data-testid={`empenho-ata-${a.ata}`}>
      <button type="button" className="emendas-bloco-ata__cab" onClick={onAbrir} aria-expanded={aberta}>
        <span className="emendas-bloco-ata__nome">
          <span className="emendas-bloco-ata__ata">Ata {a.numeroAta}</span> <span className="emendas-bloco-ata__forn">{a.fornecedor}</span>
        </span>
        <span className="emendas-bloco-ata__num" data-testid={`empenho-cadeia-${a.ata}`}>
          {autorizacao
            ? `Autorização SEI ${autorizacao.sei}${autorizacao.assinadaEm ? ` (${dataBR(autorizacao.assinadaEm)})` : ' (a assinar)'}`
            : 'sem autorização registrada'}
          {' → '}
          {a.notas.length ? `${a.notas.join(', ')} (${a.emitidaEm ? dataBR(a.emitidaEm) : ''})` : 'nota a emitir'}
        </span>
        <span className="emendas-bloco-ata__num">
          pedido {formatCurrency(a.valorPedido)}
          {a.notas.length ? ` · nota ${formatCurrency(a.valorNotas)}` : ''}
        </span>
        <span className="emendas-bloco-ata__sit">
          {registro ? (
            <StatusBadge label={registro.semNotaLida ? 'Registrada · conferir nota' : 'Registrada'} variant={registro.semNotaLida ? COR_DA_SITUACAO.CONFERENCIA : COR_DA_SITUACAO.CONCLUIDO} size="sm" />
          ) : (
            !autorizada && a.situacao === 'SEM_NOTA' ? (
              <StatusBadge label={autorizacao ? 'Aguardando autorização' : 'Sem autorização'} variant={autorizacao ? COR_DA_SITUACAO.NEUTRO : COR_DA_SITUACAO.ATENCAO} size="sm" />
            ) : (
            <StatusBadge
              label={a.situacao === 'DIFERENCA' ? `${a.diferencas} ${a.diferencas === 1 ? 'diferença' : 'diferenças'}` : ROTULO_DA_ATA[a.situacao]}
              variant={COR_DA_ATA[a.situacao]}
              size="sm"
            />
            )
          )}
        </span>
        <span aria-hidden>{aberta ? '▾' : '▸'}</span>
      </button>

      {aberta && (
        <div className="emendas-bloco-ata__corpo">
          <div className="conferencia-oficio__tabela">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Beneficiário</th>
                  <th className="conferencia-oficio__n">Qtd. no pedido</th>
                  <th className="conferencia-oficio__n">Qtd. na nota</th>
                  <th className="conferencia-oficio__n">Preço do ofício</th>
                  <th className="conferencia-oficio__n">Preço na nota</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {a.itens.map((n) => (
                  <tr key={n.chave} className={n.situacao === 'CONFERE' ? 'conferencia-oficio__linha--ok' : undefined}>
                    <td className="conferencia-oficio__item">
                      <strong>{n.nome}</strong>
                    </td>
                    <td>{n.beneficiarios.join(', ')}</td>
                    <td className="conferencia-oficio__n">{formatNumber(n.qtdPedido)}</td>
                    <td className="conferencia-oficio__n" style={n.qtdNota != null && n.qtdNota !== n.qtdPedido ? { color: 'var(--color-warning-text)', fontWeight: 700 } : undefined}>
                      {n.qtdNota == null ? '—' : formatNumber(n.qtdNota)}
                    </td>
                    <td className="conferencia-oficio__n">{formatCurrency(n.precoDoOficio)}</td>
                    <td
                      className="conferencia-oficio__n"
                      style={n.precoNota != null && Math.abs(n.precoNota - n.precoDoOficio) > 0.004 ? { color: 'var(--color-warning-text)', fontWeight: 700 } : undefined}
                    >
                      {n.precoNota == null ? '—' : formatCurrency(n.precoNota)}
                    </td>
                    <td>
                      <StatusBadge label={ROTULO_DA_SITUACAO[n.situacao]} variant={COR_DO_ITEM[n.situacao]} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="emendas-bloco-ata__sols" style={{ padding: '0.5rem 0.7rem' }}>
        {registro ? (
          <>
            <span>
              Registrada{registro.data ? <>: empenhada em <b>{dataBR(registro.data)}</b></> : ''}, SEI <b>{registro.sei}</b>
              {registro.porNome ? ` · por ${registro.porNome}` : ''}
              {!registro.porAta ? ' · SEI que veio da planilha da CAEP' : ''}
              {registro.justificativa ? ` · diferença justificada: ${registro.justificativa}` : ''}
              {registro.semNotaLida ? ' · a conferência roda sozinha quando o Portal trouxer a nota' : ''}
            </span>
            <span style={{ flex: 1 }} />
            {registro.porAta && (
              <ActionButton action="desfazer" size="xs" type="button" onClick={onDesfazer} disabled={ocupado} data-testid={`empenho-desfazer-${a.ata}`} />
            )}
          </>
        ) : a.situacao === 'SEM_NOTA' && !autorizada ? (
          <span>
            {autorizacao
              ? `A solicitação SEI ${autorizacao.sei} ainda não foi assinada pela Diretora do FNSP. A nota desta ata sai depois da autorização.`
              : 'Esta ata não tem solicitação de autorização registrada. Informe-a no andamento do pedido antes do empenho.'}
          </span>
        ) : a.situacao === 'SEM_NOTA' && !semNota ? (
          <>
            <span>O Portal ainda não trouxe a nota desta ata. Ela é conferida sozinha quando chegar.</span>
            <span style={{ flex: 1 }} />
            <AppButton size="xs" variant="outline" onClick={() => setSemNota(true)} data-testid={`empenho-sem-nota-${a.ata}`}>
              Já tenho a nota: registrar
            </AppButton>
          </>
        ) : (
          formulario
        )}
      </div>
    </div>
  );
};
