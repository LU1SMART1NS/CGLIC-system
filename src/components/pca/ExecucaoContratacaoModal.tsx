import React, { useState } from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton } from '../../design-system/components/ActionButton';
import { AppButton, AppInput, AppSelect, AppTextarea, NoticeBar, StatusBadge } from '../../design-system';
import { useToast } from '../../design-system/components/Toast';
import {
  useAjustarExecucaoPca,
  useBuscarInstrumentosParaVincular,
  useDesvincularContratacaoPca,
  useVincularContratacaoPca
} from '../../hooks/usePca';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { formatCurrency } from '../../utils/format';
import { dataBR } from '../../utils/pcaDetector';
import {
  ROTULO_SITUACAO_EXECUCAO,
  SITUACOES_AJUSTAVEIS,
  rotuloDaCompra,
  type ContratacaoNaExecucao,
  type SituacaoAjustavel,
  type VinculoDaContratacao
} from '../../utils/pcaExecucao';
import type { InstrumentoParaVincular } from '../../services/pcaService';
import { COR_SITUACAO_EXECUCAO, fraco, plural, rotaDoDfd } from './pcaTriagem';

const linhaInfo: React.CSSProperties = { display: 'flex', gap: '0.5rem', fontSize: '0.85rem', flexWrap: 'wrap' };
const secao: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.45rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' };

/** Mesmos endereços de pcaInstrumentos (Ata 360 e Contrato 360). */
const rotaDoInstrumento = (tipo: 'ATA' | 'CONTRATO', numero: string | null, uasg: string | null, referencia: string) =>
  tipo === 'ATA' ? `/atas/detalhe/${encodeURIComponent(`${numero}-${uasg}`)}` : `/contratos/${encodeURIComponent(referencia)}`;
const rotuloDoInstrumento = (tipo: 'ATA' | 'CONTRATO', numero: string | null) => `${tipo === 'ATA' ? 'Ata' : 'Contrato'} ${numero ?? '?'}`;

/**
 * Uma contratação na execução (entrega 5, migration 343): a fase no PGC, a situação calculada e o motivo; o ajuste da
 * gestora (com motivo, que vai para o relatório); e as atas e contratos do sistema que executaram a contratação.
 */
export const ExecucaoContratacaoModal: React.FC<{
  item: ContratacaoNaExecucao;
  podeGravar: boolean;
  onClose: () => void;
}> = ({ item, podeGravar, onClose }) => {
  const { linha, ajuste } = item;
  const { contratacao: c, resumo } = linha;
  const toast = useToast();
  const navigate = useNavigateWithOrigin();
  const ajustar = useAjustarExecucaoPca();
  const vincular = useVincularContratacaoPca();
  const desvincular = useDesvincularContratacaoPca();
  const [situacao, setSituacao] = useState<SituacaoAjustavel | ''>(ajuste?.situacao ?? '');
  const [motivo, setMotivo] = useState(ajuste?.motivo ?? '');
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const achados = useBuscarInstrumentosParaVincular(podeGravar ? busca : '');
  const ocupado = ajustar.isPending || vincular.isPending || desvincular.isPending;

  const falhou = (e: unknown, padrao: string) => setErro(e instanceof Error && e.message ? e.message : padrao);

  const salvar = async (voltarAoCalculado = false) => {
    setErro(null);
    if (!voltarAoCalculado && !situacao) {
      setErro('Escolha a situação ou use "Voltar ao calculado".');
      return;
    }
    if (!voltarAoCalculado && motivo.trim().length < 5) {
      setErro('Escreva o motivo: ele vai para o relatório de riscos.');
      return;
    }
    try {
      await ajustar.mutateAsync({ uasg: c.uasg, numero: c.numero, situacao: voltarAoCalculado ? null : (situacao as SituacaoAjustavel), motivo: voltarAoCalculado ? null : motivo.trim() });
      toast.success(voltarAoCalculado ? `Contratação ${c.numero} voltou à situação calculada.` : `Situação da contratação ${c.numero} gravada.`);
      onClose();
    } catch (e) {
      falhou(e, 'Não foi possível gravar. Tente de novo.');
    }
  };

  const ligar = async (i: InstrumentoParaVincular) => {
    setErro(null);
    try {
      await vincular.mutateAsync({ uasg: c.uasg, numero: c.numero, tipo: i.tipo, referencia: i.referencia });
      toast.success(`${rotuloDoInstrumento(i.tipo, i.numero)} ligado à contratação ${c.numero}.`);
      setBusca('');
    } catch (e) {
      falhou(e, 'Não foi possível ligar.');
    }
  };

  const desligar = async (v: VinculoDaContratacao) => {
    setErro(null);
    try {
      await desvincular.mutateAsync(v.id);
      toast.success(`${rotuloDoInstrumento(v.tipo, v.numeroInstrumento)} desligado.`);
    } catch (e) {
      falhou(e, 'Não foi possível desfazer o vínculo.');
    }
  };

  const abrir = (rota: string) => {
    onClose();
    navigate(rota);
  };
  const ligados = new Set(item.vinculos.map((v) => `${v.tipo}:${v.referencia}`));

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!ocupado}
      size="lg"
      title={`Contratação ${c.numero}`}
      subtitle={c.titulo}
      testId="pca-execucao-janela"
      footer={
        podeGravar ? (
          <>
            {ajuste && <ActionButton action="desfazer" size="sm" label="Voltar ao calculado" onClick={() => void salvar(true)} disabled={ocupado} data-testid="pca-execucao-voltar" />}
            <ActionButton action="cancelar" size="sm" onClick={onClose} disabled={ocupado} />
            <ActionButton action="salvar" size="sm" onClick={() => void salvar()} disabled={ocupado} data-testid="pca-execucao-salvar">
              {ajustar.isPending ? 'Gravando...' : 'Salvar situação'}
            </ActionButton>
          </>
        ) : (
          <ActionButton action="fechar" size="sm" onClick={onClose} />
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }} data-testid="pca-execucao-info">
          <div style={linhaInfo}><b>Valor:</b> {formatCurrency(resumo.valorTotal)} · <b>Itens:</b> {resumo.itens} · <b>Áreas:</b> {resumo.areas.join(', ') || '—'}</div>
          <div style={linhaInfo}><b>No PGC:</b> início {dataBR(c.inicio) || '—'}, conclusão {dataBR(c.conclusao) || '—'} · <b>Situação no PGC:</b> {c.situacaoExecucao ?? 'não iniciada'}</div>
          <div style={{ ...linhaInfo, alignItems: 'center' }}>
            <b>{plural(resumo.dfds.length, 'DFD', 'DFDs')}:</b>
            {resumo.dfds.map((d) => (
              <AppButton key={d} size="xs" variant="link" onClick={() => abrir(rotaDoDfd(c.uasg, d, c.anoPca))}>{d}</AppButton>
            ))}
          </div>
        </div>

        <div style={secao} data-testid="pca-execucao-situacao">
          <div style={{ ...linhaInfo, alignItems: 'center' }}>
            <b>Situação:</b>
            <StatusBadge label={ROTULO_SITUACAO_EXECUCAO[item.situacao]} variant={COR_SITUACAO_EXECUCAO[item.situacao]} size="sm" />
            {ajuste && <span style={fraco}>ajustada por {ajuste.definidoPorNome ?? '—'}; calculada: {ROTULO_SITUACAO_EXECUCAO[item.calculada]}</span>}
          </div>
          <div style={{ fontSize: '0.85rem' }}><span style={fraco}>Pelo sistema:</span> {item.motivoCalculado}</div>
          {item.noPcaSeguinte.length > 0 && (
            <div style={{ fontSize: '0.85rem' }}><span style={fraco}>No PCA {c.anoPca + 1}:</span> itens de mesmo código na{item.noPcaSeguinte.length > 1 ? 's contratações' : ' contratação'} {item.noPcaSeguinte.join(', ')}.</div>
          )}
          {podeGravar && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(min(100%, 180px), 220px) 1fr', gap: '0.75rem', alignItems: 'start' }}>
              <AppSelect label="Ajustar a situação" value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoAjustavel | '')} data-testid="pca-execucao-ajuste">
                <option value="">Calculada pelo sistema</option>
                {SITUACOES_AJUSTAVEIS.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO_EXECUCAO[s]}</option>)}
              </AppSelect>
              <AppTextarea label="Motivo (vai para o relatório)" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={1000} data-testid="pca-execucao-motivo" />
            </div>
          )}
          {!podeGravar && ajuste && <div style={{ fontSize: '0.85rem' }}><span style={fraco}>Motivo da gestora:</span> {ajuste.motivo}</div>}
        </div>

        {item.compras.length > 0 && (
          <div style={secao} data-testid="pca-execucao-compras">
            <b style={{ fontSize: '0.9rem' }}>Compras da UASG ligadas a esta contratação</b>
            {item.compras.map((k) => (
              <div key={k.idCompra} style={{ fontSize: '0.85rem' }}>
                <b>{rotuloDaCompra(k)}</b>
                <span style={fraco}>
                  {k.publicadaEm ? ` · publicada em ${dataBR(k.publicadaEm)}` : ''}{k.existeResultado ? ' · com resultado' : ' · sem resultado ainda'}
                  {k.valorEstimado != null ? ` · ${formatCurrency(k.valorEstimado)}` : ''}
                </span>
              </div>
            ))}
            <div style={fraco}>Para mudar, use a aba Compras desta tela.</div>
          </div>
        )}

        <div style={secao} data-testid="pca-execucao-vinculos">
          <b style={{ fontSize: '0.9rem' }}>Ata ou contrato que executou a contratação</b>
          {item.vinculos.length === 0 && <div style={fraco}>Nenhum ligado. Os dados públicos não dizem qual compra executou a contratação do PCA: a gestora liga aqui.</div>}
          {item.vinculos.map((v) => (
            <div key={v.id} style={{ ...linhaInfo, alignItems: 'center' }} data-testid={`pca-execucao-vinculo-${v.id}`}>
              <AppButton size="xs" variant="link" onClick={() => abrir(rotaDoInstrumento(v.tipo, v.numeroInstrumento, v.uasgInstrumento, v.referencia))}>
                {rotuloDoInstrumento(v.tipo, v.numeroInstrumento)}
              </AppButton>
              <span style={fraco}>
                UASG {v.uasgInstrumento ?? '—'}{v.fornecedor ? ` · ${v.fornecedor}` : ''}{v.valor != null ? ` · ${formatCurrency(v.valor)}` : ''}
                {v.tipo === 'CONTRATO' && v.faturado != null ? ` · faturado ${formatCurrency(v.faturado)}` : ''}
                {v.vigenciaFim ? ` · até ${dataBR(v.vigenciaFim)}` : ''}{!v.encontrado ? ' · não está mais no sistema' : ''}
              </span>
              {podeGravar && <ActionButton action="desvincular" size="xs" onClick={() => void desligar(v)} disabled={ocupado} data-testid={`pca-execucao-desligar-${v.id}`} />}
            </div>
          ))}
          {podeGravar && (
            <>
              <AppInput label="Ligar ata ou contrato" placeholder="Número (ex.: 00012/2026) ou parte do objeto" value={busca} onChange={(e) => setBusca(e.target.value)} data-testid="pca-execucao-busca" />
              {busca.trim().length >= 3 && (
                achados.isLoading ? <div style={fraco}>Buscando...</div>
                  : achados.isError ? <div style={fraco}>Não foi possível buscar.</div>
                    : (achados.data ?? []).length === 0 ? <div style={fraco}>Nenhuma ata ou contrato com esse número ou objeto.</div>
                      : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }} data-testid="pca-execucao-achados">
                          {(achados.data ?? []).map((i) => (
                            <div key={`${i.tipo}:${i.referencia}`} style={{ ...linhaInfo, alignItems: 'center' }}>
                              <b>{rotuloDoInstrumento(i.tipo, i.numero)}</b>
                              <span style={fraco}>UASG {i.uasg}{i.fornecedor ? ` · ${i.fornecedor}` : ''}{i.vigenciaFim ? ` · até ${dataBR(i.vigenciaFim)}` : ''}{i.objeto ? ` · ${i.objeto.slice(0, 90)}` : ''}</span>
                              {ligados.has(`${i.tipo}:${i.referencia}`)
                                ? <span style={fraco}>já ligado</span>
                                : <ActionButton action="vincular" size="xs" label="Ligar" onClick={() => void ligar(i)} disabled={ocupado} data-testid={`pca-execucao-ligar-${i.tipo}-${i.referencia}`} />}
                            </div>
                          ))}
                        </div>
                      )
              )}
            </>
          )}
        </div>
        {erro && <NoticeBar tone="danger" testId="pca-execucao-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
