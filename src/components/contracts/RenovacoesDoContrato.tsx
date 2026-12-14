import React, { useMemo, useState } from 'react';
import { ActionButton, AppButton, AppDateInput, AppInput, AppTextarea, Modal, NoticeBar, SummaryBar, useToast } from '../../design-system';
import { NumeroSeiEtiqueta } from '../../design-system/components/NumeroSeiEtiqueta';
import { carteiraTableShell, carteiraTd, carteiraTh } from '../carteira/carteiraStyles';
import { useAcoesRenovacao } from '../../hooks/useRenovacaoContrato';
import type { ItemDoContrato } from '../../services/itensContratoService';
import type { RenovacaoDoContrato } from '../../services/renovacaoContratoService';
import type { EmpenhadoAcima } from '../../services/empenhadoAcimaService';
import { dataBr, JUSTIFICATIVA_RENOVACAO_MAX, JUSTIFICATIVA_RENOVACAO_MIN, nomeDoTermo, proximoTermo } from '../../utils/renovacaoContrato';
import { formatCurrency, formatNumber } from '../../utils/format';

const sub: React.CSSProperties = { display: 'block', fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)' };

interface Props {
  contractKey: string;
  numeroContrato: string;
  itens: ItemDoContrato[];
  renovacoes: RenovacaoDoContrato[];
  /** Itens com o empenhado acima do total do contrato (já com as renovações). */
  acima: EmpenhadoAcima[];
  podeEditar: boolean;
}

/**
 * Renovações na prorrogação (migration 349): o aviso para registrar quando o empenhado passa do contratado, o quadro
 * das renovações registradas (termo, SEI, período, quem registrou, Desfazer) e a janela de registro.
 */
export const RenovacoesDoContrato: React.FC<Props> = ({ contractKey, numeroContrato, itens, renovacoes, acima, podeEditar }) => {
  const [registrando, setRegistrando] = useState(false);
  const [desfazendo, setDesfazendo] = useState<RenovacaoDoContrato | null>(null);
  const itensComNumero = itens.filter((i) => i.numeroItem != null);
  const sugerir = acima.length > 0 && acima.some((a) => a.prorrogado);

  return (
    <>
      {acima.length > 0 && (
        <NoticeBar
          tone="warning"
          testId="renovacao-aviso"
          action={
            podeEditar && sugerir && itensComNumero.length > 0 ? (
              <AppButton size="sm" onClick={() => setRegistrando(true)} data-testid="renovacao-abrir">
                Registrar renovação
              </AppButton>
            ) : undefined
          }
        >
          O empenhado passa do contratado em <b>{acima.length} {acima.length === 1 ? 'item' : 'itens'}</b>.
          {sugerir
            ? ' O contrato tem vigência de mais de um ano: se um termo aditivo prorrogou e renovou as quantidades, registre a renovação.'
            : ' Confira as notas e a quantidade contratada.'}
        </NoticeBar>
      )}

      {renovacoes.length > 0 && (
        <div data-testid="renovacoes-quadro" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
            Renovações na prorrogação{' '}
            <span style={{ fontWeight: 500, fontSize: '0.8rem', color: 'var(--text-muted)' }}>· quantidades que o termo aditivo renovou; não consomem a ata</span>
          </div>
          {renovacoes.map((r) => {
            const valor = r.itens.reduce((s, i) => s + i.quantidade * (itens.find((x) => x.numeroItem === i.numeroItem)?.valorUnitario ?? 0), 0);
            return (
              <div
                key={r.id}
                data-testid={`renovacao-${r.numeroTermo}`}
                style={{ ...carteiraTableShell, padding: '0.75rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}
              >
                <span>
                  <b>{nomeDoTermo(r.numeroTermo)}</b> <NumeroSeiEtiqueta numero={r.numeroSei} testId={`renovacao-sei-${r.numeroTermo}`} />
                  <span style={sub}>
                    {dataBr(r.periodoInicio)} a {dataBr(r.periodoFim)} · {r.itens.length} {r.itens.length === 1 ? 'item' : 'itens'}
                    {valor > 0 ? ` · ${formatCurrency(valor)} pelo preço do contrato` : ''}
                  </span>
                </span>
                <span style={{ flex: 1, minWidth: 220, fontSize: '0.84rem', color: 'var(--text-muted)' }}>{r.justificativa}</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Registrado{r.criadoPorNome ? ` por ${r.criadoPorNome}` : ''} em {dataBr(r.criadoEm.slice(0, 10))}
                </span>
                {podeEditar && (
                  <ActionButton action="desfazer" size="sm" onClick={() => setDesfazendo(r)} data-testid={`renovacao-desfazer-${r.numeroTermo}`} />
                )}
              </div>
            );
          })}
          {podeEditar && itensComNumero.length > 0 && (
            <div>
              <AppButton variant="link" size="sm" onClick={() => setRegistrando(true)} style={{ padding: 0 }} data-testid="renovacao-outra">
                + Registrar outra renovação ({nomeDoTermo(proximoTermo(renovacoes.map((r) => r.numeroTermo)))})
              </AppButton>
            </div>
          )}
        </div>
      )}

      {registrando && (
        <RegistrarRenovacaoModal
          contractKey={contractKey}
          numeroContrato={numeroContrato}
          itens={itensComNumero}
          numeroTermo={proximoTermo(renovacoes.map((r) => r.numeroTermo))}
          onFechar={() => setRegistrando(false)}
        />
      )}
      {desfazendo && <DesfazerRenovacaoModal contractKey={contractKey} renovacao={desfazendo} onFechar={() => setDesfazendo(null)} />}
    </>
  );
};

const RegistrarRenovacaoModal: React.FC<{
  contractKey: string;
  numeroContrato: string;
  itens: ItemDoContrato[];
  numeroTermo: number;
  onFechar: () => void;
}> = ({ contractKey, numeroContrato, itens, numeroTermo, onFechar }) => {
  const toast = useToast();
  const { registrar } = useAcoesRenovacao(contractKey);
  const [termo, setTermo] = useState(String(numeroTermo));
  const [sei, setSei] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [just, setJust] = useState('');
  const [qtd, setQtd] = useState<Record<number, string>>(() =>
    Object.fromEntries(itens.map((i) => [i.numeroItem as number, String(i.quantidade ?? 0)]))
  );
  const valorDe = (i: ItemDoContrato) => (Number(qtd[i.numeroItem as number]) || 0) * (i.valorUnitario ?? 0);
  const valor = useMemo(() => itens.reduce((s, i) => s + valorDe(i), 0), [itens, qtd]); // eslint-disable-line react-hooks/exhaustive-deps
  const iguais = itens.filter((i) => Number(qtd[i.numeroItem as number]) === (i.quantidade ?? 0)).length;
  const quantidades = itens.map((i) => ({ numeroItem: i.numeroItem as number, quantidade: Number(qtd[i.numeroItem as number]) }));
  const qtdValidas = quantidades.every((q) => Number.isFinite(q.quantidade) && q.quantidade >= 0) && quantidades.some((q) => q.quantidade > 0);
  const justOk = just.trim().length >= JUSTIFICATIVA_RENOVACAO_MIN && just.trim().length <= JUSTIFICATIVA_RENOVACAO_MAX;
  const ok = Number(termo) >= 1 && /^\d{6,10}$/.test(sei) && inicio !== '' && fim !== '' && fim >= inicio && justOk && qtdValidas;

  const gravar = async () => {
    try {
      await registrar.mutateAsync({
        numeroTermo: Number(termo),
        numeroSei: sei,
        periodoInicio: inicio,
        periodoFim: fim,
        itens: quantidades.filter((q) => q.quantidade > 0),
        justificativa: just.trim()
      });
      toast.success(`Renovação registrada: ${nomeDoTermo(Number(termo))}.`);
      onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível registrar a renovação.');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onFechar}
      size="xl"
      dismissible={!registrar.isPending}
      title="Registrar renovação na prorrogação"
      subtitle={`Contrato ${numeroContrato}`}
      testId="renovacao-modal"
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={registrar.isPending} />
          <AppButton onClick={() => void gravar()} disabled={!ok || registrar.isPending} data-testid="renovacao-gravar">
            {registrar.isPending ? 'Registrando…' : 'Registrar renovação'}
          </AppButton>
        </>
      }
    >
      <NoticeBar tone="info">
        A renovação vale só para este contrato: entra na comparação com o empenhado, mas <b>não consome o saldo da ata nem a cota da SENASP</b>.
      </NoticeBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: '0.75rem', margin: '1rem 0' }}>
        <AppInput label="Nº do termo aditivo" type="number" min={1} value={termo} onChange={(e) => setTermo(e.target.value.replace(/\D/g, ''))} hint="1, 2, 3..." />
        <AppInput label="Nº SEI do termo aditivo" value={sei} onChange={(e) => setSei(e.target.value.replace(/\D/g, ''))} hint="O documento assinado" data-testid="renovacao-sei" />
        <AppDateInput label="Período renovado: início" value={inicio} onValueChange={setInicio} />
        <AppDateInput label="Fim" value={fim} onValueChange={setFim} min={inicio || undefined} />
      </div>
      <SummaryBar
        items={[
          { label: 'Itens iguais ao contrato', value: `${iguais} de ${itens.length}`, unit: '' },
          { label: 'Valor pelo preço do contrato', value: formatCurrency(valor), unit: '' }
        ]}
      />
      <div style={{ ...carteiraTableShell, marginTop: '0.75rem', maxHeight: '45vh', overflowY: 'auto' }}>
        <table className="carteira-stack" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={carteiraTh}>Item</th>
              <th style={{ ...carteiraTh, textAlign: 'right' }}>No contrato</th>
              <th style={{ ...carteiraTh, textAlign: 'right' }}>Renovado</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.posicao}>
                <td style={carteiraTd}>
                  <b>{String(i.numeroItem).padStart(5, '0')}</b>
                  <span style={{ ...sub, maxWidth: 520 }}>{i.descricao ?? 'Sem descrição'}</span>
                </td>
                <td data-label="No contrato" style={{ ...carteiraTd, textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                  {formatNumber(i.quantidade ?? 0)}
                </td>
                <td data-label="Renovado" style={{ ...carteiraTd, textAlign: 'right', width: 140 }}>
                  <AppInput
                    aria-label={`Renovado no item ${i.numeroItem}`}
                    type="number"
                    min={0}
                    value={qtd[i.numeroItem as number] ?? ''}
                    onChange={(e) => setQtd({ ...qtd, [i.numeroItem as number]: e.target.value })}
                    style={{ textAlign: 'right' }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: '1rem' }}>
        <AppTextarea
          label="Justificativa"
          value={just}
          onChange={(e) => setJust(e.target.value)}
          rows={2}
          maxLength={JUSTIFICATIVA_RENOVACAO_MAX}
          hint={`De ${JUSTIFICATIVA_RENOVACAO_MIN} a ${JUSTIFICATIVA_RENOVACAO_MAX} caracteres. Ex.: o termo prorrogou por 12 meses e repetiu as quantidades, com reajuste.`}
          data-testid="renovacao-justificativa"
        />
      </div>
    </Modal>
  );
};

const DesfazerRenovacaoModal: React.FC<{ contractKey: string; renovacao: RenovacaoDoContrato; onFechar: () => void }> = ({ contractKey, renovacao, onFechar }) => {
  const toast = useToast();
  const { desfazer } = useAcoesRenovacao(contractKey);
  const [motivo, setMotivo] = useState('');
  const ok = motivo.trim().length >= JUSTIFICATIVA_RENOVACAO_MIN && motivo.trim().length <= JUSTIFICATIVA_RENOVACAO_MAX;
  const gravar = async () => {
    try {
      await desfazer.mutateAsync({ id: renovacao.id, motivo: motivo.trim() });
      toast.success(`Renovação do ${nomeDoTermo(renovacao.numeroTermo)} desfeita.`);
      onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível desfazer.');
    }
  };
  return (
    <Modal
      isOpen
      onClose={onFechar}
      size="md"
      dismissible={!desfazer.isPending}
      title={`Desfazer a renovação do ${nomeDoTermo(renovacao.numeroTermo)}`}
      subtitle={`SEI ${renovacao.numeroSei} · ${dataBr(renovacao.periodoInicio)} a ${dataBr(renovacao.periodoFim)}`}
      testId="renovacao-desfazer-modal"
      footer={
        <>
          <ActionButton action="cancelar" onClick={onFechar} disabled={desfazer.isPending} />
          <ActionButton action="desfazer" label="Desfazer renovação" onClick={() => void gravar()} disabled={!ok || desfazer.isPending} isLoading={desfazer.isPending} />
        </>
      }
    >
      <p style={{ marginTop: 0 }}>As quantidades renovadas deixam de contar na execução do contrato. O registro fica no histórico.</p>
      <AppTextarea
        label="Por que desfazer"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        rows={2}
        maxLength={JUSTIFICATIVA_RENOVACAO_MAX}
        hint={`De ${JUSTIFICATIVA_RENOVACAO_MIN} a ${JUSTIFICATIVA_RENOVACAO_MAX} caracteres.`}
      />
    </Modal>
  );
};
