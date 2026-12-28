import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, NoticeBar } from '../../../design-system';
import { alterarDemanda, cgDaCoordenacao, contratacaoDoItem, dfdDoItem, enviarDemanda, impedimentosDoEnvio, numeroCompleto, podeEditar, removerItem, siglaDaUnidade, situacaoDaDemanda, valorDoItem, type Demanda, type ItemDemanda } from './demandasEstado';
import { colunasDoItem, valorOuVazio } from './colunasDoItem';
import { ItemDaDemandaModal } from './ItemDaDemandaModal';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { Bloco, Dados, Historico, SituacaoBadge, type VisaoProps } from './demandasUi';

interface Props extends VisaoProps {
  demanda: Demanda;
  editando: boolean;
  onEditar: () => void;
  onVoltar: () => void;
  onVerPedido: (num: string) => void;
}

/** Demanda aberta: consulta sempre; edição só enquanto ela está com a Coordenação. */
export const DemandaDetalhe: React.FC<Props> = ({ estado, mudar, demanda: d, editando, onEditar, onVoltar, onVerPedido }) => {
  const [incluindo, setIncluindo] = useState(false);
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const situacao = situacaoDaDemanda(estado, d);
  const total = d.itens.reduce((t, i) => t + valorDoItem(i), 0);
  const falta = impedimentosDoEnvio(estado, d);
  const muda = (dados: Parameters<typeof alterarDemanda>[2]) => mudar(alterarDemanda(estado, d.num, dados));
  const politica = (campo: keyof Demanda['politica']) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => muda({ politica: { ...d.politica, [campo]: e.target.value } });
  const cg = cgDaCoordenacao(d.dir, d.coord);
  const pf = estado.pontosFocais[d.dir];
  const dfds = [...new Set(d.itens.map((i) => dfdDoItem(estado, i.id)).filter((x) => x?.registrado).map((x) => x?.numero))];
  const contratacoes = [...new Set(d.itens.map((i) => contratacaoDoItem(estado, i.id)).filter((x) => x?.registrada).map((x) => x?.numero))];

  const itens = (
    <Bloco titulo="Itens da demanda" subtitulo={d.itens.length ? `Total estimado: ${valorOuVazio(total)}` : undefined} acoes={editando ? <ActionButton action="adicionar" size="sm" label="Adicionar item" onClick={() => setIncluindo(true)} data-testid="demandas-adicionar-item" /> : undefined}>
      <DataTable<ItemDemanda> testId="demandas-itens" data={d.itens} keyExtractor={(i) => i.id} columns={colunasDoItem(onVerPedido)} emptyMessage="Nenhum item cadastrado."
        rowActions={editando ? (i) => dfdDoItem(estado, i.id) ? <span style={texto}>Já está em DFD</span> : <ActionButton action="remover" size="sm" aria-label={`Remover ${i.pdm}`} onClick={() => mudar(removerItem(estado, d.num, i.id))} /> : undefined} />
    </Bloco>
  );

  return (
    <>
      <div style={{ ...linhaDeBotoes, justifyContent: 'space-between' }}>
        <div style={linhaDeBotoes}>
          <ActionButton action="voltar" size="sm" onClick={onVoltar} data-testid="demandas-voltar" />
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Demanda {numeroCompleto(d.num)}</h2>
          <SituacaoBadge situacao={situacao} />
        </div>
        {!editando && podeEditar(d) && <ActionButton action="editar" size="sm" label={d.situacao === 'Devolvida' ? 'Ajustar a demanda' : 'Editar'} onClick={onEditar} />}
      </div>
      {d.situacao === 'Devolvida' && <NoticeBar tone="warning" testId="demandas-ajuste"><strong>Ajuste pedido:</strong> {d.ajuste}</NoticeBar>}
      {!podeEditar(d) && <NoticeBar tone="info">A demanda não está com a Coordenação: só consulta.</NoticeBar>}

      {editando ? (
        <>
          <Bloco titulo="Enquadramento" subtitulo={`${siglaDaUnidade(d.dir)} · ${cg ? `${cg} · ` : ''}${d.coord}`}>
            <AppSelect label="A necessidade está vinculada a uma política ou programa?" value={d.porta} onChange={(e) => muda({ porta: e.target.value as Demanda['porta'] })}>
              <option value="politica">Sim, por política: descreva a política e inclua os itens dela</option>
              <option value="item">Não, por item: necessidade pontual, um ou poucos itens</option>
            </AppSelect>
            {d.porta === 'politica' && (
              <>
                <div style={gradeDeCampos}>
                  <AppInput label="Nome da política" value={d.politica.nome} onChange={politica('nome')} />
                  <AppInput label="Beneficiários" value={d.politica.beneficiarios} onChange={politica('beneficiarios')} placeholder="Quem será atendido?" />
                </div>
                <div style={gradeDeCampos}>
                  <AppTextarea label="Objetivos" rows={3} maxLength={500} value={d.politica.objetivos} onChange={politica('objetivos')} hint={`${d.politica.objetivos.length}/500`} />
                  <AppTextarea label="Resultados esperados" rows={3} maxLength={500} value={d.politica.resultados} onChange={politica('resultados')} hint={`${d.politica.resultados.length}/500`} />
                </div>
              </>
            )}
          </Bloco>
          {itens}
          <Bloco titulo="Justificativa da demanda" subtitulo="Uma só, para todos os itens.">
            <AppTextarea label="Justificativa" rows={5} maxLength={4000} value={d.justificativa} onChange={(e) => muda({ justificativa: e.target.value })} data-testid="demandas-justificativa"
              hint={`Responda: qual o problema; o interesse público e o benefício; o que acontece se não contratar${d.porta === 'item' ? '; e o alinhamento com o PPA e a Carteira de Políticas Públicas' : ''}. ${d.justificativa.length}/4000`} />
          </Bloco>
          {tentouEnviar && falta.length > 0 && (
            <NoticeBar tone="danger" testId="demandas-falta">
              <strong>Antes de enviar:</strong> {falta.join(' ')}
            </NoticeBar>
          )}
          <div style={{ ...linhaDeBotoes, justifyContent: 'flex-end' }}>
            <span style={{ ...texto, marginRight: 'auto' }}>{pf ? `Vai para o ponto focal da ${siglaDaUnidade(d.dir)}: ${pf.titular}.` : ''}</span>
            <AppButton variant="outline" onClick={onVoltar}>Deixar em rascunho</AppButton>
            <AppButton onClick={() => {
              if (falta.length) { setTentouEnviar(true); return; }
              mudar(enviarDemanda(estado, d.num));
              onVoltar();
            }} data-testid="demandas-enviar">{d.situacao === 'Devolvida' ? 'Reenviar ao ponto focal' : 'Enviar ao ponto focal'}</AppButton>
          </div>
        </>
      ) : (
        <>
          <Bloco titulo="Dados da demanda">
            <Dados pares={[
              ['Unidade requisitante', `${siglaDaUnidade(d.dir)} · ${d.coord}`],
              ['Cadastro', d.porta === 'politica' ? `Por política: ${d.politica.nome || 'a informar'}` : 'Por item'],
              ['Justificativa', d.justificativa || 'A informar'],
              ...(dfds.length ? [['DFD no PGC', dfds.join(', ')] as [string, string]] : []),
              ...(contratacoes.length ? [['Contratação', contratacoes.join(', ')] as [string, string]] : [])
            ]} />
          </Bloco>
          {itens}
          <Bloco titulo="Histórico"><Historico eventos={d.historico} /></Bloco>
        </>
      )}
      {incluindo && <ItemDaDemandaModal estado={estado} mudar={mudar} demanda={d} onClose={() => setIncluindo(false)} />}
    </>
  );
};
