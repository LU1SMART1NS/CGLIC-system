# Contratos.gov.br sem a API pública: plano de substituição pelas consultas públicas

Data: 14/12/2026. Estudo e plano; nada foi alterado no banco nem no código. As medições abaixo foram feitas só lendo as fontes e o banco de produção (consultas, tempo e volume na seção 4.5).

## 1. O que aconteceu

Desde 09/12/2026 a API pública do Contratos.gov.br (`https://contratos.comprasnet.gov.br/api/contrato/...`) responde **404** em todas as rotas sem login. A documentação oficial (`/api/docs`) ainda lista essas rotas; as equivalentes em `/api/v1/...` existem, mas exigem token (`401 Authorization Token not found`). Não é falha da nossa rede: o servidor da sincronização recebe o mesmo 404.

Sincronizações paradas desde então (os dados gravados até 09/12 continuam no banco, mas não atualizam):

| Recurso | Último sucesso | Efeito |
|---|---|---|
| `contratos` (200330 e 200331) | 09/12 | contratos novos e alterações não entram |
| `itens_contratos` (200331) | 09/12 | itens, histórico, responsáveis e garantias parados |
| `faturas` (200330 e 200331) | 09/12 | 0 faturas gravadas, 404 em todos os contratos |
| `empenhos` (200330 e 200331) | 09/12 | notas por contrato não atualizam |
| `contratos_participantes` (200331) | 09/12 | contratos de outros órgãos não lidos |
| `saldos_itens` | 09/12 | quantidades dos itens de contrato não atualizam |

Também parou a coluna de contratos do PCA (entrega 2b, migration 339): ela depende do código CATMAT/CATSER dos itens, que a sincronização de itens só busca depois de ler o contrato no Contratos.gov.br.

Não foram afetados: atas, participação em atas, saldo contábil, notas do SIAFI, ordens bancárias (STA), emendas e PNCP.

## 2. Caminhos considerados

| Caminho | Situação |
|---|---|
| **1. Consultas públicas** (transparência do Contratos.gov.br + Compras.gov.br + Portal da Transparência) | Viável sem credencial; testado (seção 4). **Proposto.** |
| 2. Token da API v1 por pedido formal (usuário institucional, só leitura) | Solução definitiva; depende do governo. **Pedir em paralelo.** |
| 3. Login de um servidor na API (`/api/v1/auth/login`, CPF e senha) | Tecnicamente possível, descartado: todas as consultas ficariam em nome da pessoa, a rotina dependeria dela e o uso pode contrariar os termos do sistema. |

## 3. Fontes substitutas

| Dado | Fonte antiga (API) | Fonte nova (pública, sem login) | Testado |
|---|---|---|---|
| Lista de contratos e número interno do Contratos.gov.br | `/api/contrato/ug/{uasg}` | `POST /transparencia/contratos/search` (tabela da página, filtro `orgao=["30911"]`) | Sim: 1.139 contratos da 200331, mesmo total do banco; o 00305/2026 voltou com o id 1096242 |
| Histórico, aditivos, empenhos do contrato, garantias, responsáveis, prepostos, itens, arquivos | `/api/contrato/{id}/...` | Página `/transparencia/contratos/{id}` | Sim (contrato 1096242); garantias e responsáveis vazias nesse contrato |
| Número e código CATMAT/CATSER do item | (a API não dava o código) | Compras.gov.br `modulo-contratos/2.1_consultarContratosItem_Id` | Sim; só contratos com número no PNCP |
| Lista de contratos (alternativa) | — | Compras.gov.br `modulo-contratos/1_consultarContratos` com `codigoOrgao=30911` (sem o órgão volta 404) | Sim; não traz o id do Contratos.gov.br |
| Faturas | `/api/contrato/{id}/faturas` | `POST /transparencia/faturas/search`, **uma busca por situação**; página `/transparencia/faturas/{id}` | Sim (seção 4.2) |
| Ordem bancária da fatura | STA por NP (`/api/ordembancaria/documento/{UG}{gestão}{NP}`) | Portal da Transparência: documentos do empenho e documento da OB (observação cita a fatura) | Parcial (seção 4.3) |

## 4. Medições

### 4.1 Contratos

- Busca pública com `orgao=["30911"]` e `unidade=200331`: 1.139 contratos (o banco tem 1.139 dessa UASG). Cada linha traz o número interno usado nos links.
- Os contratos da UASG 200330 ficam no órgão **30000** (Ministério da Justiça): a busca precisa filtrar pela unidade, não só pelo órgão 30911.
- Página de 100 contratos: cerca de 1 s.

### 4.2 Faturas

A busca pública de faturas tem dois defeitos que precisam ser contornados:

1. **Sem filtro de situação, as faturas "Pago" não aparecem.** No contrato 00030/2024, o banco tem 991 faturas; a busca sem filtro trouxe 634 distintas, e a fatura 1082311 só apareceu filtrando "Pago".
2. **A mesma fatura vem repetida em várias linhas** (até 7 vezes). Contar pelo número interno, sem repetir.

Buscando situação por situação e cruzando pelo número interno (que é o mesmo `id_fatura` do banco):

| | Faturas |
|---|---|
| No banco e na busca pública (órgão 30911) | 7.376 de 7.437 (99,2%) |
| Só no banco | 61, todas da UASG 200330 (órgão 30000); aparecem filtrando a unidade 200330 |
| Só na busca pública | 1.767, faturas antigas (2023–2024) de contratos já encerrados que o sistema não acompanha; 61 delas são mais novas que a última do banco (entradas depois de 09/12) |

Na medição da seção 4.5, buscando também pela unidade 200330, a busca pública cobriu **as 7.437 faturas do banco** (100%) e trouxe 9.209 no total.

A página pública da fatura traz número, emissão, ateste, prazo, valor, juros, multa, glosa, líquido, processo, mês de referência e situação no SIAFI. **Não traz a NP, a data de liquidação nem os empenhos da fatura.**

### 4.3 Pagamento das faturas pelo Portal da Transparência

Teste em 14/12/2026 com uma função temporária só de leitura (`teste-portal-np`, publicada, executada e apagada no mesmo dia), usando 5 faturas de novembro/2026 cujo pagamento o banco já conhece pela NP:

- **Documento da OB** (`/despesas/documentos/{UG}{gestão}{OB}`): a observação cita a fatura e o contrato. 2026OB162359: "PGTO DO(S) INSTR.(S) DE COBRANCA(S) NUM.(S): 009270407, CONTRATO Nº: 00090/2024…", R$ 4.941,22, igual ao banco. 2026OB159674: "PAGAMENTO DA FATURA 900/2…", R$ 14.769,70, igual ao banco. Há pelo menos dois modelos de texto.
- **Documentos ligados à OB** (`/despesas/documentos-relacionados`, fase 3): a 2026OB162359 aponta 2026NE000253 e 2026NE000254, os mesmos empenhos que o banco tem para a fatura. Não informa quanto saiu de cada empenho.
- **Documentos ligados ao empenho** (fase 1): lista as liquidações (NS, com data) e os pagamentos do empenho.
- **Pagamentos por favorecido**: achou a 2026OB165068 (R$ 117.373,32, fatura 6773), mas **não acha pagamentos feitos por lista bancária**, em que o favorecido é o banco (caso da Neoenergia).
- **Pagamentos da UG por dia**: funciona, mas em páginas de 15 e misturado com recolhimentos; caro para uso diário.

Não foi testado de ponta a ponta o caminho completo (empenho → pagamentos → OB → fatura), porque o teste guardou só os 15 primeiros documentos de cada lista.

### 4.4 Itens sem número no PNCP

- 429 contratos vigentes; **55 sem número no PNCP** (13%), com 136 itens: 23 empenhos com força de contrato, 5 cartas-contrato, 27 contratos (5 deles entraram nos últimos 30 dias e podem ainda ganhar o número).
- Os 55 **já têm os itens gravados** com a descrição completa (lida da API antes de 09/12). Nenhum dos 136 itens tem código CATMAT; esses contratos já não apareciam no PCA.
- A página pública mostra só o nome curto do material ("ARMA NÃO LETAL"), sem número do item, sem código e sem descrição completa (não há texto escondido).

### 4.5 Medição de consultas, tempo e volume

Medição de 14/12/2026, só leitura, feita fora do servidor do sistema, com 2 consultas simultâneas e pausa entre elas (scripts de medição; nada gravado).

**Páginas dos 427 contratos vigentes** (os que têm o número interno do Contratos.gov.br):

- 427 consultas, 427 respondidas, 0 erros (1 nova tentativa); 5 min 17 s no total.
- Tempo por página: mediana 1,4 s; 95% abaixo de 1,9 s; maior 3,5 s.
- Tamanho: mediana 55 KB; maior 1,05 MB (contrato com muitas faturas); 26 MB no total.
- Todas as páginas tinham as seções Histórico, Empenhos, Faturas, Garantias, Itens, Prepostos, Responsáveis e Arquivos.

Comparação com o banco, contrato a contrato:

| Seção | Iguais | Diferentes | Leitura |
|---|---|---|---|
| Itens | 425 | 2 | 1 contrato com mais itens na página, 1 com menos (a conferir) |
| Histórico | 425 | 2 | a página tem um termo a mais |
| Responsáveis | 427 | 0 | |
| Garantias | 427 | 0 | |
| Faturas | 406 | 21 | página tem mais; o banco não lê esses contratos desde 08/12 |
| Empenhos (origem fonte) | 373 | 54 | página tem mais; em 29 o banco já tem as notas com outra origem, as demais devem ser notas novas |

A página do contrato também lista as faturas (número, emissão, processo, ateste, valor), **sem a situação e sem a glosa**: a busca de faturas continua necessária.

**Buscas públicas:**

| Busca | Consultas | Tempo | Volume | Resultado |
|---|---|---|---|---|
| Faturas por situação, órgão 30911 e unidade 200330 (páginas de 1.000) | 42 | 5 min | 66 MB | sem erros; 9.209 faturas distintas; **todas as 7.437 do banco** |
| Lista de contratos (páginas de 100) | 10 | 1 min 38 s | 20 MB | 742 de 1.181 lidos; **o servidor derrubou a conexão** na 8ª página da 200331 |

- A busca de contratos traz em cada linha todas as colunas, inclusive histórico, empenhos e faturas em HTML: ~2,9 MB por página de 100. Não serve para ler a lista inteira a cada ciclo.
- Na busca de faturas, a página de 1.000 linhas de "Siafi Apropriado" levou até 27 s, perto do limite de 30 s por chamada da sincronização: usar páginas de ~300 linhas.

**Ciclo completo medido:** ~480 consultas, ~12 min, ~110 MB. A API antiga fazia, por estimativa a partir do código, ~3.500 consultas por ciclo (4 por contrato para itens, histórico, responsáveis e garantias; 1 por contrato para faturas e 1 para empenhos), com respostas de poucos KB.

Não medido: o Portal da Transparência (a chave fica só no servidor). Pelo teste da seção 4.3, são 2 a 4 consultas por fatura nova.

## 5. O que mantemos e o que perdemos

| Dado | Situação no caminho 1 |
|---|---|
| Contratos novos e alterados, número interno, links | **Mantemos** |
| Histórico e aditivos, valores e vigências | **Mantemos** |
| Empenhos de cada contrato (número, PI, natureza, empenhado, liquidado, pago, RP) | **Mantemos** |
| Garantias, responsáveis, prepostos | **Mantemos** (a confirmar num contrato que tenha esses dados) |
| Faturas (todas, com valores, glosa e situação no SIAFI) | **Mantemos**, buscando por situação |
| Código CATMAT/CATSER e número dos itens | **Mantemos** nos contratos com número no PNCP (~87%) |
| Coluna de contratos no PCA | **Volta a funcionar** |
| Pagamento (OB) das faturas novas | **Mantemos pelo Portal**, a confirmar de ponta a ponta |
| Empenhos de cada fatura | **Em parte:** sabemos quais empenhos a OB pagou; o valor por empenho só quando há um empenho |
| Data de liquidação da fatura | **Provável** (NS do empenho), não confirmada |
| NP da fatura | **Perdemos** como dado; a ponte para a OB passa a ser o Portal |
| Descrição completa e número oficial do item em contrato novo sem número no PNCP | **Perdemos** (poucos por mês; para empenhos com força de contrato, a descrição pode vir do SIAFI, tabela `empenho_itens_siafi`) |

## 6. Implicações no sistema

### 6.1 Proteções que já existem e passam a ser críticas

- **Sincronização apaga o que a fonte deixa de listar** (migration 113): nota sem trabalho da equipe sai do contrato; fatura fora de ciclo de pagamento é apagada; as que têm trabalho humano viram "ausente da fonte" e esperam o coordenador. Com uma fonte que lê páginas, **uma leitura incompleta apagaria dados**. Regra do plano: só se compara e apaga a partir de uma leitura **completa e conferida** (total da busca = linhas lidas sem repetição, todas as situações consultadas, página do contrato com todas as seções). Leitura parcial grava o que leu e **não apaga nada**.
- **"Erro da fonte se corrige na fonte"** continua valendo: a página pública mostra o que está no Contratos.gov.br.
- **"Nada inventado"**: a NP e o valor por empenho da fatura ficam vazios quando a fonte nova não informa; a tela diz que não informa.

### 6.2 Por tela e função

| Onde | Implicação |
|---|---|
| Contratos (lista, Contrato 360, itens) | Volta a atualizar. Contrato novo sem número no PNCP mostra itens com nome curto e um aviso. |
| Empenhos do contrato (`contrato_empenhos`, conferência de notas) | Volta a atualizar pela página do contrato; vínculo pelo número da nota. |
| Financeiro, faturas e ciclos de pagamento (`contrato_faturas`, `fatura_empenhos`, `fatura_pagamento`) | Faturas voltam. Pagamento por OB passa a vir do Portal. `fatura_empenhos` só completo quando a fatura tem um empenho. Campo `np` fica vazio nas faturas novas; telas e conferências que usam a NP (`pagamentoDaFaturaService`, sincronização de ordens bancárias pelo STA) precisam de outro caminho para essas faturas. |
| Ordens bancárias (`ordens_bancarias`, STA) | Continua para as faturas antigas (com NP). Para as novas, a OB vem do Portal; gravar na mesma tabela exige mapear os campos (banco, agência, conta e favorecido final podem não vir iguais). |
| Saldos dos itens de contrato e quantitativos (`saldos_itens`, `participantes_contratos_itens`) | Quantidade e valor dos itens voltam pela página; nos contratos sem número no PNCP o casamento pelo número do item fica menos seguro. |
| PCA (entrega 2b) | Volta a mostrar contratos com o mesmo item; nada muda para os 55 sem código. |
| Avisos "ausente da fonte" | Risco de falso aviso na troca de fonte; mitigado pela regra de leitura completa e por uma comparação sem gravar antes de ligar. |
| Status das sincronizações | Novas mensagens e um alarme quando a página mudar de formato. |

### 6.3 Operação e custo

- **Volume (medido, seção 4.5):** ritmo proposto, por dia:

  | Rotina | Frequência | Consultas por dia |
  |---|---|---|
  | Páginas dos contratos vigentes | 1 vez por dia (como hoje) | ~430 |
  | Contratos novos (busca filtrada por início de vigência recente ou por número) | a cada 6 h | ~10 |
  | Faturas em situações que ainda mudam (pendente, aguardando SIAFI, erro, pronto para pagamento, apropriação em andamento) | a cada 6 h | ~30 |
  | Faturas pagas e apropriadas, completas | 1 vez por dia | ~40 |
  | Contratos encerrados | a cada 30 dias | ~25 |
  | Lista completa de contratos (conferência) | 1 vez por semana | ~2 |
  | **Total** | | **~535** (a API antiga: ~8.000 estimadas) |

  Mais o Portal da Transparência para o pagamento das faturas novas (algumas dezenas por dia, respeitando o limite por minuto da chave). Cabe em rodadas fracionadas no orçamento de tempo da Edge Function, como já é feito hoje.
- **Peso das respostas:** menos consultas, mas respostas maiores (~120 MB por ciclo contra poucos MB da API). Páginas de busca menores (~300 linhas) para ficar longe do limite de 30 s por chamada.
- **Ritmo:** concorrência baixa e pausa entre páginas; a identificação do robô (`USER_AGENT_DA_SINCRONIZACAO`) continua.
- **Fragilidade:** a leitura de HTML quebra se o layout mudar. Testes com páginas reais salvas e alarme na tela quando uma seção esperada não for encontrada.
- **Continuidade:** o governo pode fechar também a transparência; nesse caso as sincronizações param do mesmo jeito que pararam em 09/12, sem apagar nada (regra 6.1).

### 6.4 Segurança e dados pessoais

- Nenhuma credencial nova: as páginas são públicas; o Portal usa a chave que já existe no servidor (`PORTAL_TRANSPARENCIA_CHAVE`).
- Responsáveis e prepostos trazem nome e CPF (como já trazia a API). Manter o mesmo tratamento de hoje; não ampliar o que é gravado.

## 7. Plano de execução

Cada etapa é um PR separado, com testes; nada é aplicado em produção sem autorização da coordenação.

| Etapa | O que faz | Como se confere |
|---|---|---|
| 0 | Pedido formal do token da API v1 (chamado no Contratos.gov.br), em paralelo | Resposta do governo |
| 1 | Leitores das páginas públicas (contratos, página do contrato, faturas por situação), sem gravar | Comparação com o banco: contratos, faturas, notas e itens que coincidem, faltam e sobram |
| 2 | Teste de ponta a ponta do pagamento pelo Portal (empenho → pagamentos → OB → fatura), sem gravar | % das faturas pagas de out–nov/2026 cuja OB o Portal acha igual à do STA |
| 3 | Sincronização de **contratos e itens** pela nova fonte (com código do Compras.gov.br) | Contratos novos desde 09/12 entram; PCA volta a mostrar contratos |
| 4 | **Empenhos do contrato, histórico, garantias e responsáveis** | Comparação com o que foi gravado até 09/12 |
| 5 | **Faturas**, com a regra de leitura completa antes de apagar | Nenhum aviso falso de "ausente da fonte" na primeira rodada |
| 6 | **Pagamento das faturas novas pelo Portal** (se a etapa 2 confirmar) | OBs das faturas novas aparecem; conferência com o STA quando houver NP |
| 7 | Avisos nas telas (dado não informado pela fonte nova; data da última atualização) e alarme de mudança de layout | Revisão das telas |
| 8 | Quando o token sair: volta à API v1, mantendo as páginas como reserva | Mesmas comparações |

Etapas 1 e 2 são só leitura e podem começar já; elas confirmam ou derrubam as premissas antes de qualquer gravação. A medição da seção 4.5 já adiantou parte da etapa 1 (páginas dos contratos vigentes e faturas); falta a leitura dos contratos encerrados e a busca filtrada de contratos novos.

## 8. Decisões da coordenação

1. Aprovar o caminho 1 como solução provisória.
2. Abrir o pedido formal do token da API v1 (usuário institucional, só leitura, órgão 30911, UASGs 200330 e 200331).
3. Aceitar as perdas da seção 5: NP das faturas novas, valor por empenho em faturas com mais de um empenho, descrição completa de itens novos sem número no PNCP.
4. Ordem das etapas (sugerida: 1 e 2, depois 3, que destrava o PCA).

## 9. Implementação (15/12/2026)

As etapas 1, 3, 4 e 5 foram feitas num só PR, a pedido da coordenação. A API antiga (`/api/contrato/...`) deixa de ser chamada para contratos, empenhos, histórico, responsáveis, garantias e faturas.

### 9.1 O que passou a vir das páginas públicas

| Dado | Fonte nova | Observação |
|---|---|---|
| id do contrato no Contratos.gov.br | busca pública de contratos (por UASG e número) | Número ambíguo não é usado |
| Contratos novos | busca pública por início de vigência (90 dias para trás, 365 para frente) | |
| Mudança de vigência, valor, objeto e fornecedor | página do contrato | Grava só quando algo mudou |
| Empenhos do contrato | página do contrato | Data de emissão e credor vêm do banco ou do Tesouro (STA); nota que nenhum dos dois conhece fica para a próxima rodada |
| Histórico, responsáveis, garantias | página do contrato | Responsáveis: só os atuais, sem portaria e datas |
| Faturas | busca pública de faturas, com todas as situações no filtro | Sem NP, data de liquidação, tipo e empenhos: a gravação **mantém** o que já estava no banco (migração 349) |
| Itens | Compras.gov.br (já era a fonte principal) | A leitura de itens do Contratos.gov.br ficou desligada |

A leitura falha em vez de devolver vazio quando o cabeçalho de uma tabela muda, uma linha vem com colunas a mais ou a menos, ou a busca termina antes do total que ela mesma anuncia. Assim, uma mudança de layout não apaga vínculos nem marca faturas como ausentes.

Casos que a página traz e o leitor trata:
- linha de empenho vazia (sem UG, sem número, tudo zerado) é ignorada;
- nota mostrada sem zeros ("2024NE0248") é completada (2024NE000248);
- a mesma nota em mais de uma linha vira uma nota só, com os valores somados;
- contrato que é uma NE ("2025NE000441") é buscado pelo próprio número.

### 9.2 Comparação com o banco, sem gravar (427 contratos vigentes)

Tempo: 326 s com 2 leituras em paralelo. Mediana de 0,5 s por contrato para empenhos e 0,8 s para faturas.

| | Igual ao banco | Página traz mais | Banco tem mais |
|---|---|---|---|
| Empenhos | 401 contratos | 11 contratos (17 notas) | 15 contratos (34 vínculos) |
| Faturas | 404 contratos | 22 contratos (61 faturas novas) | 0 |

- Os 34 vínculos que só o banco tem são de origem EMENDA (30) e MANUAL (4). A sincronização remove apenas vínculos de origem FONTE, então eles ficam.
- 3 notas aguardam o Tesouro: nem o banco nem o STA as conhecem ainda.
- O contrato 92017, que falhou na primeira rodada, é lido depois das correções da seção 9.1.

### 9.3 O que ainda não foi feito

1. **Etapa 6 – pagamento das faturas novas.** As faturas novas entram sem NP, e as OBs são ligadas pela NP. Elas aparecem sem pagamento até a etapa 6 (Portal da Transparência) ou o token.
2. **Contratos participantes.** A sincronização precisa do número do item, que a página não mostra. Continua na API antiga: falha sem apagar nada e espera o token.
3. **Etapa 7 – avisos nas telas** sobre dado não informado pela fonte nova.
4. **Etapa 0 – pedido do token da API v1.** Segue necessário para voltar a ter NP, empenhos por fatura e responsáveis completos.

Para aplicar: migração `20261215000349_faturas_da_busca_publica.sql` e nova versão da Edge Function `sincronizar-fontes`. A migração foi testada em produção dentro de uma transação desfeita:
- com fatura parcial, manteve NP, tipo, liquidação e os 4 empenhos;
- com fatura completa, manteve o comportamento antigo.

### 9.4 Primeiro ciclo em produção (15/12/2026)

Migração 349 aplicada e função publicada às 15:05 GMT; primeiro ciclo completo de faturas e empenhos às 19:01 GMT.

| | Antes (15:05) | Depois do ciclo |
|---|---|---|
| Faturas | 7.437 | 7.502 |
| Faturas com NP / com liquidação / ligações fatura–empenho | 7.311 / 7.141 / 7.657 | iguais |
| Vínculos contrato–empenho | 2.388 | 2.409 (22 novos, R$ 6,54 mi; 1 removido) |

- As 17 notas que as páginas mostravam e o banco não tinha ligado foram ligadas.
- 31 vínculos de emenda viraram FONTE porque a fonte passou a listar a nota (regra da migration 255).
- O vínculo removido era uma cópia da nota 2025NE000278 com "HPE" no número, que contava R$ 478 mil em dobro no contrato 00111/2025.
- O próprio Contratos.gov.br lista as notas 2026NE000479 (contratos 00092 e 00334/2026) e 2026NE000483 (00333 e 00337/2026) em dois contratos cada.

## 10. Etapas 2 e 6: pagamento das faturas sem NP pelo Portal (15/12/2026)

### 10.1 Teste (etapa 2), só leitura

Caminho: empenho do contrato → documentos ligados ao empenho no Portal (pagamentos) → documento de cada OB (observação). Regra de ligação: OB de empenho do contrato, emitida entre a emissão da fatura e um ano depois, cuja observação cita o número da fatura. Uma OB só: confirmada; mais de uma: a conferir.

| Teste | Faturas | Acerto | A conferir | Não achou | Erro |
|---|---|---|---|---|---|
| Só dados do Portal (função temporária, apagada no mesmo dia) | 40 pagas em out–nov/2026 | 40 | 0 | 0 | 0 |
| OBs do Tesouro (mesmo texto da observação), base inteira | 5.509 pagas desde 2024 | 90,7% | 1,3% | 8,1% | 0 |

- A citação aceita, além do número inteiro (regra da migration 123), número curto ("NF 117"), número sem acento ("OFICIO Nº 12708") e faixas ("455798 A 455832"). É segura porque as candidatas já são só as OBs dos empenhos do contrato.
- Boa parte dos "não achou" na base inteira são ligações duvidosas da regra antiga pela NP (OB de outro contrato ou anterior à fatura).
- Fatos do Portal: `documentos-relacionados` ignora a página e devolve a lista toda; o documento da OB não traz a NP.
- A situação da fatura no Contratos.gov.br não serve de filtro: 8 faturas "Pendente" sem NP já tinham OB.

### 10.2 Implementação (etapa 6)

- Migração `20261215000350_pagamento_pelo_portal.sql`:
  - tabelas `ordens_bancarias_portal` (OBs lidas no Portal) e `empenho_portal_consultas` (quando cada empenho foi lido);
  - `gravar_pagamentos_do_empenho_portal()`, `ob_cita_fatura_do_contrato()`;
  - `recalcular_pagamento_faturas()` com um segundo bloco para as faturas sem NP. O bloco das faturas com NP não muda.
- A leitura no Portal tem recurso próprio, `pagamento_portal` (migration 351). Ela lê os empenhos dos contratos com fatura sem NP e sem pagamento, emitida no último ano. Cada empenho é relido no máximo a cada 6 horas.
- Na primeira versão (migration 350), essa leitura ia junto com a sincronização de OBs do Tesouro, cuja validade de 6 horas não dava para reler a fila. Ver 10.4.
- A conferência do pagamento da fatura passa a mostrar a OB do Portal quando a fatura não tem NP.

Teste em produção dentro de transação desfeita, com os dados reais do Portal:
- 39 das 40 faturas voltaram com a mesma OB; a outra dependia de um empenho de 2024 fora dos dados do teste;
- nenhuma fatura com NP mudou;
- 8 faturas antigas sem NP ganharam OB (conferidas no texto das OBs).

Limites:
- Telas e relatórios que leem `ordens_bancarias` diretamente (por exemplo, OBs por data) não veem as OBs do Portal.
- Estorno ou cancelamento de OB no Portal não é tratado.

### 10.3 Avisos nas telas (etapa 7)

Na aba Pagamentos do contrato:
- aviso de que as faturas sem NP vêm da consulta pública, que não informa NP, data de liquidação nem empenho, e de que o pagamento delas é procurado no Portal;
- na coluna da ordem bancária: "procurando no Portal" e, quando achada, "achada no Portal da Transparência"; mais de uma OB citando a fatura aparece como "mais de uma OB cita a fatura";
- a fatura liquidada sem NP conta como "aguardando OB" enquanto é procurada no Portal (até um ano depois da emissão). Depois disso volta a "sem como confirmar".

No cabeçalho do contrato não há mudança: os fiscais aparecem pelo nome e pela situação, que a página pública traz.

Mudança de layout das páginas: a leitura falha com a mensagem do campo que mudou. A sincronização fica "parcial" com essa mensagem no painel de sincronização, sem apagar dados.

### 10.4 Primeiro ciclo em produção (16/12/2026)

Migração 350 aplicada e função publicada às 12:42 GMT. A primeira passada pelos 504 empenhos da UG 200331 levou 11 execuções, encadeadas à mão entre 13:29 e 14:15 GMT.

- 152 OBs lidas no Portal.
- 20 faturas sem NP ganharam pagamento; nenhuma ficou a conferir. As faturas sem NP à espera caíram de 143 para 123.
- As 6.079 faturas com NP continuam com as mesmas OBs.
- A UG 200330 não tinha fatura sem NP à espera.
- Uma OB (2026OB141431) vem do Portal sem data ou valor. Passou a ser pulada, sem travar o empenho.

Como a validade de 6 horas da sincronização de OBs só permite cerca de 240 leituras de empenho por dia e por UG, a leitura no Portal virou recurso próprio:
- migration 351, `pagamento_portal`, com validade de 1 hora;
- tentativa agendada a cada 10 minutos;
- execução a cada 30 minutos enquanto houver fila.
