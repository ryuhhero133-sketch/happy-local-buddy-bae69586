# Ilha dos Boss Natalinos — temporada 2026

No Mapa Mundial, **Boss Natalino** abre a entrada pública. Apenas o UUID
Nissan Klow usado por `canSeeTestMaps` recebe o atlas sazonal com a ilha,
o painel de rotas e as duas artes da arena. As rotas existentes mantêm suas
regras de viagem.

- **Ingresso:** 20 Cristais Vermelhos por conta/dia UTC, até 1º de janeiro de
  2027 inclusive. A primeira entrada escolhe a sala do dia: pública, solo
  ou grupo já formado. Reconectar à mesma sala é grátis. Quando a sala
  pública termina, novas entradas públicas criam outra expedição.
- **Etapas:** ovos por 30 segundos; Geada e Red Line por pelo menos cinco
  minutos cada (o abate seguinte avança a onda); Boss Line com Mewtwo
  Ancestral. Na Red Line há 28% de chance de variante Black Mítica por
  reposição. Os inimigos da arena não têm ação de captura.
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
  Realtime apenas para membros; uma leitura periódica recompõe a tela em
  caso de perda da conexão. A vida e os prêmios não dependem do relógio do
  navegador.

**Teste de integração:** `scripts/christmasRaid.integration.sql`, somente
contas temporárias com `ROLLBACK`. Cobre duas contas, visibilidade por RLS,
versão antiga, reentrada, ondas, ultimate, cooldown e disputa pelo mesmo drop.
