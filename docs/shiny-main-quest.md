# Caçadores do Brilho — Main Quest shiny

## Escopo

Prévia exclusiva de Nissan Klow (`16d47359-8fbb-4a81-9596-918b2d53b75b`), conferida também nas RPCs. Não libera a interface nem os novos prêmios para outras contas. A saga dos NPCs e as 20 capturas antigas não são reiniciadas ou substituídas no save.

20 missões sequenciais, uma captura nova por missão, sem repetição diária. Concluir concede Cristais Vermelhos **uma vez por missão**: 200 com VIP ativo na confirmação, 25 sem VIP. Segue a regra de VIP ativo já usada pelo jogo (`goldMultUntil > horário do servidor`), incluindo VIP normal e GOLD; não existe parâmetro de VIP enviado à RPC.

O alvo deve estar salvo na Coleção, time ou descanso, com a espécie shiny exata, mapa correto e `captureSource: "gba_grass"`. Ovos, códigos, compras, Pokémon-premiação, capturas anteriores à etapa e UIDs já utilizados não contam. A captura não é consumida.

## Os novos alvos

Todos os nomes abaixo são **shiny** e possuem encontro configurado, stats e spritesheet existente.

| Missões | Mapa público | Alvos em ordem |
|---|---|---|
| 1–2 | MP38 | Pikachu, Bulbasaur |
| 3–4 | MP43 | Abra, Squirtle |
| 5–8 | MP39 | Tauros, Scyther, Pinsir, Kangaskhan |
| 9–11 | MP50 | Ditto, Gengar, Alakazam |
| 12–15 | MP40 | Arcanine, Dratini, Snorlax, Dragonair |
| 16–17 | MP45 | Vaporeon, Lapras |
| 18–20 | MP49 | Gyarados, Charizard, Dragonite |

Charizard Shiny é o encontro especial de nível 90 liberado pelo marco de 500 abates no MP49. Dragonair Shiny também pode surgir no especial de 1000 abates, mas sua missão exige MP40. Dragonite Primitive não é shiny e não faz parte dos objetivos.

## Selos dos matos

Cada mapa tem **um item-selo próprio**, com 2% de drop por abate no mato correspondente. O item também entra na mochila; o contador de liberação fica em `mainQuestSeals[mapa]`.

| Mapa | Item | Selo | Etapas liberadas |
|---|---|---|---|
| MP38 | Cristal Verde | Selo da Promessa | 1–2 |
| MP43 | Cristal Amarelo | Selo da Trilha | 3–4 |
| MP39 | Cogumelo Marrom | Selo da Selva | 5–8 |
| MP50 | Cristal Roxo | Selo Espectral | 9–11 |
| MP40 | Cogumelo Laranja | Selo Ancestral | 12–15 |
| MP45 | Cristal Azul | Selo da Geada | 16–17 |
| MP49 | Cristal Prismático | Selo do Dragão Glacial | 18–20 |
| MP41 | Cogumelo Vermelho | Selo da Caverna | futura |

A primeira missão de cada mapa exige o selo; ele é consumido pelo servidor e as missões seguintes do mesmo mapa reutilizam a liberação. Capturas anteriores ao selo continuam válidas: o jogador pode capturar o shiny e depois farmar o selo para concluir.

O Cristal Roxo do MP50 é o mesmo item usado como token da Forja de Stones. Ele também cai como recurso normal no MP50 para todas as contas (aprox. 2%), então a forja não depende da prévia. Como a liberação usa o contador de selo, o jogador pode usar a cópia da mochila na forja sem perder a liberação.

## Cristais na missão

Cada etapa mostra o ícone do **Cristal Vermelho** e o valor projetado: **+200** com VIP ativo ou **+25** sem VIP. O valor confirmado do servidor substitui a projeção quando a etapa é concluída. O mesmo ícone aparece no resumo “BAÚS & CRISTAIS”.

## Forja de Stones e mercado

- **Mercado:** a moeda Safira foi substituída por **Cristal Vermelho** (`redcrystal`); a oferta antiga em Safira foi devolvida ao vendedor. Ouro e Cristal azul continuam.
- **Forja de Stones:** 10 stones iguais + 5 Cristais Vermelhos + 1 Cristal Roxo, com 60% de sucesso. O resultado é outra Stone elemental aleatória; falha também consome os materiais. O botão **Forja** do menu abre a tela; a aba **Fusão** do livro continua como atalho.

## Os mapas das 20 capturas antigas

As antigas dicas “Mapa 01–08” eram números de **zona de encontros**, não MP1–MP8. A UI agora apresenta o nome público correto.

| Zona | Mapa | Capturas antigas |
|---|---|---|
| 1 | MP38 | Bulbasaur, Pikachu |
| 2 | Sem mapa GBA vinculado | Charmander, Eevee |
| 3 | MP43 | Squirtle, Abra, Growlithe |
| 4 | MP39 | Scyther, Pinsir, Kangaskhan |
| 5 | MP50 | Gengar, Alakazam, Ditto |
| 6 | MP40 | Snorlax, Arcanine, Dratini, Dragonair |
| 7 | MP45 | Lapras |
| 8 | MP49 | Gyarados, Dragonite |

Nenhum mapa novo foi inventado ou vinculado à zona 2.

## Shinies que podem nascer nos matos

Lista cruzada entre `GRASS_ZONES`, os mapas vinculados e os assets `_shiny.png`. Todos os nomes desta seção indicam a variante shiny:

- **MP38:** Pidgey, Rattata, Caterpie, Weedle, Spearow, Nidoran♀, Nidoran♂, Pikachu, Bulbasaur.
- **MP43:** Ekans, Sandshrew, Mankey, Meowth, Pidgeotto, Raticate, Growlithe, Vulpix, Abra, Squirtle.
- **MP39:** Nidorina, Nidorino, Gloom, Weepinbell, Parasect, Venomoth, Doduo, Tauros, Pinsir, Scyther, Kangaskhan.
- **MP50:** Gastly, Drowzee, Grimer, Koffing, Haunter, Kadabra, Hypno, Ditto, Gengar, Alakazam.
- **MP40:** Machoke, Graveler, Onix, Marowak, Rhyhorn, Rhydon, Machamp, Arcanine, Dratini, Dragonair, Snorlax.
- **MP45:** Seel, Shellder, Horsea, Staryu, Dewgong, Jynx, Cloyster, Starmie, Vaporeon, Lapras.
- **MP49:** Dewgong, Cloyster, Jynx, Starmie, Vaporeon, Dragonair, Lapras, Gyarados, Dragonite; mais Charizard e Dragonair nos especiais por abates.
- **MP41:** Sandshrew, Ekans, Onix.

Spawn não foi alterado: 1,2% por spawn elegível, pity de 10% após 220 abates sem shiny, além do peso de cada espécie. Isso não representa a chance de uma espécie específica por spawn.

## Captura difícil

Vale globalmente para shinies nos oito mapas GBA, mesmo sem a missão ativa. Chance-base limitada a 2%, antes dos modificadores já existentes de 0,7 global e 0,5 para shiny: teto usual de **0,7% por tentativa**. Chances especiais que já eram menores permanecem menores.

Charizard/Dragonair Shiny do MP49 mantêm a exigência de Ultra Ball e as bases 0,4%/0,3%, agora também no modo manual. Master Ball continua garantida em alvos não abissais. Não altera spawn, raridade dos indivíduos, captura de normais, farm nem os outros mapas.

## Baús novos

1 baú por missão: Verde nas três primeiras de cada capítulo, Épico na quarta. Total: 15 Verdes e 5 Épicos. Cada baú entrega **um** prêmio:

| Categoria | Baú Verde | Baú Épico |
|---|---:|---:|
| 1 Master Ball | 3% | 3% |
| 20 Ultra Balls | 25% | 25% |
| 1 Orb de XP | 15% (Menor) | 20% (Maior) |
| 1 Livro de ATK | 10% (normal) | 17% (Arcano) |
| 1 carta de montaria de 30 dias | 5% | 8% |
| 1 Pokémon normal, nv. 1, sem estrelas extras | 4% | 7% |
| 1 Stone elemental aleatória | 38% | 20% |
| **Total** | **100%** | **100%** |

Master Ball é a categoria menos provável. Dentro da categoria Pokémon, Bulbasaur, Charmander, Squirtle e Eevee têm pesos iguais. Dentro de stones, Planta/Fogo/Água/Elétrica/Sombria/Dragão têm pesos iguais. Essas subespécies/subtipos não são categorias de 3% cada.

Cristais são bônus separado, não participam do sorteio. Montaria chega como carta na mochila, sem ativar ou gastar seus 30 dias automaticamente. Pokémon chega à Coleção com raridade `uncommon`, sem traits nem estrelas extras.

## Persistência e limites de segurança

Migrações aditivas: `20261202002449_shiny_main_quest_capture_chests.sql` e `20261202112629_shiny_main_quest_map_seals.sql` (versões alinhadas ao registro remoto).

- Tabelas privadas com RLS e sem permissões diretas para jogadores.
- RPCs conferem `auth.uid()`, a conta de prévia, versão do checkpoint, missão ativa e evidência salva.
- Save e progresso são bloqueados em ordem consistente; moedas, prêmio e avanço são transacionais.
- Chaves únicas impedem repetir missão, baú ou UID de captura.
- Sorteio só no servidor; se mochila/Coleção estiver cheia, o prêmio reservado permanece o mesmo no retry.
- Falha de confirmação exige recarregar o estado oficial, sem concessão otimista local.
- Não há polling novo, testes em contas competitivas nem cópia de saves reais para fixtures.

**Limitação:** combate, metadados de captura e buffs VIP do save ainda vêm do motor cliente existente. O novo registro garante ordenação e resgate único, mas não transforma esses sistemas em provas autoritativas de batalha ou de aquisição de VIP. Uma auditoria/reescrita geral do anti-cheat não faz parte desta alteração.

Advisors anteriores à mudança já apontavam funções legadas com [search path mutável](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable), [execução anônima de SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) e [proteção de senhas vazadas desativada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Não foram alterados fora do escopo.

As novas RPCs usam `SECURITY DEFINER` de forma intencional para atualizar o registro privado e o save do próprio usuário. São restritas a autenticados, com search path vazio e gate explícito; o [aviso para chamadas autenticadas](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) deve ser revisado com esse contexto. Tabelas privadas sem policies são intencionais: jogadores não recebem acesso direto.

Os avisos informativos de [RLS sem policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) e [índice ainda sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) são esperados nas tabelas privadas e no índice de FK recém-criados. Nenhum novo aviso de FK sem índice ou função anônima foi introduzido; os checks de saúde não retornaram ocorrências.

## Validação desta entrega

- 86 testes unitários/regressões aprovados, incluindo selos, mercado e forja.
- 18 testes de navegador aprovados, incluindo 320×568, 667×375, 1024×600, 1366×634, a prévia do mercado e a aba Fusão dentro do livro.
- 4 suítes SQL locais aprovadas, incluindo as 20 missões e as regressões de farm/loja/códigos.
- Build de produção isolado da interface aprovado.
- Verificação remota apenas de catálogo, permissões e bloqueio anônimo; nenhum jogador sintético ou prêmio de teste foi criado em produção.

A checagem TypeScript ampla ainda encontra erros anteriores no projeto (tipos de espécies, integrações e outros componentes). A checagem focada não encontrou erros nos novos arquivos/interface. O build completo local continua limitado pelos recursos da máquina; esta não é uma declaração de que toda a base está livre de erros de tipos.
