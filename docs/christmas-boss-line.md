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
- **Etapas:** ovos flutuantes por 30 segundos; Geada e Red Line duram pelo
  menos cinco minutos cada. Se o chefe morrer antes, ele desaparece e a
  próxima onda só abre no relógio de cinco minutos (sem drops extras ou
  novo abate). A onda seguinte pode ser atacada imediatamente; a Boss Line
  traz Mewtwo Ancestral. Na Red Line há 28% de chance de variante Black
  Mítica. Os inimigos da arena não podem ser capturados.
- **Balanceamento:** o servidor combina a soma dos níveis do time com o
  score do ranking em escala logarítmica. Na consulta inicial havia 339
  treinadores e os percentis 50/90/99 de nível eram 1/2/2775. Cada ataque
  contribui proporcionalmente à força dos participantes ativos nos últimos
  12 s. O boss tem 10.000 pontos normalizados: 47 por ataque a cada 3 s
  equivalentes de time, ultimate tripla a cada 30 s. São aproximadamente
  9–11 minutos de dano contínuo; pausas ou contra-ataques prolongam a luta.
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
