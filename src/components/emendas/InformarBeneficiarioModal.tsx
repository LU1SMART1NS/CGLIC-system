import React, { useMemo, useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { AppButton } from '../../design-system/components/AppButton';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppInput, AppSelect } from '../../design-system/components/FormFields';
import { NoticeBar } from '../../design-system/components/NoticeBar';
import { useToast } from '../../design-system/components/Toast';
import { useInformarBeneficiario } from '../../hooks/useEmendas';
import { documentoSeiDaEtapaValido, identificacaoDoPedido, linhasAtivas } from '../../utils/emendasPedidos';
import { daUfDoParlamentar } from '../../utils/emendasBeneficiarios';
import { travaDoBeneficiario } from '../../utils/emendasConferenciaOficio';
import { formatNumber } from '../../utils/format';
import { nomeDoPedido } from '../../utils/emendasNomeDoPedido';
import { rotuloBeneficiario, type BeneficiarioEmenda, type ItemCaep, type PedidoEmenda } from '../../services/emendasService';
import type { EntregaDaLinha } from '../../services/fiscalizacaoService';
import { LinhaDoPedido } from './emendasPartes';

const caixa: React.CSSProperties = { display: 'flex', gap: '0.75rem', alignItems: 'flex-start', fontSize: '0.85rem', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 6 };
const sub: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)' };
const alerta: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--color-danger-text)' };

/**
 * Informar o beneficiário do item "a informar" num pedido já empenhado (migration 358). O órgão já estava no
 * ofício e só faltou no sistema: a CAEP escolhe o órgão de cada item e informa o SEI do ofício onde ele consta. Para
 * trocar um órgão que mudou, o caminho é o ofício retificador. A entrega na Fiscalização acompanha; item já entregue
 * não muda.
 */
export const InformarBeneficiarioModal: React.FC<{
  pedido: PedidoEmenda;
  itens: Map<string, ItemCaep>;
  beneficiariosLista: BeneficiarioEmenda[];
  ufDoAutor: string | null;
  nomeDoAutor: string;
  entregas?: Map<string, EntregaDaLinha[]>;
  onClose: () => void;
}> = ({ pedido, itens, beneficiariosLista, ufDoAutor, nomeDoAutor, entregas, onClose }) => {
  const informar = useInformarBeneficiario();
  const toast = useToast();
  const aInformar = linhasAtivas(pedido).filter((l) => !l.beneficiarioId);
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const [sei, setSei] = useState(pedido.oficioValorDocumentoSei ?? pedido.oficioDocumentoSei ?? '');
  const [todasUfs, setTodasUfs] = useState(false);
  const [tentou, setTentou] = useState(false);
  const doPedido = useMemo(() => new Set(linhasAtivas(pedido).map((l) => l.beneficiarioId).filter(Boolean)), [pedido]);
  const opcoes = useMemo(
    () =>
      beneficiariosLista
        .filter((b) => b.ativo && (todasUfs || daUfDoParlamentar(b, ufDoAutor)))
        .sort((a, b) => Number(doPedido.has(b.id)) - Number(doPedido.has(a.id)) || rotuloBeneficiario(a).localeCompare(rotuloBeneficiario(b), 'pt-BR')),
    [beneficiariosLista, todasUfs, ufDoAutor, doPedido]
  );
  const nomeDe = (id: string) => {
    const b = beneficiariosLista.find((x) => x.id === id);
    return b ? b.sigla || b.nome : '';
  };
  // Mesmo órgão para todos: o primeiro escolhido preenche os outros que estão em branco.
  const escolher = (linhaId: string, id: string) =>
    setEscolhas((m) => {
      const prox = { ...m, [linhaId]: id };
      if (id && !Object.values(m).some(Boolean)) for (const l of aInformar) if (!prox[l.id] && !travaDoBeneficiario(entregas?.get(l.id)).trava) prox[l.id] = id;
      return prox;
    });

  const escolhidas = aInformar.filter((l) => escolhas[l.id]);
  const pendencias: string[] = [];
  if (escolhidas.length === 0) pendencias.push('o órgão de pelo menos um item');
  if (!documentoSeiDaEtapaValido(sei.replace(/\D/g, ''))) pendencias.push('o documento SEI do ofício onde o órgão consta (só números, 7 a 10 dígitos)');

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTentou(true);
    if (pendencias.length) return;
    try {
      await informar.mutateAsync({
        id: pedido.id,
        versao: pedido.versao,
        documentoSei: sei.replace(/\D/g, ''),
        linhas: escolhidas.map((l) => ({ linhaId: l.id, beneficiarioId: escolhas[l.id] }))
      });
      toast.success(`${nomeDoAutor}: beneficiário informado em ${escolhidas.length === 1 ? '1 item' : `${escolhidas.length} itens`} (ofício SEI ${sei.replace(/\D/g, '')}).`);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!informar.isPending}
      size="lg"
      testId="emendas-informar-beneficiario-modal"
      title={`Informar beneficiário · ${nomeDoPedido(pedido)}`}
      footer={
        <>
          <ActionButton action="cancelar" type="button" onClick={onClose} disabled={informar.isPending} />
          <AppButton type="submit" form="emendas-informar-beneficiario-form" variant="primary" disabled={informar.isPending || aInformar.length === 0} isLoading={informar.isPending} data-testid="emendas-informar-beneficiario-salvar">
            {escolhidas.length > 1 ? `Informar ${escolhidas.length} itens` : 'Informar'}
          </AppButton>
        </>
      }
    >
      <form id="emendas-informar-beneficiario-form" onSubmit={salvar} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          {nomeDoAutor} · {identificacaoDoPedido(pedido)}
        </div>
        <NoticeBar tone="info">
          Para o órgão que já estava no ofício e faltou no sistema. A nota de empenho não muda (ela é do MJ com o fornecedor). Se o parlamentar mudou o órgão, registre o ofício retificador.
        </NoticeBar>
        <AppInput
          label="Documento SEI do ofício onde o órgão consta *"
          inputMode="numeric"
          value={sei}
          onChange={(e) => setSei(e.target.value)}
          error={tentou && !documentoSeiDaEtapaValido(sei.replace(/\D/g, '')) ? 'Informe o SEI (7 a 10 dígitos)' : undefined}
          data-testid="emendas-informar-beneficiario-sei"
        />
        {aInformar.map((l) => {
          const trava = travaDoBeneficiario(entregas?.get(l.id));
          return (
            <div key={l.id} style={caixa} data-testid={`emendas-informar-beneficiario-linha-${l.id}`}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <LinhaDoPedido linha={l} itens={itens} />
                <span style={sub}>{formatNumber(l.quantidade)} un.</span>
                {trava.trava && <span style={alerta}>{trava.trava}: corrija na Fiscalização</span>}
                {!trava.trava && escolhas[l.id] && trava.temEntrega && <span style={sub}>a entrega na Fiscalização passa para {nomeDe(escolhas[l.id])}</span>}
                {!trava.trava && escolhas[l.id] && trava.ordemEnviada && <span style={alerta}>a Ordem de Fornecimento já saiu sem o órgão: envie o endereço ao fornecedor</span>}
              </span>
              <span style={{ width: '45%' }}>
                <AppSelect label="Órgão que recebe" value={escolhas[l.id] ?? ''} onChange={(e) => escolher(l.id, e.target.value)} disabled={Boolean(trava.trava)}>
                  <option value="">Escolha…</option>
                  {opcoes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {rotuloBeneficiario(b)}
                    </option>
                  ))}
                </AppSelect>
              </span>
            </div>
          );
        })}
        <label style={{ fontSize: '0.82rem', display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <input type="checkbox" checked={todasUfs} onChange={(e) => setTodasUfs(e.target.checked)} /> Mostrar órgãos de todas as UFs (hoje só {ufDoAutor ?? '—'})
        </label>
        {tentou && pendencias.length > 0 && <NoticeBar tone="warning">Falta: {pendencias.join('; ')}.</NoticeBar>}
      </form>
    </Modal>
  );
};
