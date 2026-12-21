import React, { useMemo, useState } from 'react';
import { Modal } from '../../../design-system/components/Modal';
import { ActionButton } from '../../../design-system/components/ActionButton';
import { AppButton } from '../../../design-system/components/AppButton';
import { NoticeBar } from '../../../design-system/components/NoticeBar';
import { AppInput, AppSelect, AppTextarea } from '../../../design-system/components/FormFields';
import { useToast } from '../../../design-system/components/Toast';
import { formatDateBR } from '../../../services/temporalEngineService';
import { MOTIVOS_NAO_PRORROGAR, diasAte, type ProrrogacaoDaAta, type RespostaProrrogacao } from '../../../services/prorrogacaoAtaService';
import { useProrrogacaoAtas } from '../../../hooks/useProrrogacaoAtas';

const JUSTIFICATIVA_MINIMA = 10;
const erroDe = (err: unknown) => (err as { message?: string } | null)?.message?.replace(/^INVALID_PAYLOAD:\s*/, '') || 'erro desconhecido';

const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const somaDias = (base: Date, n: number) => {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return isoDe(d);
};

const celula: React.CSSProperties = { padding: '0.4rem 0.6rem', borderTop: '1px solid var(--border)', fontSize: '0.85rem', verticalAlign: 'middle' };
const cabeca: React.CSSProperties = { ...celula, borderTop: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left', background: '#f8fafc' };

/**
 * Pergunta "Vai prorrogar?" (migration 357). As atas do mesmo pregão respondem juntas: vêm marcadas e as
 * desmarcadas continuam com a pergunta. Sim põe o módulo Prorrogação e reajuste; Não pede motivo e
 * justificativa; Ainda não sei pergunta de novo em 30 dias.
 */
export const PerguntaProrrogacaoModal: React.FC<{
  /** Atas com a pergunta aberta, do mesmo pregão, da que vence primeiro. */
  grupo: ProrrogacaoDaAta[];
  /** Objeto da ata aberta, para o subtítulo. */
  objeto?: string | null;
  onClose: () => void;
}> = ({ grupo, objeto, onClose }) => {
  const toast = useToast();
  const { responder } = useProrrogacaoAtas();
  const hoje = useMemo(() => new Date(), []);
  const [tipo, setTipo] = useState<RespostaProrrogacao | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(grupo.map((a) => a.ataKey)));
  const [motivo, setMotivo] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [sei, setSei] = useState('');
  const [tentou, setTentou] = useState(false);

  const varias = grupo.length > 1;
  const primeira = grupo[0];
  const perguntarEm = somaDias(hoje, 30);
  const consulta = primeira.consultaFornecedorEm;
  const consultaPassou = diasAte(consulta, hoje) < 0;
  const faltaMotivo = tipo === 'NAO' && (!motivo || justificativa.trim().length < JUSTIFICATIVA_MINIMA);
  const nenhuma = marcadas.size === 0;

  const confirmar = () => {
    setTentou(true);
    if (!tipo || faltaMotivo || nenhuma || responder.isPending) return;
    const atas = grupo.filter((a) => marcadas.has(a.ataKey)).map((a) => a.ataKey);
    responder.mutate(
      {
        atas,
        resposta: tipo,
        motivo: tipo === 'NAO' ? motivo : undefined,
        justificativa: tipo === 'NAO' ? justificativa.trim() : undefined,
        processoSei: tipo === 'SIM' ? sei.trim() || undefined : undefined
      },
      {
        onSuccess: () => {
          const n = atas.length === 1 ? 'a ata' : `as ${atas.length} atas`;
          toast.success(
            tipo === 'SIM'
              ? `Módulo Prorrogação e reajuste posto no plano d${atas.length === 1 ? 'a ata' : `as ${atas.length} atas`}.`
              : tipo === 'NAO'
                ? `Resposta Não registrada para ${n}.`
                : `A pergunta volta em ${formatDateBR(perguntarEm)}.`
          );
          onClose();
        },
        onError: (err) => toast.error(`Não foi possível gravar a resposta: ${erroDe(err)}`)
      }
    );
  };

  const opcao = (valor: RespostaProrrogacao, titulo: string, texto: string) => (
    <label
      style={{
        display: 'flex',
        gap: '0.6rem',
        alignItems: 'flex-start',
        padding: '0.65rem 0.8rem',
        border: `1px solid ${tipo === valor ? 'var(--primary)' : 'var(--border)'}`,
        borderRadius: '8px',
        background: tipo === valor ? 'var(--color-info-bg)' : '#ffffff',
        cursor: 'pointer',
        flex: '1 1 200px'
      }}
    >
      <input
        type="radio"
        name="vai-prorrogar"
        checked={tipo === valor}
        onChange={() => setTipo(valor)}
        data-testid={`resposta-${valor.toLowerCase()}`}
        style={{ marginTop: '0.2rem', accentColor: 'var(--primary)' }}
      />
      <span>
        <span style={{ fontWeight: 700, display: 'block' }}>{titulo}</span>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{texto}</span>
      </span>
    </label>
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title="Vai prorrogar?"
      subtitle={
        varias
          ? `Pregão ${primeira.compra} · ${grupo.length} atas${objeto ? ` · ${objeto}` : ''}`
          : `Ata ${primeira.numeroAta}${primeira.compra ? ` · Pregão ${primeira.compra}` : ''}${objeto ? ` · ${objeto}` : ''}`
      }
      footer={
        <>
          <ActionButton action="cancelar" onClick={onClose} disabled={responder.isPending} />
          <AppButton variant="primary" onClick={confirmar} isLoading={responder.isPending} data-testid="confirmar-resposta-prorrogacao">
            Responder
          </AppButton>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }} data-testid="pergunta-prorrogacao">
        <div style={{ fontSize: '0.85rem' }}>
          A ata vale 1 ano e pode ser prorrogada <b>uma vez</b>, por mais 1 ano, se o preço continuar vantajoso (Lei 14.133, art. 84).{' '}
          {varias ? 'A primeira' : 'Ela'} vence em <b>{formatDateBR(primeira.fim)}</b>;{' '}
          {consultaPassou ? (
            <>
              a consulta ao fornecedor (D−120) era em <b>{formatDateBR(consulta)}</b> e já passou.
            </>
          ) : (
            <>
              a consulta ao fornecedor (D−120) será em <b>{formatDateBR(consulta)}</b>.
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          {opcao('SIM', 'Sim, vai prorrogar', 'Entra no plano o módulo Prorrogação e reajuste.')}
          {opcao('NAO', 'Não vai prorrogar', 'Fica só o aviso de fim da vigência, para planejar a nova compra.')}
          {opcao('DEPOIS', 'Ainda não sei', `Perguntamos de novo em ${formatDateBR(perguntarEm)}.`)}
        </div>
        {tentou && !tipo && (
          <span className="ds-field__error" role="alert">
            Escolha uma resposta.
          </span>
        )}

        {tipo === 'SIM' && (
          <NoticeBar tone="info" testId="sim-explica">
            Em cada ata marcada entra o módulo com 13 tarefas, com o prazo contado do fim da vigência; a primeira é consultar o fornecedor (D−120). A
            Nota Técnica e o atestado são do pregão: concluídos numa ata, concluem nas outras.
          </NoticeBar>
        )}
        {tipo === 'SIM' && (
          <AppInput label="Processo SEI da prorrogação (opcional)" value={sei} onChange={(e) => setSei(e.target.value)} placeholder="00000.000000/0000-00" />
        )}

        {tipo === 'NAO' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '0.6rem' }}>
            <AppSelect label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} error={tentou && !motivo ? 'Escolha o motivo.' : undefined}>
              <option value="">Escolha…</option>
              {MOTIVOS_NAO_PRORROGAR.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </AppSelect>
            <AppTextarea
              label="Justificativa"
              rows={3}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              hint="Fica no histórico da ata, com o seu nome e a data. Pode ser desfeita."
              error={tentou && justificativa.trim().length < JUSTIFICATIVA_MINIMA ? `Escreva a justificativa (pelo menos ${JUSTIFICATIVA_MINIMA} letras).` : undefined}
            />
          </div>
        )}

        {tipo === 'DEPOIS' && (
          <NoticeBar tone="warning" testId="depois-explica">
            A pergunta some até {formatDateBR(perguntarEm)}. Se a consulta ao fornecedor (D−120) já passou, ela continua na fila até a resposta.
          </NoticeBar>
        )}

        {varias && tipo && (
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
              Vale para as atas marcadas ({marcadas.size} de {grupo.length}); as desmarcadas continuam com a pergunta.
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'auto', maxHeight: '16rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...cabeca, width: '2rem' }}>
                      <input
                        type="checkbox"
                        aria-label="Marcar todas"
                        checked={marcadas.size === grupo.length}
                        onChange={(e) => setMarcadas(new Set(e.target.checked ? grupo.map((a) => a.ataKey) : []))}
                        style={{ accentColor: 'var(--primary)' }}
                      />
                    </th>
                    <th style={cabeca}>Ata</th>
                    <th style={cabeca}>Fim da vigência</th>
                    <th style={cabeca}>Consulta ao fornecedor</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.map((a) => (
                    <tr key={a.ataKey}>
                      <td style={celula}>
                        <input
                          type="checkbox"
                          aria-label={`Ata ${a.numeroAta}`}
                          checked={marcadas.has(a.ataKey)}
                          onChange={(e) => {
                            const n = new Set(marcadas);
                            if (e.target.checked) n.add(a.ataKey);
                            else n.delete(a.ataKey);
                            setMarcadas(n);
                          }}
                          style={{ accentColor: 'var(--primary)' }}
                        />
                      </td>
                      <td style={{ ...celula, fontWeight: 700, whiteSpace: 'nowrap' }}>{a.numeroAta}</td>
                      <td style={{ ...celula, whiteSpace: 'nowrap' }}>{formatDateBR(a.fim)}</td>
                      <td style={{ ...celula, whiteSpace: 'nowrap' }}>{formatDateBR(a.consultaFornecedorEm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {tentou && nenhuma && (
              <span className="ds-field__error" role="alert">
                Marque pelo menos uma ata.
              </span>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
