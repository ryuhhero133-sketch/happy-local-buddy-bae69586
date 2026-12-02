# Main Quest — itens existentes para liberar os matos GBA

**Implementado no Pacote A.** Cada mapa dropa apenas o próprio selo, a 2% por abate. A tabela abaixo é o registro da escolha; a implementação está em `mainQuestSeals.ts`, no motor de drops e na migração de selos.

## Regra proposta

- **1 unidade** do item libera as etapas daquele mapa.
- **2% por abate** dentro do mato do mapa (média de 50 abates).
- O **contador de selo** é consumido ao liberar; a cópia visual do item permanece na mochila. Assim o Cristal Roxo do MP50 também pode ser usado na Forja de Stones.
- O motor de drops já tem o campo `quest` em `src/game/drops.ts`, hoje sem uso. Ele pode fazer o item ignorar o corte global de 65%.
- `GroundDrop` já guarda o mapa de origem, então dá para exigir que o item tenha caído no mato correto.
- Se preferir **não consumir**, será necessário guardar a origem do drop e validar isso no save; é mais complexo e menos seguro.

## Pacote A — seguro para consumir (recomendado)

Todos já têm **arte e ID** no projeto. Cinco cristais, dois cogumelos e uma opção de caverna.

| Mapa | Etapas | Item recomendado | ID | Dropa hoje nesse mato? | Por que |
|---|---|---|---|---|---|
| **MP38** | 1–2 | Cristal Verde | `cr_green` | Não | Floresta, visual limpo, sem outro uso |
| **MP43** | 3–4 | Cristal Amarelo | `cr_yellow` | Não | Rota/estrada, cor âmbar, sem outro uso |
| **MP39** | 5–8 | Cogumelo Marrom | `cog_brown` | Sim, 0,70% (cor aleatória) | Chão de selva, sem outro uso |
| **MP50** | 9–11 | Cristal Roxo | `cr_purple` | Não | Fantasma/psíquico, tema perfeito |
| **MP40** | 12–15 | Cogumelo Laranja | `cog_orange` | Sim, 0,70% (cor aleatória) | Fogo/dragão, sem outro uso |
| **MP45** | 16–17 | Cristal Azul | `cr_blue` | Não | Gelo/água, tema perfeito |
| **MP49** | 18–20 | Cristal Prismático | `cr_prisma` | Não | “Raríssimo e poderoso”, fecha a campanha |
| **MP41** | futura | Cogumelo Vermelho | `cog_red` | Sim, 0,70% (cor aleatória) | Caverna; reservado para etapa futura |

**Vantagem:** nenhum desses itens é usado em outra quest, loja, ovo ou construção. Pode consumir sem travar outro sistema. O Cristal Roxo do MP50 também é o token da Forja de Stones; o contador de selo é separado, então a mesma cópia pode ir para a forja.
**Desvantagem:** os cristais ainda não caem no mato; será preciso criar a regra de drop. Os cogumelos já caem, mas a cor é sorteada; para garantir a cor seria preciso uma regra dedicada.

## Pacote B — temático, usando drops que já existem

| Mapa | Item | ID | Drop atual por abate | Conflito |
|---|---|---|---|---|
| MP38 | Flor | `flor` | 1,43% | Florzinha / Aspectro |
| MP43 | Bronze | `bronze` | 0,67% | Aspectro (etapa 6) |
| MP39 | Chicote Verde | `chicote` | 1,68% | Aspectro (etapa 2) |
| MP50 | Cogumelo Azul | `cog_blue` | 0,70% (cor aleatória) | Nenhum uso direto |
| MP40 | Pepita de Ouro | `pepita` | 1,22% | Aspectro (etapa 8) |
| MP45 | Escamas | `escamas` | 0,23% | Nenhum uso direto |
| MP49 | Pérola | `perola` | 0,39% | Aspectro (etapa 9) |
| MP41 | Pedra | `pedra` | Não | Construção de Land |

**Vantagem:** mais “natural”; vários já caem no mapa.
**Desvantagem:** Flor, Chicote, Bronze, Pepita e Pérola já são entregues em outras quests. Se forem consumidos, o jogador pode ficar preso entre a Main Quest e a outra missão.

## Pacote C — Stones elementais

Tema perfeito, economia cara.

| Mapa | Stone |
|---|---|
| MP38 | Stone Verdejante `stone_grass` |
| MP43 | Stone Ígnea `stone_fire` |
| MP39 | Stone Verdejante `stone_grass` |
| MP50 | Stone Sombria `stone_dark` |
| MP40 | Stone Dragão `stone_dragon` |
| MP45 | Stone Aquática `stone_water` |
| MP49 | Stone Dragão `stone_dragon` |
| MP41 | Stone Elétrica `stone_electric` |

**Problema:** as stones alimentam ovos Black Míticos, rede de cristais, mapas Dark e side quests. Consumir uma stone por mapa pode brigar com a economia. Se não consumir, o jogador pode usar estoque antigo e pular o farm.

## Outros itens que não recomendo

| Item | ID | Motivo |
|---|---|---|
| Buquê | `buque` | Já é quest do Barney; drop de 0,01% no MP38 |
| Chave | `key` | Já cai em qualquer mapa (3% no loot comum) e abre baús |
| Amuleto do Baú | `chest_amulet` | Aumenta spawn de baús; não é selo |
| Certificado | `certificado` | Constrói casa na Land |
| Ticket Ancestral | `ticket_ancestral` | Recompensa valiosa de baú |
| Chave Ruby | `chave_ruby` | Recompensa de ranking |
| Carta de Montaria | `carta_montaria` | Recompensa de evento |
| Pedra | `pedra` | Construção de Land; só usar se não consumir |

## Recomendação

Aprovar o **Pacote A**:

- MP38 `cr_green`
- MP43 `cr_yellow`
- MP39 `cog_brown`
- MP50 `cr_purple`
- MP40 `cog_orange`
- MP45 `cr_blue`
- MP49 `cr_prisma`
- MP41 `cog_red`

Com **1 unidade a 2% por abate**, consumida ao liberar o mapa. O item cai no chão do mato, com brilho de quest; o jogador clica para recolher e a Main Quest libera as etapas daquele mapa.

Se quiser mais difícil: 3 unidades a 2% (média de 150 abates) ou 1 unidade a 1% (média de 100 abates).
