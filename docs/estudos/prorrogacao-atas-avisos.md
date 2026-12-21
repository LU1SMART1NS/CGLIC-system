# Avisos e tarefas de prorrogação das atas

Estudo de 21/12/2026. Pergunta: por que os gestores recebem avisos de prorrogação que não cabem (ata já prorrogada, ata que não pode mais ser prorrogada) e se é melhor perguntar ao gestor antes de criar as tarefas. Só leitura: nada foi gravado.

Regra legal: a ata vale até 1 ano e pode ser prorrogada uma vez, por igual período, com vantajosidade comprovada (Lei 14.133, art. 84). Teto de 2 anos.

## De onde vêm os avisos

| Origem | Onde aparece | Quando nasce | Confere se a ata ainda pode prorrogar? |
|---|---|---|---|
| Lembrete "Planejamento de Prorrogação da Ata (180d)" (`centralPrazosService`, `ataActionQueueService`) | Ata 360, linha do tempo, contagem de vencidas da Visão Geral | Toda ata que vence em até 180 dias | **Não.** Olha só a data do fim. |
| Lembrete "Alerta de Exaustão de Vigência (90d)" | Os mesmos | Toda ata que vence em até 180 dias | Não precisa: avisa o fim de qualquer ata. Para a ata no 1º ano que vai ser prorrogada, é ruído. |
| Módulo automático "Prorrogação e reajuste" (`candidatos_plano_automatico`, migration 225) | Plano de gestão da ata, Início, números do menu | 180 dias antes do fim, ata gerenciada | Sim (vigência ≤ 370 dias e nenhum termo no PNCP). Mas cria as 13 tarefas sem perguntar e **não as fecha quando a ata é prorrogada**. |

## Medição no banco (21/12/2026)

**Lembretes na tela.** 139 atas vigentes; 87 vencem em até 180 dias (85 gerenciadas, 2 adesões). Todas recebem os 2 lembretes.

| Atas que vencem em até 180 dias | Atas | O lembrete de prorrogação cabe? |
|---|---|---|
| Já prorrogadas (termo no PNCP) | 54 | Não |
| Já prorrogadas (vigência de 2 anos, termo não lido) | 3 | Não |
| Adesão (SENASP é carona) | 2 | Não: quem prorroga é o gerenciador |
| No 1º ano, sem termo | 28 | Talvez: depende da decisão de prorrogar |

**59 das 87 (68%) recebem um lembrete de prorrogação que não cabe**, e como o prazo de 180 dias já passou, ele aparece como **atrasado**.

**Tarefas do plano automático.** 33 módulos de prorrogação (32 automáticos, 1 manual), 429 tarefas: 382 pendentes, 34 concluídas, 13 "não se aplica". **67 tarefas já vencidas.**

- 25 módulos automáticos nunca foram tocados (13 pendentes, nenhuma concluída) = 325 tarefas.
- Um único pregão tem 13 atas (00006 a 00020/2026, 00025 e 00027): 15 módulos, cerca de 195 tarefas. Só 2 das 13 tarefas do módulo valem para o pregão inteiro; as outras se repetem em cada ata.
- Já prorrogadas com tarefas abertas: 00070/2025 (3), 00073/2025 (3) e 00077/2025 (9; vigência já vai a 29/12/2027, mas o termo não foi lido do PNCP). A fonte só fecha a tarefa "Publicar o termo aditivo"; o resto fica aberto.
- Vencem em 26/12/2026 sem nada concluído: 00074/2025 e 00075/2025 (13 pendentes cada). Ou não vão ser prorrogadas, ou o trabalho foi feito fora do sistema; o sistema não sabe qual.

## Proposta

A ideia do usuário confere com os números: o sistema não sabe se a ata vai ser prorrogada; quem sabe é o gestor. Perguntar primeiro e só então criar as tarefas.

- **D1. Lembrete só quando ainda pode prorrogar.** Sai o lembrete de prorrogação da ata prorrogada (termo no PNCP ou vigência acima de 370 dias), da ata de adesão e da ata em que o gestor respondeu "Não". Na ata no 2º ano fica só o aviso de fim de vigência (planejar a nova compra). Tira 59 lembretes hoje.
- **D2. Pergunta no lugar do módulo.** Aos 180 dias, o plano automático põe uma pergunta: "A ata vence em dd/mm. Vai prorrogar?"
  - **Sim:** aplica o módulo "Prorrogação e reajuste" com os prazos contados do fim da vigência, como hoje.
  - **Não:** pede o motivo (nova licitação, saldo esgotado, fornecedor não aceita, preço não vantajoso, outro) com justificativa. Fecha o ciclo; sobra só o aviso de fim de vigência.
  - **Ainda não sei:** pergunta de novo em 30 dias. A partir de D−120 (data da consulta ao fornecedor), a pergunta vira aviso amarelo.
  - Usa o mecanismo de pergunta da etapa que já existe (`pergunta_etapa`, migration 225).
- **D3. Uma resposta por pregão.** Quando várias atas são do mesmo pregão, a pergunta abre com todas marcadas e o gestor desmarca as exceções. As tarefas "do pregão" continuam valendo para todas.
- **D4. A prorrogação fecha o módulo.** Se a vigência aumentar (sincronização) ou o termo chegar do PNCP, as tarefas abertas até a publicação do termo são fechadas pela fonte, com o dado achado. Ficam abertas só as do reajuste (apostila), que vêm depois. Resolve 00070, 00073 e 00077.
- **D5. Limpeza do que já existe.** Os 25 módulos automáticos nunca tocados (325 tarefas) voltam a ser só a pergunta. Os módulos com trabalho feito ficam como estão. O módulo manual (00025/2026) também fica.

Para aplicar: uma migration (pergunta, resposta com motivo, fechamento pela vigência, limpeza dos 25 módulos com ensaio) e mudanças nas telas (lembretes, pergunta no Início e na Ata 360, resposta em lote por pregão).

## Pendências do usuário

1. Aprovar D1–D5 ou ajustar.
2. Os motivos do "Não" e o prazo para perguntar de novo depois de "Ainda não sei" (proposta: 30 dias).
3. Quem responde: o gestor da ata, como hoje no plano, ou também o coordenador.
4. Fazer o mesmo nos contratos? O módulo "Prorrogação do contrato" já filtra pelo campo "prorrogável" e, nas compras, pelas faturas. Não foi medido aqui.
