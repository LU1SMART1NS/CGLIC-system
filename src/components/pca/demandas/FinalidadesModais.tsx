import React, { useState } from 'react';
import { ActionButton, AppButton, AppInput, AppTextarea, DataTable, Modal, NoticeBar } from '../../../design-system';
import { useAcaoDaTabela, useBuscaNoCatalogo, useCodigosDoPdm } from '../../../hooks/useFinalidades';
import type { CodigoDoPdm, ResultadoDoCatalogo } from '../../../services/catalogoComprasService';
import { detalharItem, incluirItemNaFinalidade, type NovoItemDaTabela } from '../../../services/finalidadesService';
import { semAcento } from './demandasEstado';
import { linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Detalhe } from './demandasUi';
import type { Finalidade, ItemDaTabela } from './finalidades';

/** A CGLIC procura no catálogo do Compras.gov e inclui um ou vários códigos na finalidade. */
export const IncluirNaFinalidadeModal: React.FC<{ finalidade: Finalidade; itens: ItemDaTabela[]; onClose: () => void }> = ({ finalidade, itens, onClose }) => {
  const incluir = useAcaoDaTabela(incluirItemNaFinalidade);
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState<ResultadoDoCatalogo | null>(null);
  const [filtro, setFiltro] = useState('');
  const [erro, setErro] = useState('');
  const { resultados, buscando, erro: erroDaBusca, tentarDeNovo } = useBuscaNoCatalogo(escolhido ? '' : busca);
  const pdm = useCodigosDoPdm(escolhido?.tipo === 'Material' ? Number(escolhido.codigo) : null);
  const aqui = new Set(finalidade.itens.map((i) => i.id));
  const jaTem = (tipo: string, codigo: string) => itens.some((i) => i.tipo === tipo && i.codigo === codigo && aqui.has(i.id));
  const q = semAcento(filtro);
  const codigos = (pdm.data?.codigos ?? []).filter((c) => !q || semAcento(`${c.codigo} ${c.caracteristicas}`).includes(q));

  const gravar = (item: NovoItemDaTabela, depois?: () => void) => {
    setErro('');
    incluir.mutate({ finalidade: finalidade.id, item }, { onSuccess: depois, onError: (e) => setErro(e.message) });
  };
  const botao = (tipo: ItemDaTabela['tipo'], codigo: string, item: () => NovoItemDaTabela) => jaTem(tipo, codigo) ? <span style={texto}>Incluído</span>
    : <AppButton size="sm" variant="outline" disabled={incluir.isPending} aria-label={`Incluir o código ${codigo}`} onClick={() => gravar(item())}>Incluir</AppButton>;

  return (
    <Modal isOpen onClose={onClose} size="xl" title="Incluir item do catálogo" subtitle={finalidade.nome} testId="demandas-incluir-janela" footer={<ActionButton action="fechar" onClick={onClose} />}>
      <div style={pilha}>
        <AppInput label="Nome do item ou código" value={busca} onChange={(e) => { setBusca(e.target.value); setEscolhido(null); setErro(''); }} placeholder="Ex.: capacete, barraca, 483232" hint="A busca é no catálogo do Compras.gov.br. Código em uso em outra finalidade também pode entrar aqui." data-testid="demandas-busca-catalogo" />
        {buscando && <p style={texto}>Procurando no catálogo…</p>}
        {erroDaBusca && <NoticeBar tone="danger">{erroDaBusca.message} <AppButton variant="link" size="sm" onClick={() => void tentarDeNovo()}>Tentar de novo</AppButton></NoticeBar>}
        {!escolhido && resultados.map((r) => (
          <div key={`${r.tipo}-${r.codigo}`} style={{ ...linhaDeBotoes, justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem' }}>
            <div style={{ minWidth: 0, flex: '1 1 260px' }}><strong>{r.nome}</strong><Detalhe>{r.tipo === 'Serviço' ? `Serviço ${r.codigo}` : `Material · PDM ${r.codigo}`}</Detalhe></div>
            {r.tipo === 'Serviço' ? botao('Serviço', r.codigo, () => ({ tipo: 'Serviço', codigo: r.codigo, codigoPdm: null, pdm: r.nome, descricao: r.nome }))
              : <AppButton size="sm" variant="outline" aria-label={`Ver os códigos de ${r.nome}, PDM ${r.codigo}`} onClick={() => { setEscolhido(r); setFiltro(/^\d{5,6}$/.test(busca.trim()) ? busca.trim() : ''); }}>Ver códigos</AppButton>}
          </div>
        ))}
        {!escolhido && !buscando && !erroDaBusca && busca.trim().length >= 3 && (
          <p style={texto}>{resultados.length ? 'Não é nenhum destes? ' : 'Nada encontrado no catálogo. '}
            <AppButton variant="link" size="sm" disabled={incluir.isPending} onClick={() => gravar({ tipo: 'Material', codigo: '', codigoPdm: null, pdm: busca.trim(), descricao: 'Sem código no catálogo' }, () => setBusca(''))}>Incluir &quot;{busca.trim()}&quot; sem código, em avaliação</AppButton>
          </p>
        )}
        {escolhido && (
          <>
            <p style={texto}><strong>{escolhido.nome}</strong> · PDM {escolhido.codigo}. <AppButton variant="link" size="sm" onClick={() => setEscolhido(null)}>Voltar aos resultados</AppButton></p>
            {pdm.isLoading && <p style={texto}>Carregando os códigos…</p>}
            {pdm.isError && <NoticeBar tone="danger">{pdm.error.message} <AppButton variant="link" size="sm" onClick={() => void pdm.refetch()}>Tentar de novo</AppButton></NoticeBar>}
            {pdm.data && (
              <>
                <AppInput label="Filtrar por código ou característica" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
                <DataTable<CodigoDoPdm> testId="demandas-codigos-do-pdm" data={codigos} keyExtractor={(c) => c.codigo} emptyMessage={pdm.data.codigos.length ? 'Nenhum código com esse filtro.' : 'Nenhum código deste item está em uso no catálogo.'} columns={[
                  { key: 'codigo', header: 'CATMAT', priority: 'primary', render: (c) => <strong>{c.codigo}</strong> },
                  { key: 'car', header: 'Características', render: (c) => c.caracteristicas || '—' }
                ]} rowActions={(c) => botao('Material', c.codigo, () => ({ tipo: 'Material', codigo: c.codigo, codigoPdm: Number(escolhido.codigo), pdm: pdm.data.nome || escolhido.nome, descricao: [pdm.data.nome || escolhido.nome, c.caracteristicas].filter(Boolean).join(', ') }))} />
                {pdm.data.suspensos > 0 && <p style={texto}>{pdm.data.suspensos === 1 ? '1 código suspenso no catálogo não aparece.' : `${pdm.data.suspensos} códigos suspensos no catálogo não aparecem.`}</p>}
              </>
            )}
          </>
        )}
        {erro && <NoticeBar tone="danger" testId="demandas-incluir-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};

/** O que ajuda a Coordenação a escolher: observação, palavras de busca e complementos. */
export const DetalharItemModal: React.FC<{ finalidade: Finalidade; item: ItemDaTabela; adaptacoes: string[]; onClose: () => void }> = ({ finalidade, item, adaptacoes, onClose }) => {
  const gravar = useAcaoDaTabela(detalharItem);
  const [observacao, setObservacao] = useState(item.observacao);
  const [palavras, setPalavras] = useState(item.palavras);
  const [complementos, setComplementos] = useState(adaptacoes.join('\n'));
  const [erro, setErro] = useState('');
  const salvar = () => gravar.mutate({ finalidade: finalidade.id, item: item.id, observacao, palavras, adaptacoes: complementos.split('\n') }, { onSuccess: onClose, onError: (e) => setErro(e.message) });
  return (
    <Modal isOpen onClose={onClose} size="lg" title="Orientação do item" subtitle={`${item.pdm} · ${item.codigo || 'sem código'}`} testId="demandas-detalhar-janela"
      footer={<><ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" disabled={gravar.isPending} onClick={salvar} data-testid="demandas-detalhar-salvar" /></>}>
      <div style={pilha}>
        <AppTextarea label="Observação para a Coordenação" rows={3} maxLength={1000} value={observacao} onChange={(e) => setObservacao(e.target.value)} hint="Ex.: um código por tamanho. Vale em todas as finalidades deste item." />
        <AppInput label="Outras palavras que levam a este item" value={palavras} maxLength={500} onChange={(e) => setPalavras(e.target.value)} hint="Separe por vírgula. Ex.: caminhonete, picape." />
        <AppTextarea label={`Complementos que a Coordenação pode marcar em ${finalidade.nome}`} rows={4} value={complementos} onChange={(e) => setComplementos(e.target.value)} hint="Um por linha. Ex.: Capa extra." />
        {erro && <NoticeBar tone="danger">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
