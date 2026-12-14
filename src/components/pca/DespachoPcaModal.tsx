import React, { useMemo, useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton, AppDateInput, AppTextarea, NoticeBar } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import { copiar } from '../../utils/copiarQuadro';
import { hojeEmBrasilia } from '../../utils/fiscalizacao';
import { useRegistrarDevolucaoPca } from '../../hooks/usePca';
import { ROTULO_REGRA, textoDoDespacho, type AchadoPca } from '../../utils/pcaDetector';
import { GravidadeBadge } from './pcaTriagemUi';
import { fraco } from './pcaTriagem';

const ROTULO_CLASSIFICACAO = { MATERIAL: 'material', SERVICO: 'serviço' } as const;

/**
 * Despacho de devolução (manual, seção 9.2): escolhem-se os achados, o texto sai pronto (editável), copia-se para o
 * "Devolver" do PGC e registra-se aqui a devolução feita lá, com a data e o prazo de reenvio.
 */
export const DespachoPcaModal: React.FC<{
  uasg: string;
  numeroDfd: string;
  abertos: AchadoPca[];
  podeRegistrar: boolean;
  onClose: () => void;
}> = ({ uasg, numeroDfd, abertos, podeRegistrar, onClose }) => {
  const toast = useToast();
  const registrar = useRegistrarDevolucaoPca();
  const candidatos = useMemo(() => abertos.filter((a) => a.gravidade !== 'SUGESTAO'), [abertos]);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(() => new Set(candidatos.map((a) => a.chave)));
  const [prazo, setPrazo] = useState('');
  const hoje = hojeEmBrasilia();
  const [devolvidoEm, setDevolvidoEm] = useState(hoje);
  const escolhidos = candidatos.filter((a) => marcados.has(a.chave));
  const gerado = textoDoDespacho({ numeroDfd, achados: escolhidos, prazoReenvio: prazo || null });
  const [editado, setEditado] = useState<string | null>(null);
  const texto = editado ?? gerado;
  const [erro, setErro] = useState<string | null>(null);

  const alternar = (chave: string) => {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  };

  const copiarTexto = async () => {
    try {
      await copiar(null, texto);
      toast.success('Despacho copiado. Cole no "Devolver" do DFD no PGC.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie com Ctrl+C.');
    }
  };

  const gravar = async () => {
    setErro(null);
    if (!devolvidoEm || devolvidoEm > hoje) {
      setErro('Informe a data em que o DFD foi devolvido no PGC (hoje ou antes).');
      return;
    }
    if (prazo && prazo < devolvidoEm) {
      setErro('O prazo de reenvio não pode ser anterior à devolução.');
      return;
    }
    try {
      await registrar.mutateAsync({ uasg, numeroDfd, devolvidoEm, prazoReenvio: prazo || null, despacho: texto.trim(), achados: escolhidos.map((a) => a.chave) });
      toast.success(`DFD ${numeroDfd} registrado como devolvido.`);
      onClose();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível registrar. Tente de novo.');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!registrar.isPending}
      size="lg"
      title={`Despacho de devolução · DFD ${numeroDfd}`}
      subtitle="Copie o texto para o “Devolver” do DFD no PGC. Depois de devolver lá, registre aqui."
      testId="pca-despacho"
      footer={
        <>
          <ActionButton action="cancelar" size="sm" onClick={onClose} disabled={registrar.isPending} />
          <ActionButton action="copiar" size="sm" label="Copiar despacho" onClick={() => void copiarTexto()} data-testid="pca-despacho-copiar" />
          {podeRegistrar && (
            <ActionButton action="registrarEnvio" size="sm" label="Registrar devolução" onClick={() => void gravar()} disabled={registrar.isPending} data-testid="pca-despacho-registrar">
              {registrar.isPending ? 'Registrando...' : 'Registrar devolução'}
            </ActionButton>
          )}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {candidatos.length === 0 ? (
          <NoticeBar tone="info">Nenhum achado aberto de devolução ou alerta neste DFD. Escreva o motivo da devolução no texto.</NoticeBar>
        ) : (
          <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' }} data-testid="pca-despacho-achados">
            <legend style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.35rem' }}>Achados que entram no despacho</legend>
            {candidatos.map((a) => (
              <label key={a.chave} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.85rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={marcados.has(a.chave)} onChange={() => alternar(a.chave)} style={{ marginTop: '0.2rem' }} />
                <GravidadeBadge gravidade={a.gravidade} />
                <span>
                  <b>{ROTULO_REGRA[a.regra]}</b>
                  {a.item ? ` · item ${a.item.numeroItem} (${ROTULO_CLASSIFICACAO[a.item.classificacao]})` : ''}
                  <span style={fraco}> — {a.detalhe}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <AppDateInput label="Prazo de reenvio" value={prazo} onValueChange={setPrazo} min={devolvidoEm} hint="Entra no fim do despacho." data-testid="pca-despacho-prazo" />
          {podeRegistrar && <AppDateInput label="Devolvido no PGC em" value={devolvidoEm} onValueChange={setDevolvidoEm} max={hoje} data-testid="pca-despacho-data" />}
        </div>
        <div>
          <AppTextarea
            label="Texto do despacho"
            value={texto}
            onChange={(e) => setEditado(e.target.value)}
            rows={10}
            maxLength={5000}
            data-testid="pca-despacho-texto"
          />
          {editado !== null && editado !== gerado && (
            <AppButton size="xs" variant="link" onClick={() => setEditado(null)} data-testid="pca-despacho-refazer">Refazer o texto pelos achados marcados</AppButton>
          )}
        </div>
        {erro && <NoticeBar tone="danger" testId="pca-despacho-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
