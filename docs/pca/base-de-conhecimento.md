# Base de conhecimento do módulo PCA

Regras, dados e fontes que o módulo PCA vai usar, reunidos em 10/12/2026. O manual para as áreas está em [manual-pca-senasp.md](manual-pca-senasp.md); este documento é a versão para quem vai construir o módulo.

Cada regra traz a sua base: o dispositivo legal, a tela do PGC ([fontes/pgc-telas.md](fontes/pgc-telas.md)) ou a medição feita nos dados. Nada aqui altera o banco ou o código.

## 1. Ciclo e prazos

| Marco | Data | Base | Uso no módulo |
|---|---|---|---|
| Formalização dos DFDs | até 1º/4 do ano de elaboração | Decreto 10.947, art. 10 | Fim da janela de devolução e reenvio |
| Consolidação | até 30/4 | art. 11, § 3º | Prazo da fase de consolidação |
| Aprovação | até 15/5 | art. 12 | Prazo da fase de aprovação |
| Link do PCA no sítio | 15 dias após cada aprovação, revisão ou alteração | art. 14, par. único | Alerta |
| 1ª revisão | 15/9 a 15/11 | art. 15, I | Janela de revisão |
| 2ª revisão | 15 dias após a publicação da LOA | art. 15, II | Janela de revisão; data da LOA informada a cada ano |
| Relatório de riscos | a partir de julho do ano de execução, no mínimo bimestral, ao menos em julho, setembro e novembro | art. 19, § 1º | Lembrete e geração do relatório |
| Não realizadas | fim do ano de execução | art. 19, § 3º | Lista de contratações a justificar e reprojetar |

O calendário interno do manual (envio interno até 28/2, devolução de 1º a 20/3, reenvio até 1º/4) cabe dentro desses limites e deve ser parametrizável por ciclo. UASG do PCA: 200331.

**Regra do PGC:** a data pretendida de conclusão define o PCA do DFD. Ano corrente: PCA em execução. Ano seguinte: PCA em elaboração (pgc-telas, seção 6).

## 2. Atores e perfis

| Papel (Decreto, art. 2º) | Perfil no PGC | Na SENASP |
|---|---|---|
| Requisitante | PAC-REQUI (área requisitante) | Diretorias da SENASP |
| Área técnica | PAC-TIC para TIC; nos demais casos, a própria área | A própria área; TIC passa antes pela CGLIC (2025-3118) |
| Setor de contratações | PAC-UNCOMP (unidade de compras): analisa, devolve e aprova itens | CGLIC |
| Autoridade competente | PAC-AUTOR: aprova, reprova e devolve; PCA-AUTORG faz o mesmo para várias UASGs | Direção da DGFNSP |
| Execução da contratação | Divulga1 no Novo Divulgação de Compras (incorporou o antigo PCA-EXEC) | CGLIC |

Os nomes dos perfis vêm das perguntas frequentes do PGC e do material "Tira dúvidas PCA" (Compras.gov.br/SP, 08/04/2025); o manual da Saúde usa PCA-REQUI, PCA-UNCOMP e PCA-AUTOR. Um usuário tem um só perfil por UASG, e a tramitação ocorre só dentro da mesma UASG.

**Visibilidade:** o rascunho do DFD fica com quem o criou e com os editores indicados. A CGLIC só vê o DFD depois do envio. O módulo não tem acesso a rascunhos.

**Usuária do módulo:** a responsável pelo setor de contratações na CGLIC. Perfil próprio a criar no sistema ("gestor de PCA") ou permissão do Coordenador: a definir.

## 3. Situações

### 3.1 DFD no PGC

```
Rascunho ──Enviar DFD──► Aguardando análise ──Devolver (com despacho)──► Devolvido
```

As telas oficiais não mostram o que acontece depois de "Devolvido" (presume-se edição e reenvio), nem situações de aprovado ou consolidado (pgc-telas, seção 3).

### 3.2 Item do PCA nos dados abertos

Em todos os itens consultados do PCA 2026 e do PCA 2027 do Ministério (os 2.568 do PCA 2027 e amostras do 2026), `codigoEstadoArtefato` vale 9: os dados abertos só mostram o PCA publicado. `statusContratacaoExecucao` aparece com os valores 1, 4, 5, 10, 11 e 21 ou vazio; o significado dos códigos não está documentado.

### 3.3 Situações do módulo **[proposta]**

Para cada DFD acompanhado pelo módulo: `recebido` → `em triagem` → `devolver` → `devolvido` → `reenviado` → `apto` → `consolidado` → `publicado`. Para cada item publicado: `planejado` → `em processo` → `contratado` / `adiado` / `cancelado` / `não realizado`.

### 3.4 Contratação no PGC e no Novo Divulgação de Compras

Etapas do PGC (abas): Elaboração de DFDs → Consolidação das demandas → Formação do PCA → Aprovação do PCA.

- **Contratação no PGC:** Rascunho (em "Formação do PCA", aba "Em elaboração") → Aguardando aprovação → Aprovada ou Reprovada. A autoridade pode **devolver** uma contratação aprovada; ela volta à CGLIC como "Devolvida", em rascunho.
- **DFD na consolidação:** a CGLIC pode devolver o DFD com comentário e incluir acompanhamentos ("Incluir acompanhamento") enquanto ele não estiver numa contratação. Para devolver um DFD que já está numa contratação aprovada, é preciso devolver a contratação, excluir o DFD dela ("Itens incluídos" → "Excluir selecionados") e então devolvê-lo.
- **Novo DC:** a contratação aprovada aparece em "PCA *ano* – Em Execução" com as ações **Receber** e **Devolver**. Situações vistas: Aprovada, Preparação, Edição. Abas: Contratações Minhas UASG, Em Andamento, Encerradas. O botão "+ Criar" abre contratação não planejada.
- **Itens no Novo DC:** item de classe chega sem código nem quantidade ("não detalhado"), só com o valor; item de PDM chega sem quantidade; item CATMAT chega completo. No Novo DC é possível detalhar, adicionar e excluir itens a qualquer tempo. O PCA publicado não reflete esse detalhamento.

## 4. O DFD

### 4.1 Campos

| Seção do PGC | Campo | Regra | Art. 8º |
|---|---|---|---|
| 1. Informações gerais | Número do DFD | automático, `nº/ano` | – |
| | Data pretendida para a conclusão | data; define o PCA | V |
| | Área requisitante | lista cadastrada por UASG; número `UASG-seq` | VIII |
| | Descrição sucinta do objeto | texto, até 200 caracteres | II |
| | Prioridade | Baixa (padrão), Média, Alta | VI |
| | Justificativa de prioridade | texto; habilitado com prioridade Alta | – |
| 2. Justificativa da necessidade | texto rico (HTML: listas, tabelas, imagens) | | I |
| 3. Materiais e serviços | itens; colunas: nº, classe, PDM, descrição, quantidade, valor unitário, valor total | | III, IV |
| 4. Responsáveis | CPF, nome, cargo, despacho; viram editores | | VIII |
| 5. Acompanhamento | mensagens com responsável e data/hora; compartilhado entre área e CGLIC | | – |

A vinculação com outro DFD (inciso VII) não aparece nas telas oficiais lidas.

### 4.2 Níveis do item

| Nível | Grava | Pede | Sinal nos dados |
|---|---|---|---|
| Classe (material) ou grupo (serviço) | classe | só valor total | sem `Código material/serviço`, sem PDM, quantidade 1 |
| PDM | classe e PDM | só valor total | sem código do item, com PDM, quantidade 1 |
| Item CATMAT/CATSER | classe, PDM e item | unidade, quantidade (5 casas), valor unitário (4 casas) | com código |

O Decreto aceita o nível da classe (art. 8º, par. único). A regra interna (Portaria MJSP 405/2020, art. 14, I a III, e manual, seção 7.7) exige o nível do item, salvo motivo registrado.

Catálogo de material: grupo > classe > PDM > item. Catálogo de serviço: seção > divisão > grupo > classe > subclasse > item. A busca do PGC acha classe e PDM pela descrição e o item pelo código.

### 4.3 Numeração dos itens

No PGC, a numeração dos itens do DFD recomeça entre material e serviço. O DFD 121/2026 da UASG 200331 tem o item 1 de serviço (CATSER 25631, contratação 64/2027) e o item 1 de material (PDM 10293, contratação 23/2027). O item do DFD é identificado por UASG + DFD + classificação (material ou serviço) + número do item. O ano do DFD também não é o ano do PCA: o DFD 102/2026 está no PCA 2027.

## 5. Regras de qualidade (detector)

Base comum: Decreto 10.947, art. 5º, I e IV, e art. 11, I; Portaria 405/2020, art. 14; manual, seção 9.2.

| Código | Regra | Sinal | Onde se mede | Gravidade **[proposta]** |
|---|---|---|---|---|
| Q1 | Item só no nível da classe ou do grupo | código do item vazio e PDM vazio | CSV e API | devolver |
| Q2 | Item só no nível do PDM | código do item vazio, PDM preenchido | CSV e API | devolver, salvo motivo no acompanhamento |
| Q3 | DFD só com itens genéricos | todos os itens do DFD em Q1 ou Q2 | CSV e API | devolver (prioridade na fila) |
| Q4 | Lista de itens no objeto | descrição do objeto com numeração, ponto e vírgula entre itens ou "entre outros" | API (`descricaoObjetoDfd`, até 200 caracteres) | alerta |
| Q5 | Itens na justificativa | justificativa com lista ou tabela | só na tela ou no PDF do DFD | alerta manual |
| Q6 | Prioridade alta sem justificativa | prioridade Alta e justificativa de prioridade vazia | tela | devolver |
| Q7 | Datas concentradas | data em 1º/1 ou 31/12, ou muitos DFDs da mesma área na mesma data | CSV e API | alerta |
| Q8 | Objeto com ata vigente | código do item igual ao de item de ata vigente da SENASP com saldo | CSV/API cruzados com as atas do sistema. Hoje `itens_ata` não guarda o código CATMAT/CATSER (só o PDM): é preciso gravá-lo antes | alerta |
| Q9 | Demanda repetida entre áreas | mesmo código, PDM ou classe em DFDs de áreas diferentes | CSV e API | sugestão de agregação |
| Q10 | Valor fora da referência | valor unitário muito distante do de outros órgãos para o mesmo item | API, endpoint 2 | alerta |
| Q11 | Contratação fora do PCA | contratação da UASG criada pelo "+ Criar" do Novo DC, sem DFD, fora das exceções do art. 7º | a investigar: PNCP (contratações) e dados abertos de compras | alerta e registro no relatório de riscos |

Medição no PCA 2027 da UASG 200331 (CSV exportado do PGC): 758 itens, 129 DFDs, 112 contratações.

- Q1 e Q2: 168 itens (22%), todos com quantidade 1. Valores mais comuns: R$ 1.100.000 (8 itens), R$ 1.000.000 e R$ 1.500.000 (3 cada).
- Q3: 48 DFDs (37%), concentrados em DSUSP (21), DEP (17), DGFNSP (7) e DGI (3). Outros 5 DFDs misturam itens genéricos e específicos.
- Q9: 18 códigos de item aparecem em mais de uma contratação (por exemplo, microcomputador 485858 em duas; arma não letal 150913 em três).
- Q4: o DFD 23/2026 do PCA 2026 tem no objeto "1) Computadores; 2) Leitor biométrico 4x4x2; … ENTRE OUTROS".

## 6. Prioridade e complexidade

**Prioridade** (Portaria 405/2020, art. 13): relevância (governo 3, ministerial 2, setorial 1) + urgência (urgente 2, sem urgência 1) + tendência (imediato 3, no exercício 2, longo prazo 1). Soma de 3 a 8. Faixas adotadas no manual: 7–8 Alta, 5–6 Média, 3–4 Baixa.

**Complexidade** (art. 12, lida por analogia à Lei 14.133): alta, média ou baixa. As demandas de alta complexidade devem ser encaminhadas à CGLIC no primeiro semestre (art. 13, par. único). Serve ao calendário de contratação (Decreto, art. 11, III).

## 7. Fontes de dados

| Fonte | Acesso | Traz | Não traz |
|---|---|---|---|
| Dados abertos, `/modulo-pgc/1_consultarPgcDetalhe` | público, `orgao` = CNPJ `00394494000136`, `anoPcaProjetoCompra`, `codigoUasg` | 53 campos por item: DFD (número, ordem, objeto até 200 caracteres, prioridade, área em código, data), catálogo completo, quantidade, valores, contratação, quatro datas de atualização | justificativa, rascunhos, DFDs não publicados, valor anterior das alterações, exclusões |
| Dados abertos, `/2_consultarPgcDetalheCatalogo` | público, por ano, tipo e classe ou grupo | os mesmos campos, para todos os órgãos da classe | o mesmo |
| Dados abertos, `/3_consultarPgcAgregacao` | público, por CNPJ e ano | totais e data de atualização | os totais não batem com o detalhe, e a data não acompanha as mudanças dos itens (14/12/2026): não serve de gatilho |
| Dados abertos, catálogo (`/modulo-material`, `/modulo-servico`) | público | grupo, classe, PDM, item, unidade, natureza de despesa | – |
| CSV do PGC ("exportar PCA") | manual, pela responsável logada | 25 colunas: contratação, situação, título, categoria, UASG, datas, área, nº DFD, prioridade, nº do item, classe, PDM, código e descrição do item, unidade, valores, quantidade | justificativa; datas de atualização; coluna do ano do PCA (sai da data de conclusão ou do número da contratação). Windows-1252, separador `;`. Lido por `src/utils/pcaCsv.ts` |
| PNCP, API de consulta `/v1/pca/` | público | PCA publicado | o mesmo que os dados abertos |
| PNCP, API de integração `POST /v1/orgaos/{cnpj}/pca` | autenticada, escrita | – | não serve ao módulo: o PCA nasce e é publicado pelo PGC |
| Telas e PDF do DFD no PGC | só logado, um DFD por vez | tudo, inclusive a justificativa | – |
| API interna do PGC (`comprasnet-artefatos/api`) | autenticada | DFD completo | não usar: não é pública nem autorizada |

**O que falta para a fase de elaboração:** confirmar se o CSV exportado durante o ciclo traz os DFDs enviados e ainda não aprovados. Se não trouxer, a alternativa é pedir à SEGES/MGI um relatório ou acesso de API aos DFDs enviados.

Datas de publicação observadas: PCA 2025 em 05/07/2024, PCA 2026 em 30/10/2025 (itens da UASG 200331 em 27/01/2026), PCA 2027 em 18/06/2026. No PCA 2026 da UASG 200331, 369 dos 414 itens foram alterados depois da publicação.

## 8. Impacto da MP 1.405/2026 no sistema

- `src/config/unidadesGestoras.ts` fixa o CNPJ `00394494000136` (MJSP) e o código de órgão `30911` para as UASGs 200330 e 200331. As consultas ao PGC por órgão usam esse CNPJ. Medição de 14/12/2026: a SENASP já publica com CNPJ próprio, `00394494000560` (PCA 2027 da UASG 200331 só por ele; PCA 2026 pelos dois). O módulo lê os dois (`src/services/pcaPublicadoSyncService.ts`). Se o Ministério da Segurança Pública ganhar CNPJ ou UASGs próprios, o módulo terá de consultar os dois CNPJs na transição e ligar o histórico.
- A autoridade competente e as instâncias de governança (CPGC da Portaria 405/2020) mudam. O módulo não deve fixar nomes de autoridade no código.
- A gestão do FNSP passa ao Ministério da Segurança Pública (Lei 13.756, art. 2º, § 1º, na redação da MP). O vínculo das contratações com o FNSP continua.

## 9. Como cada fase do módulo usa esta base

| Fase | Regras e dados |
|---|---|
| a) Elaboração | Calendário (seção 1), regras de preenchimento (seção 4), histórico de qualidade por área (seção 5, medição), sugestão de itens por classe (endpoint 2) |
| b) Consolidação | Detector Q1 a Q10, fila de devolução com despacho, agregação (Q9), cruzamento com atas (Q8), prioridade e complexidade (seção 6), calendário de contratação |
| c) Aprovação e divulgação | Conferência do consolidado com o publicado (endpoint 1), prazo do link no sítio |
| d) Execução, monitoramento e alteração | Histórico de alterações (datas de atualização e cópias a cada sincronização), situação de execução, relatório de riscos (art. 19), não realizadas (art. 19, § 3º), verificação de demanda fora do PCA (art. 17), contratações criadas direto no Novo DC (Q11) |

## 10. Lacunas

1. Estrutura do Ministério da Segurança Pública e posição da SENASP (o manual mantém por ora a estrutura atual: autoridade competente na Direção da DGFNSP, UASG 200331); vigência do ComprasSusp.
2. Norma interna de PCA sob a Lei 14.133 (a Portaria 405/2020 está em revisão) e calendários internos de 2023 em diante.
3. Significado de `statusContratacaoExecucao` e de `codigoCategoriaArtefato`.
4. Telas da consolidação e da formação do PCA: o "Tira dúvidas PCA" (SP, 2025) mostra o fluxo de devolução (seção 3.4), mas não há material oficial federal lido sobre agregação e calendário de contratação.
5. Conteúdo do CSV exportado durante a elaboração.
6. Textos não conferidos no DOU: as normas foram lidas na compilação da Câmara dos Deputados e na Biblioteca Digital do MJ.
7. Campo, nos dados públicos (PNCP ou dados abertos de compras), que ligue a contratação executada à contratação do PCA. Sem ele, a regra Q11 e a conciliação planejado × executado dependem do número da contratação.
