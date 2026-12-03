import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton } from '../../design-system/components/AppButton';
import { AppInput, AppSelect, AppTextarea } from '../../design-system/components/FormFields';
import { useToast } from '../../design-system/components/Toast';
import { carteiraDetalhe } from '../carteira/carteiraStyles';
import { useIncluirEntregasContrato, useProgramasFiscalizacao } from '../../hooks/useFiscalizacao';
import { useBeneficiariosEmendas } from '../../hooks/useEmendas';
import type { BeneficiarioEmenda } from '../../services/emendasService';
import { localDoBeneficiario } from '../../services/emendasService';
import { casaBusca, textoDeBuscaDoBeneficiario } from '../../utils/emendasBeneficiarios';
import { MOTIVO_MINIMO } from '../../utils/fiscalizacao';
import { resumoDaInclusao, type FaltaNoContrato } from '../../utils/fiscalizacaoIncluir';

const MAX_BUSCA = 6;
const seiValido = (s: string) => /^\d{7,10}$/.test(s);
const erroDe = (err: unknown) => (err as { message?: string } | null)?.message || 'erro desconhecido';
const fmt = (n: number) => n.toLocaleString('pt-BR');

interface Parte { beneficiarioId: string; nome: string; sigla: string | null; local: string | null; qtd: string }

/**
 * Incluir itens que não são de emenda (migration 327): o contrato tem unidades que a Fiscalização não acompanha
 * (ex.: 6 drones do Pégasus num contrato de emendas). O fiscal ou o coordenador escolhe o item da ata, o programa e,
 * por beneficiário do cadastro, a quantidade; cada um vira um item em "Aguardando informações". Os itens de emenda
 * não entram por aqui: nascem sozinhos quando a nota de empenho do pedido é ligada ao contrato.
 */
export const IncluirItensModal: React.FC<{ contratoNumero: string; contractKey: string; faltas: FaltaNoContrato[]; onClose: (feito: boolean) => void }> = ({
  contratoNumero,
  contractKey,
  faltas,
  onClose
}) => {
  const toast = useToast();
  const incluir = useIncluirEntregasContrato();
  const { data: cadastro = [], isLoading } = useBeneficiariosEmendas();
  const { data: programas = [] } = useProgramasFiscalizacao();
  const comFalta = faltas.filter((f) => f.faltam > 0);
  const [itemKey, setItemKey] = useState(comFalta[0]?.itemKey ?? '');
  const [programaId, setProgramaId] = useState('');
  const [partes, setPartes] = useState<Parte[]>([]);
  const [busca, setBusca] = useState('');
  const [motivo, setMotivo] = useState('');
  const [sei, setSei] = useState('');

  const falta = comFalta.find((f) => f.itemKey === itemKey);
  const ativos = programas.filter((p) => p.ativo);
  const ja = new Set(partes.map((p) => p.beneficiarioId));
  const achados = useMemo(
    () =>
      busca.trim().length < 2 ? [] : cadastro.filter((b) => b.ativo && !ja.has(b.id) && casaBusca(textoDeBuscaDoBeneficiario(b), busca)).slice(0, MAX_BUSCA),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busca, cadastro, partes]
  );

  const r = resumoDaInclusao(partes, falta?.faltam ?? 0);
  const ok = Boolean(falta && programaId) && r.comQtd >= 1 && !r.passa && motivo.trim().length >= MOTIVO_MINIMO && seiValido(sei);

  const mudar = (i: number, qtd: string) => setPartes((ps) => ps.map((p, j) => (j === i ? { ...p, qtd: qtd.replace(/\D/g, '') } : p)));
  const escolher = (b: BeneficiarioEmenda) => {
    setPartes((ps) => [...ps, { beneficiarioId: b.id, nome: b.nome, sigla: b.sigla, local: localDoBeneficiario(b), qtd: ps.length === 0 && falta ? String(falta.faltam) : '' }]);
    setBusca('');
  };
  const tirar = (i: number) => setPartes((ps) => ps.filter((_, j) => j !== i));

  const salvar = () => {
    incluir.mutate(
      { contractKey, itemKey, programaId, partes: r.paraGravar, motivo, documentoSei: sei },
      {
        onSuccess: () => { toast.success(r.paraGravar.length === 1 ? 'Item incluído na Fiscalização.' : `${r.paraGravar.length} itens incluídos na Fiscalização.`); onClose(true); },
        onError: (err) => toast.error(`Não foi possível incluir: ${erroDe(err)}`)
      }
    );
  };

  return (
    <Modal
      isOpen
      onClose={() => onClose(false)}
      size="lg"
      title="Incluir itens"
      subtitle={`Contrato ${contratoNumero} · unidades que não são de emenda`}
      dismissible={!incluir.isPending}
      testId="fisc-incluir"
      footer={
        <>
          <ActionButton action="cancelar" onClick={() => onClose(false)} disabled={incluir.isPending} />
          <ActionButton action="salvar" label={r.comQtd > 1 ? `Incluir ${r.comQtd} itens` : 'Incluir'} disabled={!ok} isLoading={incluir.isPending} onClick={salvar} data-testid="fisc-incluir-salvar" />
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '0.75rem' }}>
          <AppSelect label="Item da ata" value={itemKey} onChange={(ev) => setItemKey(ev.target.value)} data-testid="fisc-incluir-item">
            {comFalta.map((f) => (
              <option key={f.itemKey} value={f.itemKey}>{`${f.nome} · faltam ${fmt(f.faltam)} de ${fmt(f.contratado)}`}</option>
            ))}
          </AppSelect>
          <AppSelect label="Programa" value={programaId} onChange={(ev) => setProgramaId(ev.target.value)} data-testid="fisc-incluir-programa">
            <option value="">Escolha o programa</option>
            {ativos.map((p) => (
              <option key={p.id} value={p.id}>{p.unidadeSigla ? `${p.nome} · ${p.unidadeSigla}` : p.nome}</option>
            ))}
          </AppSelect>
        </div>
        {falta && (
          <span style={{ ...carteiraDetalhe, marginTop: 0 }} data-testid="fisc-incluir-conta">
            O contrato tem {fmt(falta.contratado)} un deste item e a Fiscalização já acompanha {fmt(falta.acompanhados)}: faltam {fmt(falta.faltam)}.
          </span>
        )}

        <div className="reserva-repartir" data-testid="fisc-incluir-partes">
          <span className="reserva-rotulo">Quantas unidades vão para cada beneficiário</span>
          {partes.length === 0 && <span style={carteiraDetalhe}>Procure o beneficiário no cadastro, abaixo.</span>}
          {partes.map((p, i) => (
            <div key={p.beneficiarioId} className="reserva-repartir__linha" style={{ gridTemplateColumns: 'minmax(0, 1fr) 96px 28px' }}>
              <span style={{ minWidth: 0 }}>
                <b style={{ fontSize: '0.88rem' }}>{p.nome}</b>
                {p.sigla && <span style={{ color: '#475569', fontWeight: 700, fontSize: '0.8rem' }}> · {p.sigla}</span>}
                {p.local && <small className="reserva-mudo"> · {p.local}</small>}
              </span>
              <input
                className="reserva-campo reserva-repartir__qtd"
                inputMode="numeric"
                placeholder="0"
                aria-label={`Quantidade para ${p.nome}`}
                value={p.qtd}
                onChange={(ev) => mudar(i, ev.target.value)}
                data-testid={`fisc-incluir-qtd-${i}`}
              />
              <AppButton variant="ghost" size="xs" onClick={() => tirar(i)} aria-label={`Tirar ${p.nome}`} data-testid={`fisc-incluir-tirar-${i}`}>
                <X size={14} aria-hidden="true" />
              </AppButton>
            </div>
          ))}
          {partes.length > 0 && (
            <div className="reserva-repartir__pe">
              <span className={r.passa ? 'reserva-alerta' : 'reserva-ok'} data-testid="fisc-incluir-soma">{r.texto}</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <AppInput label="Beneficiário" placeholder="Procure no cadastro: nome, sigla ou cidade" value={busca} onChange={(ev) => setBusca(ev.target.value)} disabled={isLoading} data-testid="fisc-incluir-busca" />
          {achados.map((b) => (
            <AppButton
              key={b.id}
              variant="outline"
              size="sm"
              fullWidth
              onClick={() => escolher(b)}
              style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '0.45rem 0.7rem' }}
              data-testid={`fisc-incluir-benef-${b.id}`}
            >
              <span style={{ display: 'block' }}>
                <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>+ {b.nome}</span>
                {b.sigla && <span style={{ color: '#475569', fontWeight: 700, fontSize: '0.8rem' }}> · {b.sigla}</span>}
                <span style={{ ...carteiraDetalhe, display: 'block', marginTop: '0.1rem' }}>{localDoBeneficiario(b) ?? 'sem cidade no cadastro'}</span>
              </span>
            </AppButton>
          ))}
          {busca.trim().length >= 2 && achados.length === 0 && <span style={carteiraDetalhe}>Nada no cadastro com “{busca.trim()}”.</span>}
        </div>

        <AppTextarea label="Motivo" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} rows={2} placeholder="ex.: 6 drones do Pégasus, conforme o ofício da DGFNSP" hint="Fica no histórico de cada item." data-testid="fisc-incluir-motivo" />
        <AppInput label="Documento SEI" value={sei} onChange={(ev) => setSei(ev.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ex.: 37530982" hint="Número do documento que indica os beneficiários." data-testid="fisc-incluir-sei" />

        <span style={{ ...carteiraDetalhe, marginTop: 0 }}>
          Cada beneficiário vira um item em “Aguardando informações”, no programa escolhido. Itens de emenda não entram por aqui: aparecem sozinhos quando a nota de empenho do pedido é ligada ao contrato.
        </span>
      </div>
    </Modal>
  );
};
