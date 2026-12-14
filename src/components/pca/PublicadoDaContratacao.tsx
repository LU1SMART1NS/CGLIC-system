import React from 'react';
import { StatusBadge } from '../../design-system';
import { formatCurrency } from '../../utils/format';
import {
  ROTULO_CAMPO_ALTERADO,
  ROTULO_NO_PUBLICADO,
  chaveDoItemPublicado,
  diaBR,
  valorAlterado,
  type AlteracaoDoPublicado,
  type CampoAlterado,
  type ConferenciaDaContratacao,
  type ItemPublicado
} from '../../utils/pcaPublicado';
import { COR_NO_PUBLICADO, fraco, plural } from './pcaTriagem';


const titulo: React.CSSProperties = { fontSize: '0.9rem', fontWeight: 600, margin: 0 };
const linha: React.CSSProperties = { display: 'flex', gap: '0.5rem', fontSize: '0.85rem', flexWrap: 'wrap', alignItems: 'center' };
const lista: React.CSSProperties = { margin: 0, paddingLeft: '1.1rem', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' };

const nomeDoItem = (orgao: string, n: number, itens: Map<string, ItemPublicado>) => {
  const i = itens.get(chaveDoItemPublicado(orgao, n));
  const d = i?.descricaoItem ? ` (${i.descricaoItem.length > 70 ? `${i.descricaoItem.slice(0, 70)}…` : i.descricaoItem})` : '';
  return `Item ${n}${d}`;
};

/**
 * PCA publicado na janela da contratação (entrega 4, migration 341): a conferência com o PGC, o objeto dos DFDs como
 * saiu publicado e o histórico de alterações lido pelo servidor.
 */
export const PublicadoDaContratacao: React.FC<{
  conferencia: ConferenciaDaContratacao | null;
  historico: AlteracaoDoPublicado[];
  itens: Map<string, ItemPublicado>;
  lidoEm: string | null;
}> = ({ conferencia: c, historico, itens, lidoEm }) => {
  if (!lidoEm || !c) {
    return (
      <section data-testid="pca-publicado" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        <h3 style={titulo}>PCA publicado</h3>
        <div style={fraco}>O servidor ainda não leu o PCA publicado desta UASG e ano.</div>
      </section>
    );
  }
  return (
    <section data-testid="pca-publicado" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <h3 style={titulo}>PCA publicado</h3>
      <div style={linha}>
        <StatusBadge label={ROTULO_NO_PUBLICADO[c.situacao]} variant={COR_NO_PUBLICADO[c.situacao]} size="sm" />
        {c.situacao === 'NAO_PUBLICADA' ? (
          <span>Não está no PCA publicado.</span>
        ) : (
          <span>
            Publicado: {plural(c.itensPublicados, 'item', 'itens')}, {formatCurrency(c.valorPublicado)}
            {c.publicadaEm ? ` (publicação de ${diaBR(c.publicadaEm)})` : ''}. No PGC: {plural(c.itensPgc, 'item', 'itens')}, {formatCurrency(c.valorPgc)}.
          </span>
        )}
      </div>
      {c.atualizadosDepois > 0 && (
        <div style={fraco} data-testid="pca-publicado-depois">
          {plural(c.atualizadosDepois, 'item atualizado', 'itens atualizados')} no PGC depois da publicação
          {c.ultimaAtualizacao ? ` (a última em ${diaBR(c.ultimaAtualizacao)})` : ''}. A fonte não diz o que mudou antes da primeira leitura do sistema.
        </div>
      )}
      {c.objetos.length > 0 && (
        <div data-testid="pca-publicado-objetos">
          <div style={{ ...fraco, marginBottom: '0.2rem' }}>Objeto {c.objetos.length > 1 ? 'dos DFDs' : 'do DFD'}, como saiu publicado:</div>
          <ul style={lista}>
            {c.objetos.map((o) => <li key={o.objeto}>{o.objeto}</li>)}
          </ul>
        </div>
      )}
      <div data-testid="pca-publicado-historico">
        <div style={{ ...fraco, marginBottom: '0.2rem' }}>Alterações registradas nas leituras diárias do sistema (a última em {diaBR(lidoEm)}):</div>
        {historico.length === 0 && c.sairam.length === 0 ? (
          <div style={fraco}>Nenhuma.</div>
        ) : (
          <ul style={lista}>
            {historico.map((a) => (
              <li key={a.id}>
                <b>{diaBR(a.registradoEm)}</b> · {nomeDoItem(a.orgao, a.numeroItemPncp, itens)}:{' '}
                {a.tipo === 'INCLUIDO'
                  ? 'incluído'
                  : Object.entries(a.campos ?? {}).map(([campo, par], k) => (
                    <span key={campo}>
                      {k > 0 ? '; ' : ''}
                      {ROTULO_CAMPO_ALTERADO[campo as CampoAlterado] ?? campo} {valorAlterado(campo as CampoAlterado, par?.[0])} → {valorAlterado(campo as CampoAlterado, par?.[1])}
                    </span>
                  ))}
              </li>
            ))}
            {c.sairam.map((i) => (
              <li key={`saiu-${i.orgao}-${i.numeroItemPncp}`}>
                <b>{diaBR(i.ausenteDesde)}</b> · {nomeDoItem(i.orgao, i.numeroItemPncp, itens)}: saiu do publicado
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
