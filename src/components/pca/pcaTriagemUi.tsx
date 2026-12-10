import React from 'react';
import { COR_DA_SITUACAO, StatusBadge } from '../../design-system';
import { ROTULO_GRAVIDADE, ROTULO_SITUACAO, type GravidadePca, type SituacaoDfdPca } from '../../utils/pcaDetector';
import { COR_GRAVIDADE, COR_SITUACAO_DFD } from './pcaTriagem';

export const SituacaoDoDfdBadge: React.FC<{ situacao: SituacaoDfdPca; prazoVencido?: boolean; reenviado?: boolean; testId?: string }> = ({ situacao, prazoVencido, reenviado, testId }) => (
  <span style={{ display: 'inline-flex', gap: '0.3rem', flexWrap: 'wrap' }} data-testid={testId}>
    <StatusBadge label={ROTULO_SITUACAO[situacao]} variant={prazoVencido ? COR_DA_SITUACAO.URGENTE : COR_SITUACAO_DFD[situacao]} size="sm" />
    {reenviado && situacao !== 'DEVOLVIDO' && <StatusBadge label="Reenviado" variant={COR_DA_SITUACAO.ANDAMENTO} size="sm" dot={false} />}
  </span>
);

export const GravidadeBadge: React.FC<{ gravidade: GravidadePca }> = ({ gravidade }) => (
  <StatusBadge label={ROTULO_GRAVIDADE[gravidade]} variant={COR_GRAVIDADE[gravidade]} size="sm" dot={false} />
);
