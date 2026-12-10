import React, { useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { AppButton } from '../../design-system/components/AppButton';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppInput, AppTextarea, AppDateInput } from '../../design-system/components/FormFields';
import { NoticeBar } from '../../design-system/components/NoticeBar';
import { useToast } from '../../design-system/components/Toast';
import { hojeEmBrasilia, useRegistrarAnulacao } from '../../hooks/useEmendas';
import { documentoSeiDaEtapaValido, identificacaoDoPedido, linhasAtivas, linhasComEmpenhoAnulado, notasEmitidasDepoisDaAnulacao } from '../../utils/emendasPedidos';
import { dataBR } from '../../utils/emendasKits';
import { formatNumber } from '../../utils/format';
import type { ItemCaep, NotaDaLinha, PedidoEmenda } from '../../services/emendasService';
import { LinhaDoPedido } from './emendasPartes';
import { nomeDoPedido, pedidoEmTexto } from '../../utils/emendasNomeDoPedido';

interface Props {
  pedido: PedidoEmenda;
  itens: Map<string, ItemCaep>;
  notas: Map<string, NotaDaLinha>;
  nomeDoAutor: string;
  onClose: () => void;
}

/**
 * Registro da anulação de empenho (protótipo aprovado em 26/10/2026, migration 203): abre com as linhas da nota zerada
 * no Tesouro já marcadas; o gestor confere, informa o documento SEI, a data e o motivo, e escolhe o destino dos itens:
 * - Voltar à interlocução: todas as linhas, o pedido volta a "Itens reservados"; parte delas, vão para um pedido novo,
 *   ligado a este. O saldo da CAEP não muda.
 * - Só cancelar (migration 208): a compra foi refeita em outra nota ou não vai acontecer; as linhas são canceladas (todas:
 *   o pedido inteiro) e a quantidade volta ao saldo da CAEP. A janela aponta as notas do pedido emitidas depois da anulação.
 * - Anular e empenhar de novo (migration 336): o ofício retificador passou itens empenhados ao preço de hoje; eles voltam
 *   ao mesmo pedido como complementares, com nova solicitação. Abre marcada, com esses itens, quando o pedido os tem.
 */
export const AnulacaoModal: React.FC<Props> = ({ pedido, itens, notas, nomeDoAutor, onClose }) => {
  const registrar = useRegistrarAnulacao();
  const toast = useToast();
  const ativas = linhasAtivas(pedido);
  // Itens que o retificador passou ao preço de hoje (migration 336): a anulação já abre para empenhá-los de novo.
  const aReempenhar = ativas.filter((l) => l.reempenharPrecoDeHoje);
  const podeReempenhar = (pedido.etapa === 'EMPENHADO' || pedido.etapa === 'CONTRATACAO') && [...ativas].some((l) => l.tipo === 'ITEM');
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() =>
    new Set((aReempenhar.length ? aReempenhar : linhasComEmpenhoAnulado(pedido, notas)).map((l) => l.id))
  );
  const [documento, setDocumento] = useState('');
  const [data, setData] = useState('');
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState<'INTERLOCUCAO' | 'CANCELAR' | 'REEMPENHAR'>(aReempenhar.length ? 'REEMPENHAR' : 'INTERLOCUCAO');
  const [tentou, setTentou] = useState(false);
  const hoje = hojeEmBrasilia();

  const total = marcadas.size > 0 && marcadas.size === ativas.length;
  const refeitas = notasEmitidasDepoisDaAnulacao(pedido, notas, marcadas, data);
  const pendencias: string[] = [];
  if (marcadas.size === 0) pendencias.push('pelo menos um item');
  if (!documentoSeiDaEtapaValido(documento)) pendencias.push('o documento SEI da anulação (só números, 7 a 10 dígitos)');
  if (!data || data > hoje) pendencias.push('a data da anulação (hoje ou antes)');
  if (!motivo.trim()) pendencias.push('o motivo');
  if (destino === 'REEMPENHAR' && ativas.some((l) => marcadas.has(l.id) && l.tipo !== 'ITEM')) pendencias.push('só itens da ata (kit não se empenha de novo por aqui)');

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTentou(true);
    if (pendencias.length) return;
    try {
      const r = await registrar.mutateAsync({ pedidoId: pedido.id, versao: pedido.versao, linhas: [...marcadas], documentoSei: documento.replace(/\D/g, ''), data, motivo: motivo.trim(), destino });
      toast.success(
        destino === 'REEMPENHAR'
          ? 'Anulação registrada: os itens voltaram ao pedido como complementares e pedem nova solicitação de empenho, pelo preço de hoje.'
          : destino === 'CANCELAR'
          ? r.total
            ? `Anulação registrada: o ${pedidoEmTexto(pedido)} foi cancelado.`
            : 'Anulação registrada: os itens foram cancelados, sem volta à interlocução.'
          : r.total
            ? `Anulação registrada: o ${pedidoEmTexto(pedido)} voltou a "Itens reservados".`
            : 'Anulação registrada: os itens foram para um pedido novo, em "Itens reservados". Ele ganha número quando a emenda for informada.'
      );
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!registrar.isPending}
      size="md"
      testId="emendas-anulacao-modal"
      title={`Registrar anulação do empenho · ${nomeDoPedido(pedido)}`}
      footer={
        <>
          <ActionButton action="cancelar" type="button" onClick={onClose} disabled={registrar.isPending} />
          <AppButton type="submit" form="emendas-anulacao-form" variant="primary" disabled={registrar.isPending} isLoading={registrar.isPending} data-testid="emendas-anulacao-salvar">
            Registrar anulação
          </AppButton>
        </>
      }
    >
      <form id="emendas-anulacao-form" onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          {nomeDoAutor} · {identificacaoDoPedido(pedido)}
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <legend style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Itens cujo empenho foi anulado</legend>
          {ativas.map((l) => {
            const nota = notas.get(l.id);
            return (
              <label key={l.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.85rem', padding: '0.45rem 0.6rem', border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={marcadas.has(l.id)}
                  onChange={(e) =>
                    setMarcadas((m) => {
                      const prox = new Set(m);
                      if (e.target.checked) prox.add(l.id);
                      else prox.delete(l.id);
                      return prox;
                    })
                  }
                  style={{ marginTop: 3 }}
                  data-testid={`emendas-anulacao-linha-${l.id}`}
                />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <LinhaDoPedido linha={l} itens={itens} />
                  <span style={{ display: 'block', fontSize: '0.78rem', color: nota?.nota && (nota.valorEmpenhado ?? 1) <= 0.01 ? 'var(--color-danger-text)' : 'var(--text-muted)' }}>
                    {nota?.nota ? `${nota.nota}${(nota.valorEmpenhado ?? 1) <= 0.01 ? ' · empenhado zero no Tesouro' : ''}` : 'sem nota ligada'}
                  </span>
                </span>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatNumber(l.quantidade)}</b>
              </label>
            );
          })}
        </fieldset>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
          <AppInput
            label="Documento SEI da anulação"
            inputMode="numeric"
            placeholder="Só números"
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
            error={tentou && !documentoSeiDaEtapaValido(documento) ? 'Informe o número do documento (7 a 10 dígitos).' : undefined}
            data-testid="emendas-anulacao-sei"
          />
          <AppDateInput
            label="Data da anulação"
            max={hoje}
            value={data}
            onValueChange={setData}
            error={tentou && (!data || data > hoje) ? 'Informe a data (hoje ou antes).' : undefined}
            data-testid="emendas-anulacao-data"
          />
        </div>
        <AppTextarea
          label="Motivo"
          rows={2}
          placeholder="Ex.: fornecedor não assinou o contrato; nota cancelada por duplicidade"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          error={tentou && !motivo.trim() ? 'Informe o motivo.' : undefined}
          data-testid="emendas-anulacao-motivo"
        />
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <legend style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>O que fazer com os itens</legend>
          {(
            [
              ['INTERLOCUCAO', 'Voltar à interlocução', 'Trocar itens ou beneficiários com o parlamentar e seguir o trâmite de novo.'],
              ['CANCELAR', 'Só cancelar os itens', 'A compra foi refeita em outra nota ou não vai acontecer. A quantidade volta ao saldo da CAEP.'],
              ['REEMPENHAR', 'Anular e empenhar de novo', 'Pelo preço de hoje (ofício retificador depois do reajuste). Os itens voltam a este pedido como complementares, com nova solicitação.']
            ] as const
          )
            .filter(([valor]) => valor !== 'REEMPENHAR' || podeReempenhar)
            .map(([valor, titulo, texto]) => (
            <label key={valor} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.85rem', padding: '0.45rem 0.6rem', border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer' }}>
              <input type="radio" name="emendas-anulacao-destino" checked={destino === valor} onChange={() => setDestino(valor)} style={{ marginTop: 3 }} data-testid={`emendas-anulacao-destino-${valor}`} />
              <span>
                <b>{titulo}</b>
                <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{texto}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {refeitas.length > 0 && destino === 'INTERLOCUCAO' && (
          <NoticeBar tone="warning" testId="emendas-anulacao-refeita">
            Este pedido tem {refeitas.length === 1 ? 'nota emitida' : 'notas emitidas'} na data da anulação ou depois:{' '}
            {refeitas.map((r) => `${r.nota} em ${dataBR(r.emitidaEm)}`).join('; ')}. Se a compra foi refeita nela, escolha "Só cancelar os itens"
            para não abrir um pedido que repete a compra.
          </NoticeBar>
        )}
        {marcadas.size > 0 && destino === 'CANCELAR' && (
          <NoticeBar tone="info" testId="emendas-anulacao-resumo">
            {total
              ? `Todos os itens do pedido: o ${pedidoEmTexto(pedido)} é cancelado. As etapas e os documentos SEI ficam nele.`
              : `${marcadas.size} de ${ativas.length} itens são cancelados no ${pedidoEmTexto(pedido)}, sem pedido novo.`}{' '}
            A quantidade volta ao saldo da CAEP.
          </NoticeBar>
        )}
        {marcadas.size > 0 && destino === 'INTERLOCUCAO' && (
          <NoticeBar tone="info" testId="emendas-anulacao-resumo">
            {total
              ? `Todos os itens do pedido: o ${pedidoEmTexto(pedido)} volta para "Itens reservados" (interlocução com o parlamentar). As datas e os documentos das etapas seguintes ficam guardados no registro da anulação.`
              : `${marcadas.size} de ${ativas.length} itens voltam à interlocução: como o ${pedidoEmTexto(pedido)} continua com ${ativas.length - marcadas.size} ${ativas.length - marcadas.size === 1 ? 'item empenhado' : 'itens empenhados'}, os marcados vão para um pedido novo em "Itens reservados", ligado a este.`}{' '}
            O saldo da CAEP não muda: a quantidade continua reservada até a troca com o parlamentar.
          </NoticeBar>
        )}
        {marcadas.size > 0 && destino === 'REEMPENHAR' && (
          <NoticeBar tone="info" testId="emendas-anulacao-resumo">
            {marcadas.size === 1 ? '1 item sai' : `${marcadas.size} itens saem`} da nota anulada e {marcadas.size === 1 ? 'volta' : 'voltam'} ao {pedidoEmTexto(pedido)} como
            complementar, com a mesma quantidade e o mesmo beneficiário. O pedido fica na etapa; a solicitação do empenho complementar sai pelo preço de hoje.
          </NoticeBar>
        )}
        {tentou && pendencias.length > 0 && (
          <NoticeBar tone="danger" testId="emendas-anulacao-pendencias">
            Falta: {pendencias.join(', ')}.
          </NoticeBar>
        )}
      </form>
    </Modal>
  );
};
