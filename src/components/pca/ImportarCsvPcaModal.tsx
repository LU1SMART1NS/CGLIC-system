import React from 'react';
import { ActionButton, AppButton, Modal, NoticeBar, StatusBadge, useToast } from '../../design-system';
import { useImportarCargaPca } from '../../hooks/usePca';
import type { ResultadoDaCargaPca } from '../../services/pcaService';
import { decodificarCsv, lerCsvPca, type CargaPca } from '../../utils/pcaCsv';
import { UASGS_CGLIC } from '../../config/unidadesGestoras';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Importa o CSV do PCA exportado do PGC (migration 333): lê o arquivo no navegador, pede a prévia ao banco (nada é
 * gravado) e só grava quando a pessoa confirma. A carga substitui o PCA daquela UASG e ano.
 */
export const ImportarCsvPcaModal: React.FC<{ onFechar: () => void }> = ({ onFechar }) => {
  const toast = useToast();
  const importar = useImportarCargaPca();
  const entrada = React.useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = React.useState(false);
  const [arquivo, setArquivo] = React.useState<string | null>(null);
  const [carga, setCarga] = React.useState<CargaPca | null>(null);
  const [previa, setPrevia] = React.useState<ResultadoDaCargaPca | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [verRejeitadas, setVerRejeitadas] = React.useState(false);

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setErro(null); setCarga(null); setPrevia(null); setLendo(true);
    try {
      const lida = lerCsvPca(decodificarCsv(new Uint8Array(await f.arrayBuffer())));
      if (!UASGS_CGLIC.includes(lida.uasg)) throw new Error(`O arquivo é da UASG ${lida.uasg}, que não é da CGLIC.`);
      setArquivo(f.name);
      setCarga(lida);
      setPrevia(await importar.mutateAsync({ carga: lida, arquivo: f.name, aplicar: false }));
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível ler o arquivo.');
    } finally {
      setLendo(false);
      if (entrada.current) entrada.current.value = '';
    }
  };

  const gravar = async () => {
    if (!carga) return;
    setErro(null);
    try {
      const r = await importar.mutateAsync({ carga, arquivo, aplicar: true });
      const mudou = r.incluidos + r.alterados + r.excluidos;
      toast.success(mudou === 0
        ? `PCA ${carga.anoPca} da UASG ${carga.uasg} conferido: nada mudou.`
        : `PCA ${carga.anoPca} da UASG ${carga.uasg} gravado: ${r.incluidos} incluídos, ${r.alterados} alterados, ${r.excluidos} excluídos.`);
      onFechar();
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível gravar a carga.');
    }
  };

  const ocupado = lendo || importar.isPending;
  // A carga substitui o PCA inteiro: uma linha que não pôde ser lida sairia daqui como "excluída" sem ter saído do PGC.
  const comRejeitadas = Boolean(carga && carga.rejeitadas.length > 0);
  const mudancas = previa ? previa.incluidos + previa.alterados + previa.excluidos : 0;

  return (
    <Modal
      isOpen
      onClose={onFechar}
      dismissible={!importar.isPending}
      size="lg"
      title="Importar o PCA do PGC"
      subtitle="CSV gerado em Exportar PCA"
      testId="importar-csv-pca"
      footer={<>
        <ActionButton action="cancelar" onClick={onFechar} disabled={importar.isPending} />
        <AppButton variant="primary" onClick={gravar} disabled={!previa || ocupado || comRejeitadas} data-testid="importar-csv-pca-gravar">
          {importar.isPending && previa ? 'Gravando…' : 'Gravar'}
        </AppButton>
      </>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.85rem' }}>
        <div style={{ color: 'var(--text-secondary)' }}>
          No PGC, abra o PCA da UASG e use <b>Exportar PCA</b>. O arquivo é lido aqui e comparado com o que já está
          gravado; nada muda até você clicar em Gravar. A carga substitui todo o PCA daquela UASG e ano.
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input ref={entrada} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
            onChange={(e) => void escolher(e.target.files?.[0])} data-testid="importar-csv-pca-arquivo" />
          <AppButton variant="outline" onClick={() => entrada.current?.click()} disabled={ocupado} data-testid="importar-csv-pca-escolher">
            {lendo ? 'Lendo o arquivo…' : carga ? 'Escolher outro arquivo' : 'Escolher o CSV'}
          </AppButton>
          {carga && <span data-testid="importar-csv-pca-arquivo-lido">{arquivo} · PCA {carga.anoPca} · UASG {carga.uasg}</span>}
        </div>

        {erro && <NoticeBar tone="danger" testId="importar-csv-pca-erro">{erro}</NoticeBar>}

        {carga && carga.rejeitadas.length > 0 && (
          <NoticeBar tone="danger" testId="importar-csv-pca-rejeitadas"
            action={<AppButton variant="ghost" size="xs" onClick={() => setVerRejeitadas((v) => !v)}>{verRejeitadas ? 'Ocultar' : 'Ver linhas'}</AppButton>}>
            {plural(carga.rejeitadas.length, 'linha não pôde ser lida', 'linhas não puderam ser lidas')}. A carga substitui
            todo o PCA, e esses itens sairiam daqui sem ter saído do PGC: exporte o CSV de novo no PGC. Se o erro
            continuar, o formato do arquivo mudou e a leitura precisa ser ajustada.
          </NoticeBar>
        )}
        {verRejeitadas && carga && (
          <ul style={{ margin: 0, paddingLeft: '1.25rem', maxHeight: '20vh', overflow: 'auto' }}>
            {carga.rejeitadas.map((r) => <li key={r.linha}>Linha {r.linha}: {r.motivo}</li>)}
          </ul>
        )}

        {previa && carga && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }} data-testid="importar-csv-pca-previa">
            <div>
              {plural(previa.itens, 'item', 'itens')} de {plural(previa.dfds, 'DFD', 'DFDs')}, em {plural(previa.contratacoes, 'contratação', 'contratações')}.
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }} data-testid="importar-csv-pca-mudancas">
              {previa.primeiraCarga
                ? <><StatusBadge label="Primeira carga" variant="info" size="sm" dot={false} /> Primeira carga do PCA {carga.anoPca} desta UASG: tudo entra como novo.</>
                : mudancas === 0
                  ? <><StatusBadge label="Sem diferença" variant="success" size="sm" dot={false} /> O arquivo é igual ao que já está gravado.</>
                  : <>
                      <StatusBadge label={`${previa.incluidos} incluídos`} variant="success" size="sm" dot={false} />
                      <StatusBadge label={`${previa.alterados} alterados`} variant="warning" size="sm" dot={false} />
                      <StatusBadge label={`${previa.excluidos} excluídos`} variant="danger" size="sm" dot={false} />
                    </>}
            </div>
            {carga.itens.length > 0 && carga.contratacoes.length === 0 && (
              <NoticeBar tone="warning" testId="importar-csv-pca-sem-contratacao">
                Nenhum item do arquivo está em contratação. Isso só é esperado antes da consolidação; se o PCA já tem
                contratações no PGC, exporte o CSV de novo e importe sem abrir o arquivo numa planilha.
              </NoticeBar>
            )}
            {!previa.primeiraCarga && previa.dfdsAlterados.length > 0 && (
              <div data-testid="importar-csv-pca-dfds-alterados">
                DFDs com mudança: {previa.dfdsAlterados.join(', ')}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
