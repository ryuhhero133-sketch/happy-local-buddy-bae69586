# Ilha dos Boss Natalinos — temporada 2026

No Mapa Mundial, **Boss Natalino** abre a entrada pública. Apenas o UUID
Nissan Klow usado por `canSeeTestMaps` recebe o atlas sazonal com a ilha,
o painel de rotas e as duas artes da arena. As rotas existentes mantêm suas
regras de viagem.

- **Ingresso:** 20 Cristais Vermelhos por conta/dia UTC, até 1º de janeiro de
  2027 inclusive. A primeira entrada escolhe a sala do dia: pública, solo
  ou grupo já formado. Reconectar à mesma sala é grátis. Quando a sala
  pública termina, novas entradas públicas criam outra expedição.
- **Mapa navegável:** ao confirmar a entrada, o jogador é levado para
  `christmas_boss_line`, um mapa comum com colisão, caminhada, câmera, auto
  batalha e o Pokémon líder atacando por alcance. Não há painel sobreposto
  de luta. O servidor continua validando cada golpe, cooldown, onda, drop e
  coleta. O líder persegue o chefe e o jogador pode clicar nele ou andar
  pelo cenário; o dano aparece no mapa e a vida é compartilhada pela sala.
- **Ondas de Pokémon:** depois dos ovos, cada onda traz quatro Pokémon
  **normais em tamanho**, animados e fortes, sempre **100 níveis acima do
  líder** do jogador (Geada: Lapras, Cloyster, Dewgong, Gyarados; Red Line:
  Gengar, Charizard, Dragonite, Arcanine). Eles saem do centro, perseguem o
  jogador, usam skills/ataques e têm animação de caminhada em 4 direções.
  O jogador também ataca com o líder no mapa. A vida de cada mob é
  autoritativa no servidor; clicar no inimigo trava o alvo.
- **Tamanho:** somente o Mewtwo Ancestral da Boss Line é gigante. As árvores
  procedurais do mapa foram removidas; ficam apenas as árvores decorativas
  da arte de fundo.
- **Drops no chão:** cada mob derrotado pode deixar Fibra, Cristal Vermelho,
  Fruta do Conhecimento ou caixa épica no chão. Nada vai direto para a
  mochila. Só aparece no chão após o abate e a coleta é manual por
  proximidade, inclusive para VIP.
- **Etapas:** Geada e Red Line duram pelo menos cinco minutos cada. Se os
  quatro mobs forem derrotados antes, eles não reaparecem para farm extra;
  a próxima onda abre no relógio de cinco minutos. Se ainda houver mobs
  quando o relógio fechar, é preciso eliminar os restantes para avançar.
  A Boss Line traz um único Mewtwo Ancestral gigante com 10.000 de vida.
  Na Red Line há 28% de chance de um Charizard Shiny Black Mítico.
- **Balanceamento:** o servidor combina a soma dos níveis do time com o
  score do ranking em escala logarítmica. Cada ataque contribui
  proporcionalmente à força dos participantes ativos nos últimos 12 s.
  O dano base é 47 a cada 3 s equivalentes de time, ultimate tripla a cada
  30 s. Cada onda Geada/Red Line tem 6.000 pontos (1.500 por mob, ~1,5 min
  cada). Ao entrar, o cliente informa o HP máximo do líder e o servidor
  define o HP do Mewtwo como **10× esse valor** (mínimo 1.000, teto 50M);
  o dano do chefe é proporcional ao HP máximo dele para manter a luta longa.
  O líder acerta sempre na raid e o inimigo não desaparece por erro de tier.
- **60% por onda:** ao derrotar o último mob de uma onda, o servidor sorteia
  **60% de chance de concluir**. Se falhar, os mobs da mesma onda voltam
  (sem avançar) e aparece um aviso no HUD. Se concluir, caem no chão os
  melhores prêmios garantidos (2 caixas épicas + fruta + cristais + fibra;
  no boss final, 3 caixas épicas + 2 frutas + cristais + fibra) e a onda
  avança conforme o relógio de cinco minutos. Nada vai direto à mochila.
- **IA:** o boss fixa a metade da arena do participante ativo com maior
  score por ciclo de 18 s. O aviso antecede o contra-ataque: nos últimos
  três segundos, ataques de quem ficou nessa metade causam apenas 15% do
  dano. O score soma dano efetivamente aplicado, sem contar excesso no abate.
- **Chão:** Fibra, Cristal Vermelho, Fruta do Conhecimento e caixa épica.
  A caixa sorteia itens usando o sorteio da missão Shiny 20, excluindo
  Pokémon. O chefe final deixa os quatro tipos. Toque no drop, aproxime-se
  e confirme **Coletar**. A primeira coleta válida vence, inclusive para VIP.
- **Sincronização:** RPC com autenticação, bloqueio da sala, cobrança e
  coleta transacionais na mochila existente. A sala é publicada em Supabase
  Realtime apenas para membros; uma leitura periódica e o envio da posição
  do treinador mantêm a tela coerente mesmo com perda de conexão. O
  contador, a mira congelada do chefe e os prêmios são calculados pelo
  relógio e pelo estado do servidor, não pelo relógio do navegador.
- **Coleta:** os drops aparecem no chão do mapa. Ao clicar em um prêmio,
  o painel inferior oferece **Aproximar** e **Coletar**; VIP não recebe
  coleta automática. A primeira coleta válida vence para todos.

**Teste de integração:** `scripts/christmasRaid.integration.sql`, somente
contas temporárias com `ROLLBACK`. Cobre duas contas, visibilidade por RLS,
versão antiga, reentrada, ondas, ultimate, cooldown e disputa pelo mesmo drop.
