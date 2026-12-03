import React from 'react';
import { AppButton, ConfirmDialog, EmptyState, NoticeBar, StatusBadge, useToast } from '../../../design-system';
import { useAcoesDoAditivo } from '../../../hooks/useAtaDocumentos';
import {
  contarPendencias,
  efeitosPendentes,
  pedeClassificacao,
  ROTULO_EFEITO,
  situacaoDoAjuste,
  type AjusteDoAditivo,
  type DocumentoDaAta,
  type EfeitoDoAditivo
} from '../../../services/ataDocumentosService';
import { formatDateBR } from '../../../services/temporalEngineService';
import { formatCurrency, formatNumber } from '../../../utils/format';
import { formatPncpAtaDocumentoUrl } from '../../../utils/pncpUtils';
import { ClassificarAditivoModal } from './ClassificarAditivoModal';
import { InformarPrecoAditivoModal, type ItemParaPreco } from './InformarPrecoAditivoModal';
import { InformarAjusteDoAditivoModal } from './InformarAjusteDoAditivoModal';

interface Props {
  documentos: DocumentoDaAta[];
  isLoading: boolean;
  /** Id da ata no banco (as RPCs gravam por ele); vem da leitura dos documentos. */
  ataId: string | null;
  numeroAta: string;
  uasg: string;
  numeroControlePncpAta: string;
  itens: ItemParaPreco[];
  /** Preço, quantidade e descrição já informados por aditivo (migration 328). */
  ajustes: AjusteDoAditivo[];
  /** Gestor desta ata ou coordenador (as RPCs conferem de novo). */
  podeEditar: boolean;
}

const celula: React.CSSProperties = { padding: '0.55rem 0.75rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' };
const cabecalho: React.CSSProperties = { padding: '0.55rem 0.75rem', fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--text-muted)', whiteSpace: 'nowrap', background: 'var(--bg-card-hover)', textAlign: 'left' };

const curto = (texto: string, n = 140) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);
const valorDoAjuste = (a: AjusteDoAditivo): string =>
  a.campo === 'PRECO' ? formatCurrency(a.valorNumero ?? 0) : a.campo === 'QUANTIDADE' ? formatNumber(a.valorNumero ?? 0) : curto(a.valorTexto ?? '');
const valorDaFonte = (a: AjusteDoAditivo): string => {
  if (a.campo === 'PRECO') return a.fonteNumero == null ? '' : formatCurrency(a.fonteNumero);
  if (a.campo === 'QUANTIDADE') return a.fonteNumero == null ? '' : formatNumber(a.fonteNumero);
  return a.fonteTexto ? curto(a.fonteTexto) : '';
};

function SituacaoDoDocumento({ d }: { d: DocumentoDaAta }) {
  if (d.situacao === 'A_CLASSIFICAR') return <StatusBadge label="A classificar" variant="warning" size="sm" dot={false} />;
  if (d.situacao === 'ANTERIOR_A_CARGA') return <StatusBadge label="Anterior à carga" variant="neutral" size="sm" dot={false} />;
  if (d.efeitos.length === 0) return <StatusBadge label="Não altera valor" variant="success" size="sm" dot={false} />;
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.3rem' }}>
      {d.efeitos.map((e) => {
        const tratado = d.efeitosTratados.includes(e);
        return <StatusBadge key={e} label={`${ROTULO_EFEITO[e]}${tratado ? ' · lançado' : ' · a lançar'}`} variant={tratado ? 'success' : 'danger'} size="sm" dot={false} />;
      })}
    </span>
  );
}

/**
 * Aba Aditivos da Ata 360 (migration 327): os documentos da ata no PNCP, de qualquer papel da SENASP (gerenciadora,
 * participante ou adesão). O PNCP não diz o que cada documento altera; o gestor da ata ou o coordenador classifica.
 * O preço é lançado aqui; quantitativo e descrição ficam como pendência até serem lançados (campos próprios na Fase 2).
 */
export const AtaAditivosTab: React.FC<Props> = ({ documentos, isLoading, ataId, numeroAta, uasg, numeroControlePncpAta, itens, ajustes, podeEditar }) => {
  const toast = useToast();
  const { marcarTratado, encerrarAjuste } = useAcoesDoAditivo(numeroAta, uasg);
  const [informando, setInformando] = React.useState<{ campo: 'QUANTIDADE' | 'DESCRICAO'; documento: DocumentoDaAta } | null>(null);
  const [encerrando, setEncerrando] = React.useState<AjusteDoAditivo | null>(null);
  const [classificando, setClassificando] = React.useState<DocumentoDaAta | null>(null);
  const [precificando, setPrecificando] = React.useState<DocumentoDaAta | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const pendentes = contarPendencias(documentos);

  const tratar = async (d: DocumentoDaAta, efeito: EfeitoDoAditivo) => {
    if (!ataId) return;
    setErro(null);
    try {
      await marcarTratado.mutateAsync({ ataId, sequencial: d.sequencial, efeito });
      toast.success(`${ROTULO_EFEITO[efeito]} marcado como lançado.`);
    } catch (err) {
      setErro((err as Error)?.message || 'Não foi possível marcar como lançado.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }} data-testid="ata-aditivos">
      <NoticeBar tone={pendentes > 0 ? 'warning' : 'info'} testId="ata-aditivos-resumo">
        {pendentes > 0
          ? `${pendentes} ${pendentes === 1 ? 'documento pede' : 'documentos pedem'} ação. O PNCP não diz o que cada documento altera: leia o aditivo e classifique.`
          : 'Todo documento novo da ata no PNCP aparece aqui. O PNCP não diz o que cada um altera: o gestor da ata ou o coordenador classifica.'}
      </NoticeBar>
      {erro && <NoticeBar tone="danger" testId="ata-aditivos-erro">{erro}</NoticeBar>}

      {isLoading ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Carregando os documentos…</div>
      ) : documentos.length === 0 ? (
        <EmptyState title="Nenhum aditivo no PNCP" description="Esta ata só tem a própria ata publicada, ou o servidor ainda não conferiu os documentos dela (a conferência roda de 3 em 3 horas)." />
      ) : (
        <div className="table-scroll">
          <table className="ds-table" style={{ minWidth: 720 }} data-testid="ata-aditivos-tabela">
            <thead>
              <tr>
                <th style={cabecalho}>Documento</th>
                <th style={cabecalho}>Publicado</th>
                <th style={cabecalho}>Situação</th>
                {podeEditar && <th style={cabecalho}>Ação</th>}
              </tr>
            </thead>
            <tbody>
              {documentos.map((d) => {
                const url = formatPncpAtaDocumentoUrl(numeroControlePncpAta, d.sequencial);
                const pendente = efeitosPendentes(d);
                return (
                  <tr key={d.sequencial} data-testid={`ata-aditivo-${d.sequencial}`}>
                    <td style={celula}>
                      <div style={{ fontWeight: 600 }}>
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            {d.titulo || `Documento ${d.sequencial}`}
                          </a>
                        ) : (
                          d.titulo || `Documento ${d.sequencial}`
                        )}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Documento {d.sequencial}
                        {d.situacao === 'CLASSIFICADO' && d.origem === 'AUTOMATICA' ? ' · classificado pelo reajuste da ata' : ''}
                        {d.situacao === 'CLASSIFICADO' && d.origem === 'GESTOR' && d.classificadoPorNome ? ` · classificado por ${d.classificadoPorNome}` : ''}
                        {d.observacao ? ` · ${d.observacao}` : ''}
                      </div>
                    </td>
                    <td style={{ ...celula, whiteSpace: 'nowrap' }}>{d.publicadoEm ? formatDateBR(d.publicadoEm) : '—'}</td>
                    <td style={celula}>
                      <SituacaoDoDocumento d={d} />
                    </td>
                    {podeEditar && (
                      <td style={celula}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <AppButton size="sm" variant={pedeClassificacao(d) ? 'primary' : 'outline'} onClick={() => setClassificando(d)} data-testid={`ata-aditivo-classificar-${d.sequencial}`}>
                            {d.situacao === 'CLASSIFICADO' ? 'Reclassificar' : 'Classificar'}
                          </AppButton>
                          {pendente.includes('PRECO') && (
                            <AppButton size="sm" variant="primary" onClick={() => setPrecificando(d)} data-testid={`ata-aditivo-preco-${d.sequencial}`}>
                              Informar preços
                            </AppButton>
                          )}
                          {pendente
                            .filter((e): e is 'QUANTIDADE' | 'DESCRICAO' => e !== 'PRECO')
                            .map((e) => (
                              <React.Fragment key={e}>
                                <AppButton size="sm" variant="primary" onClick={() => setInformando({ campo: e, documento: d })} data-testid={`ata-aditivo-informar-${d.sequencial}-${e}`}>
                                  {e === 'QUANTIDADE' ? 'Informar quantidades' : 'Informar descrições'}
                                </AppButton>
                                <AppButton size="sm" variant="outline" onClick={() => tratar(d, e)} disabled={marcarTratado.isPending} title="Use quando o efeito já foi lançado por outro meio ou não se aplica à SENASP" data-testid={`ata-aditivo-tratar-${d.sequencial}-${e}`}>
                                  {ROTULO_EFEITO[e]}: já lançado
                                </AppButton>
                              </React.Fragment>
                            ))}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ajustes.length > 0 && (
        <section data-testid="ata-aditivos-ajustes" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div>
            <div style={{ fontWeight: 700 }}>Ajustes informados pelos aditivos</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Valem no lugar do que o Compras.gov.br manda. Quando a fonte passar a trazer o mesmo valor, o Início avisa e você encerra o ajuste.
            </div>
          </div>
          <div className="table-scroll">
            <table className="ds-table" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th style={cabecalho}>Item</th>
                  <th style={cabecalho}>Campo</th>
                  <th style={cabecalho}>Valor informado</th>
                  <th style={cabecalho}>Fonte</th>
                  {podeEditar && <th style={cabecalho}>Ação</th>}
                </tr>
              </thead>
              <tbody>
                {ajustes.map((a) => {
                  const situacao = situacaoDoAjuste(a);
                  return (
                    <tr key={`${a.numeroItem}-${a.campo}`} data-testid={`ata-ajuste-${Number(a.numeroItem)}-${a.campo}`}>
                      <td style={celula}>
                        {Number(a.numeroItem)}
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>documento {a.documentoSequencial}{a.informadoPorNome ? ` · ${a.informadoPorNome}` : ''}</div>
                      </td>
                      <td style={celula}>{ROTULO_EFEITO[a.campo]}</td>
                      <td style={{ ...celula, maxWidth: 360 }}>{valorDoAjuste(a)}</td>
                      <td style={celula}>
                        {situacao === 'ALCANCOU' && <StatusBadge label="A fonte alcançou o valor" variant="success" size="sm" dot={false} />}
                        {situacao === 'DIFERENTE' && (
                          <span title={`A fonte trouxe ${valorDaFonte(a)}`}>
                            <StatusBadge label="Fonte com outro valor" variant="warning" size="sm" dot={false} />
                          </span>
                        )}
                        {situacao === 'AGUARDANDO' && <StatusBadge label="Aguardando a fonte" variant="neutral" size="sm" dot={false} />}
                      </td>
                      {podeEditar && (
                        <td style={celula}>
                          <AppButton size="sm" variant={situacao === 'AGUARDANDO' ? 'outline' : 'primary'} onClick={() => setEncerrando(a)} data-testid={`ata-ajuste-encerrar-${Number(a.numeroItem)}-${a.campo}`}>
                            Encerrar ajuste
                          </AppButton>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmDialog
        isOpen={encerrando !== null}
        title="Encerrar o ajuste do aditivo"
        confirmLabel="Encerrar ajuste"
        isLoading={encerrarAjuste.isPending}
        message={
          encerrando ? (
            <>
              O item {Number(encerrando.numeroItem)} ({ROTULO_EFEITO[encerrando.campo].toLowerCase()}) volta a usar o valor do Compras.gov.br
              {valorDaFonte(encerrando) ? `, hoje ${valorDaFonte(encerrando)}` : ''}. {situacaoDoAjuste(encerrando) === 'DIFERENTE' ? 'A fonte está com um valor diferente do informado pelo aditivo: confira o documento antes de encerrar.' : ''}
            </>
          ) : null
        }
        onCancel={() => setEncerrando(null)}
        onConfirm={async () => {
          if (!encerrando || !ataId) return;
          setErro(null);
          try {
            await encerrarAjuste.mutateAsync({ ataId, numeroItem: encerrando.numeroItem, campo: encerrando.campo });
            toast.success('Ajuste encerrado. O item usa o valor da fonte.');
            setEncerrando(null);
          } catch (err) {
            setEncerrando(null);
            setErro((err as Error)?.message || 'Não foi possível encerrar o ajuste.');
          }
        }}
      />

      <InformarAjusteDoAditivoModal
        campo={informando?.campo ?? 'QUANTIDADE'}
        aberto={informando !== null}
        ataId={ataId}
        numeroAta={numeroAta}
        uasg={uasg}
        documento={informando?.documento ?? null}
        itens={itens}
        onFechar={() => setInformando(null)}
      />
      <ClassificarAditivoModal aberto={classificando !== null} ataId={ataId} numeroAta={numeroAta} uasg={uasg} documento={classificando} onFechar={() => setClassificando(null)} />
      <InformarPrecoAditivoModal aberto={precificando !== null} ataId={ataId} numeroAta={numeroAta} uasg={uasg} documento={precificando} itens={itens} onFechar={() => setPrecificando(null)} />
    </div>
  );
};
