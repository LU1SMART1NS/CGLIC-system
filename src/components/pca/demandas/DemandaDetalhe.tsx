import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppSelect, AppTextarea, DataTable, NoticeBar, useConfirmDialog, useToast } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { enviarDemanda, excluirDemanda, removerItem, salvarDemanda, type DemandaDaColeta, type TextoDaDemanda } from '../../../services/demandasColetaService';
import { BeneficiariosDaDemanda } from './BeneficiariosDaDemanda';
import { podeEditar } from './coleta';
import { colunasDoItem } from './colunasDoItem';
import { numeroCompleto, siglaDaUnidade, situacaoDaDemanda, type Demanda, type ItemDemanda } from './demandasEstado';
import { ItemDaDemandaModal } from './ItemDaDemandaModal';
import { gradeDeCampos, linhaDeBotoes, texto } from './demandasEstilos';
import { Bloco, Dados, HistoricoDaDemanda, SituacaoBadge } from './demandasUi';
import { TotalDaDemanda } from './TotalDaDemanda';

interface Props {
  demanda: DemandaDaColeta;
  coletaAberta: boolean;
  /** Quem recebe na unidade requisitante; nulo quando ela ainda não tem ninguém. */
  pontoFocal: string | null;
  editando: boolean;
  onEditar: () => void;
  onVoltar: () => void;
  onVerPedido: (num: string) => void;
}

const textoDe = (d: DemandaDaColeta): TextoDaDemanda => ({ porta: d.porta, politica: d.politica, justificativa: d.justificativa });
const iguais = (a: TextoDaDemanda, b: TextoDaDemanda) => a.porta === b.porta && a.justificativa === b.justificativa
  && (['nome', 'beneficiarios', 'objetivos', 'resultados'] as const).every((c) => a.politica[c] === b.politica[c]);

/** Demanda aberta: consulta sempre; edição só enquanto ela está com a unidade e no prazo. O texto grava em Salvar; os itens, na hora. */
export const DemandaDetalhe: React.FC<Props> = ({ demanda: d, coletaAberta, pontoFocal, editando, onEditar, onVoltar, onVerPedido }) => {
  const toast = useToast();
  const confirm = useConfirmDialog();
  const salvar = useAcaoDaColeta(salvarDemanda);
  const enviar = useAcaoDaColeta(enviarDemanda);
  const excluir = useAcaoDaColeta(excluirDemanda);
  const remover = useAcaoDaColeta(removerItem);
  const [form, setForm] = useState(() => textoDe(d));
  const [base, setBase] = useState(() => ({ versao: d.versao, texto: textoDe(d) }));
  const [incluindo, setIncluindo] = useState(false);
  const [ajustando, setAjustando] = useState<ItemDemanda | null>(null);
  const [erro, setErro] = useState('');

  const mudou = !iguais(form, base.texto);
  // Uma colega gravou: sem nada escrito aqui, a tela passa a mostrar o texto novo; com algo escrito, o banco recusa e avisa.
  if (d.versao > base.versao && !mudou) {
    setBase({ versao: d.versao, texto: textoDe(d) });
    setForm(textoDe(d));
  }
  const ocupado = salvar.isPending || enviar.isPending || excluir.isPending || remover.isPending;
  const politica = (campo: keyof Demanda['politica']) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, politica: { ...form.politica, [campo]: e.target.value } });

  const gravarTexto = async () => {
    if (!mudou) return;
    const versao = await salvar.mutateAsync({ id: d.id, versao: base.versao, texto: form });
    setBase({ versao, texto: form });
  };
  const tentar = async (acao: () => Promise<void>) => {
    setErro('');
    try { await acao(); } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gravar.'); }
  };
  const aoSalvar = () => tentar(async () => { await gravarTexto(); toast.success('Demanda salva.'); });
  const aoEnviar = () => tentar(async () => {
    await gravarTexto();
    await enviar.mutateAsync(d.id);
    toast.success(`Demanda ${d.num} enviada ao Requisitante.`);
    onVoltar();
  });
  const aoExcluir = async () => {
    if (!(await confirm({ title: 'Excluir a demanda?', message: `A demanda ${d.num} e os itens dela são apagados para toda a unidade. Os pedidos à CGLIC sem resposta são cancelados.`, confirmLabel: 'Excluir', tone: 'danger' }))) return;
    await tentar(async () => { await excluir.mutateAsync(d.id); toast.success(`Demanda ${d.num} excluída.`); onVoltar(); });
  };
  const aoRemover = async (i: ItemDemanda) => {
    const cancela = i.pedidoSituacao === 'Pendente' ? ` O pedido ${i.pedido} à CGLIC é cancelado.` : '';
    if (!(await confirm({ title: 'Remover o item?', message: `${i.pdm} sai da demanda.${cancela}`, confirmLabel: 'Remover', tone: 'danger' }))) return;
    await tentar(() => remover.mutateAsync(i.id));
  };
  const sair = async (ir: () => void) => {
    if (editando && mudou && !(await confirm({ title: 'Sair sem salvar?', message: 'O que você escreveu no enquadramento ou na justificativa ainda não foi salvo.', confirmLabel: 'Sair sem salvar' }))) return;
    ir();
  };

  const itens = (
    <Bloco titulo="Itens da demanda" acoes={editando ? <ActionButton action="adicionar" size="sm" label="Adicionar item" onClick={() => setIncluindo(true)} data-testid="demandas-adicionar-item" /> : undefined}>
      <DataTable<ItemDemanda> testId="demandas-itens" data={d.itens} keyExtractor={(i) => i.id} columns={colunasDoItem((num) => void sair(() => onVerPedido(num)))} emptyMessage="Nenhum item cadastrado."
        rowActions={editando ? (i) => !i.dfd && (
          <div style={{ ...linhaDeBotoes, flexWrap: 'nowrap' }}>
            <ActionButton action="editar" size="sm" aria-label={`Editar ${i.pdm}`} disabled={ocupado} onClick={() => setAjustando(i)} />
            <ActionButton action="remover" size="sm" aria-label={`Remover ${i.pdm}`} disabled={ocupado} onClick={() => void aoRemover(i)} />
          </div>
        ) : undefined} />
      <TotalDaDemanda itens={d.itens} />
      <BeneficiariosDaDemanda itens={d.itens} />
    </Bloco>
  );

  return (
    <>
      <div style={{ ...linhaDeBotoes, justifyContent: 'space-between' }}>
        <div style={linhaDeBotoes}>
          <ActionButton action="voltar" size="sm" onClick={() => void sair(onVoltar)} data-testid="demandas-voltar" />
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Demanda {numeroCompleto(d.num)}</h2>
          <SituacaoBadge situacao={situacaoDaDemanda(d)} />
        </div>
        {!editando && podeEditar(d, coletaAberta) && <ActionButton action="editar" size="sm" label={d.situacao === 'Devolvida' ? 'Ajustar a demanda' : 'Editar'} onClick={onEditar} />}
      </div>
      {d.situacao === 'Devolvida' && <NoticeBar tone="warning" testId="demandas-ajuste"><strong>Ajuste pedido:</strong> {d.ajuste}</NoticeBar>}
      {editando && d.itens.some((i) => i.dfd) && <NoticeBar tone="info" testId="demandas-itens-em-dfd">O item que já está em DFD não muda aqui. Se ele precisar de ajuste, peça ao Requisitante para retirá-lo do DFD.</NoticeBar>}
      {!podeEditar(d, coletaAberta) && <NoticeBar tone="info">{d.situacao === 'Rascunho' ? 'A coleta está fechada: só consulta.' : 'A demanda não está com a unidade: só consulta.'}</NoticeBar>}

      {editando ? (
        <>
          <Bloco titulo="Enquadramento" subtitulo={`${siglaDaUnidade(d.dir)} · ${d.coord}`}>
            <AppSelect label="A necessidade está vinculada a uma política ou programa?" value={form.porta} onChange={(e) => setForm({ ...form, porta: e.target.value as Demanda['porta'] })} data-testid="demandas-porta">
              <option value="politica">Sim, por política: descreva a política e inclua os itens dela</option>
              <option value="item">Não, por item: necessidade pontual, um ou poucos itens</option>
            </AppSelect>
            {form.porta === 'politica' && (
              <>
                <div style={gradeDeCampos}>
                  <AppInput label="Nome da política" maxLength={300} value={form.politica.nome} onChange={politica('nome')} />
                  <AppInput label="Público beneficiado" maxLength={500} value={form.politica.beneficiarios} onChange={politica('beneficiarios')} placeholder="Quem a política atende?" hint="Os órgãos que recebem os itens são informados em cada item." />
                </div>
                <div style={gradeDeCampos}>
                  <AppTextarea label="Objetivos" rows={3} maxLength={500} value={form.politica.objetivos} onChange={politica('objetivos')} hint={`${form.politica.objetivos.length}/500`} />
                  <AppTextarea label="Resultados esperados" rows={3} maxLength={500} value={form.politica.resultados} onChange={politica('resultados')} hint={`${form.politica.resultados.length}/500`} />
                </div>
              </>
            )}
          </Bloco>
          {itens}
          <Bloco titulo="Justificativa da demanda" subtitulo="Uma só, para todos os itens.">
            <AppTextarea label="Justificativa" rows={5} maxLength={4000} value={form.justificativa} onChange={(e) => setForm({ ...form, justificativa: e.target.value })} data-testid="demandas-justificativa"
              hint={`Responda: qual o problema; o interesse público e o benefício; o que acontece se não contratar${form.porta === 'item' ? '; e o alinhamento com o PPA e a Carteira de Políticas Públicas' : ''}. ${form.justificativa.length}/4000`} />
          </Bloco>
          {erro && <NoticeBar tone="danger" testId="demandas-erro">{erro}</NoticeBar>}
          <div style={{ ...linhaDeBotoes, justifyContent: 'flex-end' }}>
            <span style={{ ...texto, marginRight: 'auto' }}>{mudou ? 'Há mudanças ainda não salvas. ' : ''}{pontoFocal ? `Vai para ${siglaDaUnidade(d.dir)}, com: ${pontoFocal}.` : ''}</span>
            {d.situacao === 'Rascunho' && <ActionButton action="excluir" label="Excluir demanda" disabled={ocupado} onClick={() => void aoExcluir()} data-testid="demandas-excluir" />}
            <ActionButton action="salvar" label={d.situacao === 'Rascunho' ? 'Salvar rascunho' : 'Salvar'} disabled={ocupado || !mudou} onClick={() => void aoSalvar()} data-testid="demandas-salvar" />
            <AppButton disabled={ocupado} onClick={() => void aoEnviar()} data-testid="demandas-enviar">{d.situacao === 'Devolvida' ? 'Reenviar ao Requisitante' : 'Enviar ao Requisitante'}</AppButton>
          </div>
        </>
      ) : (
        <>
          <Bloco titulo="Dados da demanda">
            <Dados pares={[
              ['Unidade', d.coord],
              ['Unidade requisitante', siglaDaUnidade(d.dir)],
              ['Cadastro', d.porta === 'politica' ? `Por política: ${d.politica.nome || 'a informar'}` : 'Por item'],
              ['Justificativa', d.justificativa || 'A informar']
            ]} />
          </Bloco>
          {itens}
          <HistoricoDaDemanda id={d.id} />
        </>
      )}
      {incluindo && <ItemDaDemandaModal demanda={d} onClose={() => setIncluindo(false)} />}
      {ajustando && <ItemDaDemandaModal demanda={d} item={ajustando} onClose={() => setAjustando(null)} />}
    </>
  );
};
