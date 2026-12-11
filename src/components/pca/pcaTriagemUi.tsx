import React from 'react';
import { Link } from 'react-router-dom';
import { COR_DA_SITUACAO, StatusBadge } from '../../design-system';
import { ROTULO_GRAVIDADE, ROTULO_SITUACAO, dataBR, type GravidadePca, type SituacaoDfdPca } from '../../utils/pcaDetector';
import type { InstrumentoPca } from '../../utils/pcaInstrumentos';
import { COR_GRAVIDADE, COR_SITUACAO_DFD, fraco } from './pcaTriagem';

export const SituacaoDoDfdBadge: React.FC<{ situacao: SituacaoDfdPca; prazoVencido?: boolean; reenviado?: boolean; testId?: string }> = ({ situacao, prazoVencido, reenviado, testId }) => (
  <span style={{ display: 'inline-flex', gap: '0.3rem', flexWrap: 'wrap' }} data-testid={testId}>
    <StatusBadge label={ROTULO_SITUACAO[situacao]} variant={prazoVencido ? COR_DA_SITUACAO.URGENTE : COR_SITUACAO_DFD[situacao]} size="sm" />
    {reenviado && situacao !== 'DEVOLVIDO' && <StatusBadge label="Reenviado" variant={COR_DA_SITUACAO.ANDAMENTO} size="sm" dot={false} />}
  </span>
);

export const GravidadeBadge: React.FC<{ gravidade: GravidadePca }> = ({ gravidade }) => (
  <StatusBadge label={ROTULO_GRAVIDADE[gravidade]} variant={COR_GRAVIDADE[gravidade]} size="sm" dot={false} />
);

/**
 * Atas e contratos vigentes no ano do PCA (entrega 2b), com o link para a Ata 360 (ou o item da ata) e o Contrato 360.
 * O clique no link não abre a linha da tabela. `max`: quantos mostrar antes de "e mais N".
 */
export const InstrumentosDoPca: React.FC<{ instrumentos: InstrumentoPca[]; max?: number; mostrarItens?: boolean; testId?: string }> = ({ instrumentos, max, mostrarItens, testId }) => {
  if (instrumentos.length === 0) return <span style={fraco} data-testid={testId}>—</span>;
  const vistos = max ? instrumentos.slice(0, max) : instrumentos;
  const resto = instrumentos.length - vistos.length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }} data-testid={testId}>
      {vistos.map((i) => (
        <div key={i.chave} style={{ fontSize: '0.85rem', lineHeight: 1.3 }}>
          <Link to={i.rota} onClick={(e) => e.stopPropagation()} style={{ color: 'var(--primary)', fontWeight: 700 }} data-testid={`pca-instrumento-${i.tipo.toLowerCase()}`}>
            {i.rotulo}
          </Link>
          <span style={fraco}>
            {' '}· UASG {i.uasg}
            {i.vigenciaFim ? ` · até ${dataBR(i.vigenciaFim)}` : ''}
            {i.parecido ? ' · item parecido (mesmo PDM)' : ''}
            {mostrarItens && i.itens.length ? ` · ${i.itens.join(', ')}` : ''}
          </span>
        </div>
      ))}
      {resto > 0 && <span style={fraco}>e mais {resto}</span>}
    </div>
  );
};
