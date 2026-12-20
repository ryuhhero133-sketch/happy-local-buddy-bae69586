# Ilha dos Boss Natalinos — temporada 2026

No Mapa Mundial, **Boss Natalino** abre a entrada pública. Apenas o UUID
Nissan Klow usado por `canSeeTestMaps` recebe o atlas sazonal com a ilha,
o painel de rotas e as artes da arena. As rotas existentes mantêm suas regras.

## Entrada e tempo
- **Ingresso e limite diário:** até **3 entradas por conta/dia**, com reset
  à **meia-noite de Brasília (America/Sao_Paulo, UTC-3)**, até 1º
  de janeiro de 2027. **Todas as entradas custam 300 Cristais Vermelhos**
  (1ª, 2ª e 3ª). O evento só aceita novas entradas das **17h às 18h**,
  **20h às 21h** e **22h às 23h** no horário de Brasília; salas já iniciadas
  continuam até o fim do tempo/expediente. Após as 3 entradas do dia, só
  depois do reset à meia-noite. Cada nova entrada abre uma nova
  expedição (ou entra na sala pública ativa do momento); recarregar a página
  dentro do mapa usa `status` e não cobra. A 4ª entrada do dia é recusada.
  A conta **Nissan Klow** (`16d47359-8fbb-4a81-9596-918b2d53b75b`) é isenta
  de todas as taxas, inclusive nas tentativas extras, validado no servidor.
- **Modos:** pública (jogadores entram na mesma sala e se veem no mapa),
  grupo já formado ou solo. Cada jogador aparece com o **avatar real do
  perfil** (`profiles.avatar_url`, skins como Goku, Vegeta, etc.) em uma
  moldura iluminada, além do nome, score, HP do Pokémon líder e espécie líder
  sincronizada; a própria conta tem destaque verde.
- **Timer total:** cada sala tem **20 minutos** (`expires_at`). Ao acabar, a
  sala vai para o estado 6 (`Tempo esgotado`), não permite mais atacar e
  ainda deixa coletar os prêmios que já estão no chão.
- **Mapa navegável:** não há painel de luta sobreposto. O cenário real tem
  câmera, caminhada, ataques do líder no mapa e animação de caminhada em
  4 direções. As árvores procedurais do mapa foram removidas.

## Ondas e balanceamento
1. **Geada:** Lapras, Cloyster, Dewgong, Gyarados.
2. **Red Line:** Gengar, Charizard, Dragonite, Arcanine.
3. **Black Mítica:** sempre aparece ao concluir a Red Line; nova onda inteira
   com Charizard Shiny, Gengar Shiny, Dragonite Shiny e Gyarados Shiny.
4. **Boss Line:** Mewtwo Ancestral.
5. **Vitória:** loot final no chão.
6. **Tempo esgotado.**

- **Tamanho e nível:** somente o ancestral final é gigante, agora com tamanho
  reduzido (`editorSizePercent` 160 em vez de 220, ~7x em vez de 10x). As
  ondas são normais em tamanho e sempre **100 níveis acima do líder**, se
  movendo, usando skills e atacando de volta.
- **Ancestral raro:** o boss final é Mewtwo Ancestral em 85% dos casos; em
  15% aparece raramente Dragonite Ancestral ou Lugia Ancestral Shiny.
- **Apelação do servidor:** 20% dos golpes do jogador são resistidos (dano
  pela metade), 25% das telegrafias viram **FÚRIA** (raio 27 em vez de 20) e
  o ciclo de skills é de 20 em 20 segundos. Vale para solo e grupo.
- **Vida do boss:** ao entrar, o cliente informa o HP máximo do líder; o
  servidor define o Mewtwo com **10× esse HP** (mín. 1.000, teto 50M). O dano
  básico é proporcional (~0,68% do HP do boss por golpe) para manter a luta
  longa; ultimate multiplica por 3. Ondas têm 6.000 pontos (1.500 por mob);
  Black Mítica tem 5.000 pontos.
- **Conclusão por onda:** ao matar os mobs, o servidor sorteia **50% no modo
  solo** e **60% nos modos público/grupo**. Falhou: a mesma onda volta. Passou:
  os melhores prêmios garantidos caem no chão (2 caixas épicas + Fruta +
  Cristais + Fibra; no boss final, 3 caixas + 2 frutas + cristais + fibra) e a
  onda avança (imediatamente se já passou dos 5 min da onda, ou no relógio).
- **Nada vai direto à mochila:** todos os drops de abate e de conclusão ficam
  no chão e são coletados por proximidade, inclusive para VIP.

## Skills em área e dano crítico
- A cada ciclo de 20 segundos, o servidor escolhe o participante ativo com
  maior score e marca uma área **redonda** de raio 20 por **3 segundos**.
- A skill é compartilhada pela sala e aparece para todos como círculo pulsante
  com tema elemental (Gelo, Fogo, Black Mítica e Ancestral), nome e contagem
  regressiva. O alvo usa a posição do Pokémon líder no mapa; andar tira o
  Pokémon da área.
- Quem estiver dentro da área no impacto vira alvo de **CRITICAL** e fica com
  **30% de vida** do líder, além de perder 4% do ouro do treinador; quem saiu
  antes do impacto não toma dano. O servidor guarda a sequência de cada crítico
  para aplicar novamente mesmo depois de cura.
- Os ataques e ultimates dos participantes também geram evento de combate
  compartilhado (`combat_event`) e todos veem score, HP e golpes em tempo real.
- **Ataque cooperativo:** jogadores na mesma sala atacam os mesmos mobs pelo
  ID compartilhado. O dano agora é aditivo: cada atacante ativo contribui com
  `75% + 25% × poder/total ativo` do dano base, então dois jogadores derrubam
  a vida compartilhada quase 1,75× mais rápido e quatro quase 3,25× (solo
  continua 1×). A resistência aleatória de 20% e a FÚRIA de 25% continuam.
- Quando um inimigo está com 25% ou menos de vida, uma luz vermelha pisca nele.
  O HUD fica compacto no topo, com placa/ranking recolhíveis, e os drops no
  chão usam ícones da mochila/loja com moldura e brilho.

## Ranking e recompensa de 7 dias
- O ranking do evento soma o score de todos os dias do participante e mostra
  o Top 10 global no HUD (`ranking`), além do placar da sala.
- A ação `weekly` do RPC resgata uma recompensa a cada **7 dias** (cooldown
  por conta) conforme a posição no ranking:
  - 1º: 1 Master Ball, 3 Frutas, 300 Cristais Vermelhos, 3 Orbes de XP Maior,
    5 Stones Dracônicas, 50 Fibras e 1 Ticket Ancestral.
  - 2º–3º: 1 Master Ball, 2 Frutas, 200 Cristais, 2 Orbes Maiores,
    3 Stones Dracônicas e 30 Fibras.
  - 4º–10º: 1 Fruta, 100 Cristais, 1 Orbe Maior, 2 Stones e 20 Fibras.
  - Demais: 1 Fruta, 50 Cristais e 15 Fibras.
- Não há captura de Pokémon no evento.

## Surpresas da temporada

- **Neve mágica:** ao criar uma sala do evento, o servidor define
  `weather = 'snow'` e `weather_until = started + 30 minutos`. O mapa mostra
  flocos de neve, tinta gelada e o HUD exibe o tempo restante da neve. Salas
  ativas no momento da atualização também receberam a neve.
- **Pokémon surpresa:** as ondas 1, 2 e 3 ganham um quinto inimigo sorteado
  entre `dragonite_primitive`, `mega_charizard`, `charizard_mega_x`,
  `dragonite_ancestral`, `lugia_shiny_ancestral`, `snorlax_mythic`, `tyranitar`,
  `gengar` e `lucario`. O HP total da onda é preservado: o surpresa fica com 20%
  e os quatro inimigos normais dividem os 80% restantes.
- **Ancestral ou Black Mítico:** cada surpresa nasce com `variant = ancestral`
  ou `black_mitic` (50/50), exibindo a mesma aura real do líder (halo dourado,
  órbitas e estrelas para ancestral; aura roxa/preta para Black Mítico) e uma
  etiqueta no mapa. O HUD anuncia a surpresa enquanto ela estiver viva.

- **Materiais de evolução da Land:** todo Pokémon do evento (ondas 1–4 e o
  surpresa) carrega `metal_drop = true` e derruba **Ferro (metal) garantido**.
  Pedra e Lenha têm chance de cair de cada abate e também são garantidas na
  conclusão da onda, junto com Fibra; o Ferro cai em 1–2 unidades por coleta.
  No mapa, um balão dourado com o ícone de Ferro aparece na cabeça do Pokémon,
  no mesmo estilo do balão de Morango que alimenta o líder, avisando que ele
  vai dropar metal.
- **Baús com sprites reais:** ondas 1–3 derrubam **Baú Verde**
  (`chest_green`, loot verde) e a onda do boss derruba **Baú Roxo/Épico**
  (`chest`, loot épico). No chão os dois usam os sprites `bau_verde.webp` e
  `bau_epic.webp` em destaque, com o nome correto ao selecionar e ao coletar.

## Implantação
Migrations aplicadas: `20261215014015_christmas_raid_skills_rank`,
`20261215014115_christmas_raid_skills_fix` e
`20261215014454_christmas_raid_skill_seq`. As funções são `SECURITY DEFINER`
com `search_path=''`, RLS nas tabelas privadas e grants apenas para
`authenticated`. A sala continua publicada em Supabase Realtime apenas para
membros; polling de 1,5 s recompõe perda de conexão. Testes sintéticos no
banco usam contas temporárias e `ROLLBACK`.
