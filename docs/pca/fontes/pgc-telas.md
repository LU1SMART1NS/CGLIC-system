# PGC (Planejamento e Gerenciamento de Contratações) - resumo dos slides oficiais

Fontes (lidas visualmente, página a página):
- `passo.pdf` ([Passo a passo PGC](https://www.gov.br/compras/pt-br/acesso-a-informacao/manuais/manual-fase-interna/manuais-pgc/PassoapassoPGC.pdf)) - "Passo a passo PGC" (88 p.). Capturas de tela do Compras.gov.br, versão "PGC 2023", sem narração, só títulos de seção.
- `dfd.pdf` ([DFD na prática](https://www.gov.br/compras/pt-br/sistemas/conheca-o-compras/sistema-de-planejamento-e-gerenciamento-de-contratacoes/DFDnaprtica2.pdf)) - "DFD na prática" (52 p.). Mesmas telas, com balões explicativos (incisos do art. 8º e "Fique atento").

Convenção: "passo p.N" / "dfd p.N". **[inferência]** marca o que deduzi das telas sem estar escrito. Quando algo **não aparece** nos slides, está dito explicitamente.

## 0. Escopo real dos dois PDFs (ler primeiro)

Os dois PDFs cobrem **só a fase de demanda**:
1. Cadastro de áreas requisitantes (passo p.3-9; dfd p.9-16)
2. Distribuição orçamentária opcional (passo p.10-19)
3. Criação, preenchimento e envio do DFD (passo p.20-64; dfd p.1-8, 17-51)
4. Análise dos DFDs recebidos (passo p.65-78)
5. Devolução de DFD (passo p.78-81)
6. Análise dos DFDs devolvidos (passo p.82-87)

Seção "Fim" em passo p.88 e dfd p.52.

**Etapas que NÃO aparecem em nenhum dos dois PDFs:** consolidação de DFDs em contratações ou projetos de compra; campos da contratação (título, categoria, início/fim, duração, renovação); envio à autoridade competente; aprovação, reprovação ou devolução pela autoridade; publicação no PNCP; revisão ou alteração do PCA; execução do PCA; exportações e relatórios (CSV, PDF etc.). As seções 7 e 8 abaixo apenas registram essa ausência.

## 1. Fluxo do PGC (o que os slides mostram)

Acesso: Portal de Compras > "Acesso ao Sistema" > perfil "Governo" (passo p.1-2). Na Área de Trabalho, o menu "Sistemas" tem dois módulos separados (passo p.4, p.21, p.66; dfd p.10):
- **"PGC 2023"**: gestão de áreas e gestão de demandas.
- **"Demandas (DFD)"**: criação e edição de DFDs.

O DFD também pode ser criado por "+ Criar > Demandas (DFD)" na Área de Trabalho (passo p.22; dfd p.2). Pelo mesmo botão se criam "Gestão de Riscos", "ETP", "Pedido de Cotação Eletrônica" e "Dispensa Eletrônica/Inexigibilidade".

Os slides **nunca nomeiam o perfil** de quem executa cada etapa. A coluna "Quem" abaixo vem do módulo usado na tela.

| # | Etapa | Quem (pelo módulo) | O que faz | Tela | Pág. |
|---|---|---|---|---|---|
| 1 | Cadastro de áreas requisitantes | Usuário do módulo PGC 2023 (perfil não nomeado) | "+ Adicionar", informa Nome da Área (e, opcionalmente, a disponibilidade orçamentária) e salva (✓). O sistema gera um Número no formato `UASG-seq` (ex.: 153046-53, 200999-165). Ações: editar e excluir. | PGC > "Gestão das Áreas Requisitantes" | passo p.5-9, p.67; dfd p.11-16 |
| 2 | Distribuição orçamentária (opcional) | Idem | Edita a "Disponibilidade orçamentária da UASG" pelo ícone de lápis, com confirmação "Deseja alterar o orçamento da Uasg para R$ X?". Depois informa a disponibilidade de cada área. | Mesma tela | passo p.10-19 |
| 3 | Criação do DFD | Usuário do módulo Demandas (DFD), isto é, o demandante | "+ Criar" e preenchimento das seções 1-4, com salvamento automático. | "Documentos de Formalização de Demandas" > editor do DFD | passo p.20-60; dfd p.3-8, 17-49 |
| 4 | Envio | Idem | Botão "Enviar DFD", presente em todas as seções. Mensagem: "Sucesso. DFD enviado." A situação passa a "Aguardando Análise". | Editor do DFD | passo p.63-64; dfd p.51, p.3 |
| 5 | Análise dos DFDs recebidos | Usuário do módulo PGC 2023 (área de planejamento ou compras [inferência]) | Na tela "Planejamento e Gestão de Contratações - PGC" ("Gestão dos itens demandados pelas Áreas Requisitantes"), os DFDs aparecem agrupados por Classe. Ao expandir a classe e clicar em Ação, abre-se o modal "Avaliar DFD nº", com as 5 seções em sanfona e os botões **Incluir Acompanhamento**, **Devolver** e **Fechar**. | PGC > Gestão de Demandas | passo p.65-77 |
| 6 | Devolução | Mesmo analista | Botão "Devolver" abre "Incluir Despacho" (texto livre), confirmado com "Devolver". Mensagem: "Sucesso. DFD 2/2022 devolvido." Em seguida o botão Devolver fica desabilitado. | Modal "Avaliar DFD" | passo p.78-81 |
| 7 | Análise dos devolvidos | Demandante | Em "Meus DFDs" a situação aparece como "Devolvido". O menu ⋮ oferece Compartilhar / Excluir / **Avaliar**. "Avaliar" abre o mesmo modal (Devolver desabilitado), onde se lê o acompanhamento do analista, ex.: "Favor complementar a justificativa da necessidade da aquisição." | Demandas (DFD) > Meus DFDs | passo p.82-87 |
| 8 | Correção e reenvio do devolvido | não aparece | Os slides param na leitura do acompanhamento. Não mostram edição nem reenvio. | - | - |
| 9-14 | Consolidação, envio à autoridade, aprovação/reprovação, PNCP, revisão, execução | **não aparecem** | - | - | - |

Observações da etapa 5:
- O modal de análise não tem botões "Aprovar" nem "Aceitar". As únicas ações são Incluir Acompanhamento, Devolver e Fechar (passo p.70-77).
- A lista expandida por classe tem as colunas: DFD (link), Área Requisitante, Data Prevista para a Conclusão do Processo, Valor estimado do DFD, Ação (passo p.69). Em outra captura a coluna de data aparece como "Previsão de Utilização" (passo p.76).
- Os cards de classe vêm com o rótulo "MATERIAL" e mostram Classe, Quantidade (de DFDs) e Valor Total Demandado (para a classe). A lista é paginada (passo p.68-69, 77).
- O topo da tela mostra "Disponibilidade orçamentária da UASG" e "Saldo parcial da UASG". Numa captura o saldo está **negativo** (-R$ 1.004.029,80), o que indica que o sistema não bloqueia demanda acima da disponibilidade [inferência] (passo p.68, 70).

## 2. Perfis, permissões e visibilidade

- **Os slides não nomeiam perfis.** Não aparecem os termos "requisitante", "área de contratações", "autoridade competente", "gestor" ou "administrador" como perfil do sistema. ("Administrador" aparece apenas como Cargo/Função digitado num responsável, passo p.57.)
- Há uma separação por módulo: "Demandas (DFD)" para quem cria e "PGC 2023" para gestão de áreas e análise (passo p.4, 21, 66; dfd p.10). O vínculo módulo-perfil não é explicado.
- Abas da lista de DFDs: **"Meus DFDs"**, **"DFDs da minha UASG"** e **"Lixeira"** (passo p.23; dfd p.3).
  - **Não aparece** regra dizendo que um DFD em rascunho só é visível ao criador.
  - O conteúdo da aba "DFDs da minha UASG" **não é mostrado**.
  - Em "Meus DFDs" de um usuário aparecem DFDs de várias áreas (passo p.64). Isso sugere que "Meus" inclui os DFDs em que o usuário é editor ou responsável [inferência].
- **Responsáveis viram editores**: "Os responsáveis aqui adicionados tornam-se automaticamente editores deste artefato, caso ainda não tenham este perfil." (passo p.56; dfd p.47)
- Menu ⋮ do DFD: Compartilhar, Excluir, Avaliar (passo p.85). A tela de "Compartilhar" não é mostrada.
- Ícones da lateral do editor: cadeado, pessoas e histórico (passo p.24). A lista também tem colunas de clipe e cadeado (passo p.23). **O significado não é explicado** (provavelmente anexos, bloqueio, compartilhamento e histórico de versões [inferência]).
- Ícones de ações na lista: editar, copiar/duplicar, visualizar, ⋮. O cabeçalho diz: "pesquisar, editar, excluir, criar um novo ou **criar um artefato do tipo DFD baseado em um já existente**" (passo p.23).
- Registro de autoria: "Editado por <nome>" no topo do DFD (passo p.24). O acompanhamento registra Responsável e Data/hora (passo p.62, 77, 87).

## 3. Situações (status)

Status de DFD vistos nas telas:

| Situação | Quando aparece | Pág. |
|---|---|---|
| **Rascunho** (cabeçalho "RASCUNHO") | DFD criado e ainda não enviado | passo p.23-24; dfd p.3 |
| **Aguardando Análise** | Após "Enviar DFD" | passo p.64; dfd p.3 (grafado "Aguardando Analise") |
| **Devolvido** | Após "Devolver" com despacho na tela PGC | passo p.84-85 |

Transições mostradas:
- Rascunho → (Enviar DFD) → Aguardando Análise
- Aguardando Análise → (Devolver + despacho) → Devolvido

Não aparecem: o que acontece após um "Devolvido" (volta a Rascunho? pode ser reenviado?); status como "Em análise", "Aprovado", "Consolidado" ou "Cancelado"; a semântica da "Lixeira" (presume-se exclusão lógica [inferência]).

**Status de contratação ou de PCA:** só aparecem os contextos de PCA "PCA 2023 - Em elaboração" (em todos os filtros) e "PCA em execução" (dfd p.4). Status de contratação não aparecem.

Estados de preenchimento do DFD:
- Cada seção ganha um ✓ verde quando completa, com contador "0/4 … 3/4" (passo p.30-58).
- Mensagens de salvamento: "Salvando alterações" e "Todas as alterações foram salvas automaticamente" (passo p.33-34).

## 4. Campos do DFD

O editor tem as seções 1-4 do "Documento de Formalização da Demanda", mais "Acompanhamento" (5). Em algumas capturas a seção 5 aparece como "Observações" (passo p.25-28).

Na lateral ficam "PCA: 2023 - Em elaboração" e "**Estimativa Preliminar deste DFD** R$ …", calculada como soma dos itens (passo p.43, 54).

Aviso do topo: "Antes de editar o documento confira as informações abaixo e certifique-se que está editando o artefato correto, pois as alterações serão salvas automaticamente." (passo p.24)

### 4.1 Seção 1 - Informações Gerais

| Campo | Tipo/regra | Inciso art. 8º citado | Pág. |
|---|---|---|---|
| Número do DFD (ex.: 26/2022) | Automático, sequencial/ano | - | passo p.24 |
| Editado por | Automático | - | passo p.24 |
| Data Prevista para a Conclusão do Processo. Rótulos alternativos nas versões: "Data Prevista para Utilização" e "Data da conclusão da Contratação" | Data (calendário) | **V** - "indicação da data pretendida para a conclusão da contratação, a fim de não gerar prejuízos ou descontinuidade das atividades do órgão ou da entidade" | passo p.24, 28; dfd p.5, 8 |
| Área Requisitante | Lista das áreas cadastradas na UASG, com busca | **VIII** - "nome da área requisitante ou técnica com a identificação do responsável" | passo p.28; dfd p.8 |
| Descrição Sucinta do Objeto | Texto, **máx. 200 caracteres** (contador) | **II** - "descrição sucinta do objeto" | passo p.24; dfd p.18 |
| Prioridade | Baixa (padrão) / Média / Alta | **VI** - "grau de prioridade da compra ou da contratação em baixo, médio ou alto, de acordo com a metodologia estabelecida pelo órgão ou pela entidade contratante" | passo p.29; dfd p.19 |
| Justificativa de Prioridade | Texto. Fica **cinza (desabilitado) com prioridade Baixa** e é habilitado com Alta. Com Média, não mostrado. | - | passo p.30-32; dfd p.18, 20 |

### 4.2 Seção 2 - Justificativa de Necessidade

Editor de texto rico (negrito, listas, tabela, imagem, fonte etc.). Placeholder: "Descreva aqui a justificativa da necessidade da sua contratação." Inciso **I** - "justificativa da necessidade da contratação" (passo p.33; dfd p.21). Não há subcampos estruturados.

### 4.3 Seção 3 - Materiais/Serviços

Abas Materiais (n) e Serviços (n), busca e "+ Adicionar".

Colunas da lista: Nº do Item, Classe, PDM, Descrição, Qtd, Val. Unit. (R$), Val. Total (R$), Ações (editar, excluir) (passo p.54-55; dfd p.45-46).

### 4.4 Seção 4 - Responsáveis

"Adicionar Responsável" com os campos:
- CPF (mascarado)
- Nome (preenchido a partir do CPF [inferência])
- Cargo/Função
- Despacho (texto opcional, contador de caracteres; ~150 [inferência pelo "134 restantes"])

Lista com Ordem, CPF, Nome, Cargo/Função, Despacho, Ações. Inciso **VIII** é citado de novo aqui (dfd p.47). Páginas: passo p.56-58; dfd p.47-49.

### 4.5 Seção 5 - Acompanhamento

"Incluir Acompanhamento" (texto livre). A lista mostra Id, Observações/Acompanhamento, Responsável e Data (dd/mm/aaaa hh:mm:ss). Tanto o demandante quanto o analista incluem acompanhamentos, e o histórico é compartilhado (passo p.60-62, 76-77, 87; dfd p.50).

### 4.6 Incisos do art. 8º NÃO citados nos slides

Os incisos **III, IV e VII** não são citados. A "Estimativa Preliminar" (valor) existe como campo calculado, mas nenhum slide a associa a um inciso. Também não aparecem nas telas: vínculo com ETP, indicação de outro DFD relacionado, unidade orçamentária ou natureza de despesa, e quantidade de forma estruturada fora do item.

### 4.7 Campos do item (por nível de inclusão)

| Nível | Identificação gravada | Campos pedidos no modal | Pág. |
|---|---|---|---|
| **Classe** (ex.: 7510 - Artigos para escritório) | Classe | **Só "Valor (R$)"** | passo p.41-43; dfd p.28-29 |
| **PDM** (ex.: 7510 : 99 - Caneta esferográfica) | Classe + PDM | **Só "Valor (R$)"** | passo p.47-48; dfd p.31-32 |
| **Item CATMAT** (ex.: 460551 - Caneta Esferográfica) | Classe + PDM + código e descrição do item | **Unidade de Fornecimento** (lista, ex.: "Unidade"), **Quantidade** (5 casas decimais), **Valor Unitário (R$)** (4 casas) | passo p.53; dfd p.40 |

No nível Classe ou PDM o item entra **sem quantidade e sem valor unitário**, apenas com valor total (passo p.54: itens 1 e 2 sem Qtd/Val.Unit.).

Grau de prioridade existe **por DFD**, não por item (passo p.29).

## 5. Como os itens entram no DFD; itens genéricos ou fora do catálogo

Funcionamento da busca:
- "+ Adicionar" abre o modal "Catálogo", com busca a partir de 3 caracteres (passo p.35-36).
- O resultado vem primeiro em **classes** (Classe, Descrição, Ações: Detalhar 📋 / Adicionar +), ordenáveis (passo p.37-40).
- "Detalhar" na classe lista os **PDMs** (Código PDM, Nome PDM) (passo p.45).
- "Detalhar" no PDM lista os **itens**, com filtros por características (ex.: Material Ponta, Material, Revestimento, Características Adicionais, Cor Tinta) e "Limpar Filtros". Exemplo: "Foram encontrados 185 opções de material", reduzidas a 1 após os filtros (passo p.51-53; dfd p.38-40).

Destaques dos balões:
- "A ferramenta de pesquisa do sistema busca a classe e o PDM somente pela **descrição**. A consulta por número é apenas para o **código do item**." (dfd p.25)
- "Como encontrar o PDM ou Classe por meio do número do código do item": buscar o código (ex.: 258123) retorna o item já com os chips Classe 8135 e PDM 1389. Removendo os chips, sobe-se para o PDM ou para a classe e pode-se adicionar nesse nível (dfd p.41-44).

Estrutura do catálogo (dfd p.34):
- **Material (CATMAT)**: Grupo > Classe > PDM > Item.
- **Serviço (CATSER)**: Grupo > Classe > Item (sem PDM).

Exemplo: Grupo 75 "Utensílios de escritório e material de expediente" > classes 7510/7520/7530/7540 > PDMs. "Caneta esferográfica possui 185 itens" (dfd p.36).

Planilhas de referência: Compras.gov.br > consulta detalhada > "Catálogo e UASG" > "Planilha - CATMAT" / "Planilha - CATSER". O exemplo é "CATMAT - Dez/2021, Fonte: DW-Siasg, Extração realizada em 07/12/2021", com as colunas Tipo Material Serviço, Grupo Material, Classe Material, Padrão Desc Material, Código Material Serviço (dfd p.35).

Itens genéricos e itens não catalogados:
- Os slides apresentam a **inclusão por Classe ou por PDM, só com valor**, como alternativa à inclusão do item específico. Os balões descrevem as três formas: "Pesquisando e inserindo a **classe** do item", "… o **PDM** do item" e "… o **item**" (dfd p.28, 30, 37). A comparação dos três níveis está em dfd p.45 (destaque em vermelho) e p.46 (DFD inteiro só com classes: ar-condicionado, mobiliário, refrigeração).
- **Nenhum slide fala em item "não catalogado", "genérico" ou "não encontrado"**, nem oferece campo de texto livre para item fora do catálogo.
- A única mensagem relacionada é "Atenção. Nenhum material ou serviço encontrado. Por favor, refine sua busca." (passo p.35; dfd p.23).
- Na prática, o caminho visível para demanda sem item exato é registrar no nível **Classe** ou **PDM** com valor global [inferência a partir das telas].
- Só a inclusão de **materiais** é demonstrada. A aba Serviços existe, mas nenhum serviço é adicionado.

## 6. Regras e alertas destacados

- **"Fique atento! Os DFDs serão apresentados de acordo com o filtro selecionado!"** (filtro PCA) (dfd p.4). O mesmo slide traz:
  - "Data da conclusão da contratação no **ano corrente**: **PCA em execução**"
  - "Data da conclusão da contratação no **ano subsequente**: **PCA em elaboração**"

  Ou seja, **a data prevista do DFD determina a qual PCA ele pertence**.
- O filtro "Selecione o contexto do PCA" (ex.: "PCA 2023 - Em elaboração") aparece nas telas de Gestão de Áreas, de Demandas e de lista de DFDs (passo p.5, 23, 68). O orçamento e as áreas são por contexto de PCA [inferência].
- Gestão das Áreas: "Nesta tela o usuário deve cadastrar **todas** as áreas requisitantes vinculadas a sua UASG. **Opcionalmente**, poderá ser feita a distribuição estimativa do seu orçamento anual da UASG, visando auxiliar na governança das contratações." (passo p.5)
- Indicadores orçamentários (passo p.11-19):
  - Disponibilidade orçamentária da UASG
  - Disponibilidade Orçamentária a Distribuir (UASG menos o distribuído às áreas)
  - Saldo parcial da Disponibilidade orçamentária
  - Por área: Disponibilidade orçamentária desta Área e Saldo parcial desta Área

  Exemplo: UASG R$ 5.000.000, área R$ 1.000.000, a distribuir R$ 4.000.000. Saldo parcial da área R$ 500.000 e da UASG R$ 4.500.000 (passo p.18-19). Os saldos parciais caem conforme os DFDs demandados [inferência]. As definições dos tooltips (?) não aparecem.
- Salvamento automático do DFD (passo p.24, 34).
- Limite de 200 caracteres na Descrição Sucinta (passo p.24).
- Mensagens de "Atenção":
  - "Nenhuma Área Requisitante encontrada." (passo p.5)
  - "Nenhum material incluído. Para registrar novo material, clique na opção Adicionar." (passo p.34)
  - "Nenhum acompanhamento adicionado ao DFD." (passo p.60)
- **Não aparecem**: datas-limite ou calendário do PCA (prazos de envio de DFD, de consolidação ou de aprovação), prazos de análise e alertas legais além dos incisos citados.

## 7. Consolidação em contratações

**Não aparece em nenhum dos dois PDFs.** Não há tela de agrupar DFDs em contratação nem os campos pedidos (título, categoria, datas de início/fim, duração, prioridade da contratação, renovação).

O mais próximo é o **agrupamento automático por Classe** na tela de análise do PGC: card por classe com quantidade de DFDs e valor total demandado, expandindo para os DFDs da classe (passo p.68-69). Esse agrupamento é apenas de visualização e análise.

## 8. Exportações e relatórios

**Nenhuma exportação ou relatório aparece nas telas** (nem CSV, PDF, impressão ou botões de download) em nenhuma página dos dois PDFs.

A única referência a arquivo é externa ao PGC: as planilhas CATMAT/CATSER do portal, em "Catálogo e UASG" (dfd p.35).

## 9. Implicações para o módulo de apoio ao PCA (síntese)

- Hierarquia: **UASG > Área Requisitante (com orçamento opcional) > DFD > Itens**. O DFD pertence a um **contexto de PCA** (ano + situação "Em elaboração" ou "Em execução"), definido pela data prevista de conclusão (dfd p.4).
- O DFD tem número sequencial/ano e as seções Informações Gerais, Justificativa (rich text), Itens, Responsáveis e Acompanhamento (log com autor e data).
- Status mínimos confirmados: Rascunho → Aguardando Análise → Devolvido, sendo a devolução sempre acompanhada de **despacho obrigatório** no fluxo mostrado.
- Item de catálogo em três granularidades (Classe | PDM | Item CATMAT/CATSER). Só o nível Item tem unidade de fornecimento, quantidade e valor unitário. Os demais têm só valor total.
- Tudo a partir da consolidação (contratações, autoridade, PNCP, revisão, execução, exportação) precisa vir de outra fonte (normativos ou manuais do PGC), porque esses dois PDFs não cobrem essa parte.
