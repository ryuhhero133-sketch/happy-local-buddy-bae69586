# LAND SYSTEM 3.0 — produção ao vivo

## Atualização de 05/12/2026

Ampliação da Central existente, sem resetar saves, propriedades, Pokémon ou estoques:

- **Produção ao vivo**, **Como funciona** (segunda aba) e **Loja e suprimentos**.
- GIFs existentes e sprites 4×4 animados, efeitos aquáticos, mineração de ouro/cristais, barras de tempo e previsões separadas do saldo já confirmado.
- **Equipe simplificada:** a troca aparece no próprio espaço como “programado”, fica bloqueada até o ciclo terminar e não oferece cancelamento pela Central. Os ícones usam molduras quadradas com `object-fit: contain` para não achatar sprites de proporções diferentes.
- **Loja com expansão:** a aba Loja permite abrir a compra de outra Land, respeitando o limite de **3 por conta**, com Comum por 200 e Superior por 10.000 Cristais Vermelhos. O posicionamento continua sendo confirmado na Land Revo.
- **Missões da Land:** nova aba mostra os requisitos dos níveis 2 e 3, o progresso real, quais Pokémon farmar e onde encontrá-los. O painel também explica que é preciso parar a produção/aguardar o ciclo para evoluir.
- **Drops de evolução corrigidos:** Lenha agora cai de Pinsir/Scyther, Fibra também cai de Bulbasaur/Ivysaur, Pedra cai de Pokémon de rocha (Onix, Graveler, Rhyhorn, Rhydon, Sandshrew, Sandslash, Geodude e Golem) e Ferro continua em Magnemite/Magneton. As regras usam a escassez global já existente.
- Estoque de combustível, custo de cada trabalhador e motivo de descanso/pausa visíveis. A Central continua acessível pelo botão Minha Land em qualquer mapa.
- Raros aceitos **somente na mineração de ouro ou descanso**, sem cristais, loot raro ou suporte elemental. Base: 400 ouro/dia na Superior ou 320 na Comum, em quatro ciclos, antes de eventos; custo-base 100 ouro/dia, com desconto da categoria aplicável.
- Catálogo de identidade ampliado para 300 espécies; a raridade elegível é a do indivíduo, não a raridade típica da espécie.
- **Fruta comum +20% XP / 1h** e **Superior +30% XP / 1h**, sem XP instantâneo. Aplicação pela mochila ou Central ao treinador, time, descanso ou Coleção. A fruta não alimenta e não acumula no mesmo alvo.
- Ícone brilhante e tempo restante sobre o treinador (inclusive barco) ou Pokémon líder; o efeito acompanha o indivíduo em trocas de equipe, sem apagar XP de batalhas durante a confirmação.
- Fusão confirmada de **3 comuns + 5.000 ouro → 1 Superior**. Agricultores Shiny Épicos ou superiores podem produzir Superior; agricultores normais não herdam essa chance.
- Ambas as frutas negociáveis no Mercado existente, com custódia, compra e cancelamento protegidos pelo guard de inventário. Não foi criado um mercado paralelo.
- Dois **códigos globais de Cristais Vermelhos**, de uso único: um entrega **200** e outro **12.000** `cr_red`. O repositório guarda somente os hashes; o resgate é atômico, grava `redeemedCodes` e não permite repetição nem recompensa parcial.
- Loja: **Ferramentas 2.000**, **Ração 5.000**, **Manutenção 10.000 ouro**. São pacotes do mesmo estoque operacional, não multiplicadores adicionais nem itens negociáveis. Só debitam após confirmação e são consumidos nos custos dos ciclos.
- **Removida a reserva automática de 20.000 ouro / 200 cristais ao ativar.** Cristais normais são depositados explicitamente; suprimentos existentes continuam na propriedade. Sem combustível, o trabalhador descansa até um próximo ciclo abastecido.
- Captura automática com checklist, botão de configuração rápida, estoque de bolas e catálogo visual dos visitantes.

### Arquivos e validação desta atualização

- `20261205190000_land_live_fruits_and_supplies.sql`: ampliação do motor/RPC/guard/mercado, sem alteração dos saves existentes.
- `20261205200000_land_species_identity_catalog.sql`: catálogo gerado, sem apagar espécies antigas.
- `20261205210000_red_crystal_reward_codes.sql`: dois códigos globais single-use de 200/12.000 Cristais Vermelhos, com apenas hashes versionados.
- `scripts/landLive.integration.mjs`: PostgreSQL/PGlite descartável com as migrations reais; testa Raro, loja, custo explícito, Shiny, buffs, expiração, fusão, custódia e permissões.
- `scripts/landLive.test.mjs`: contratos, receita de fusão, buffs e merge concorrente.
- `scripts/landLiveDb.mjs`, `scripts/landProduction.preview.mjs`: preview isolado, sem credenciais nem contas reais.

Validação final:

- As três migrations foram aplicadas no Supabase `REVO EMERALD BLESSED`, com versões alinhadas aos arquivos locais. Permaneceram **22 propriedades e 13 trabalhadores**; o catálogo passou de 141 para 300 espécies.
- Smoke test remoto executou a RPC oficial em subtransação revertida e verificou que save, propriedades e trabalhadores permaneceram idênticos. Nenhuma fruta/suprimento de jogador foi consumido no teste.
- Os dois códigos de Cristal Vermelho foram aplicados com **0 usos**: 200 e 12.000. Um smoke test transacional sintético verificou os dois valores e o rollback, sem consumir os códigos reais.
- **Testes focados passaram**, incluindo Land, loja/expansão, missões de evolução, drops, merge de save, códigos de cristal, Rotas Continental, níveis, colisão e chegada no mato.
- `landLive.integration.mjs` passou; regressões SQL de Farm Offline, Black Mitic Lab, BLACKMITIC4 e Main Quest passaram com esta atualização carregada.
- `npm run build` passou. Comparação TypeScript com `HEAD`: **202 diagnósticos antes/depois, nenhum novo**.
- Há falhas anteriores fora desta mudança: teste da grade da mochila espera 24 itens, mas a configuração atual usa 30; allowlist de Mercado já difere para `carta_montaria_30`; testes antigos de mapas privados ainda esperam o bloqueio que a publicação das Rotas Continental removeu. Não foram alteradas regras do jogo para satisfazer essas expectativas antigas.
- Advisors com cobertura completa de segurança, desempenho e saúde. O novo RPC autenticado soma **1 aviso esperado** de função `SECURITY DEFINER` pública (86 no total), o mesmo padrão dos RPCs existentes; o `anon` continua sem permissão. Também permanecem [RLS initplan](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan), [índice duplicado](https://supabase.com/docs/guides/database/database-linter?lint=0009_duplicate_index) e [proteção de senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- A interface nova ainda requer **Publicar/Publish no Lovable** e recarregamento dos clientes. O backend já está atualizado.

Os testes de versões anteriores abaixo descrevem a implantação 3.0 original. As regras desta atualização prevalecem sobre os percentuais e a ponte de abastecimento antigos.

## Histórico da implantação 3.0

Implementação sobre a Central existente. A HUD e o desenho visual do painel foram preservados conforme a última orientação.

- Código commitado e enviado para `origin/main` no commit `6e6bb1c1`.
- Migrations `20261204142411_land_production_centre.sql` e `20261205120000_land_system_3.sql` **aplicadas no Supabase remoto** do projeto `REVO EMERALD BLESSED` (`zdeduwsbzupulomxvfmb`) em 04/12/2026, com o histórico remoto alinhado às versões dos arquivos locais.
- 18 propriedades antigas foram importadas como **Superior**, preservando ID, nível, coordenadas e plantações.
- Smoke test remoto: `land_production_action('status')` retornou `ok:true` para um save real e `checkpoint_save` continuou funcionando com o novo guard.
- O frontend ainda depende do deploy/sync do Lovable a partir do commit; a migration já está ativa.

## Arquivos

- Migration aditiva: `supabase/migrations/20261205120000_land_system_3.sql`
- Ajuste de preço da Comum: `supabase/migrations/20261205130000_land_common_price_200.sql`
- Base anterior preservada: `supabase/migrations/20261204142411_land_production_centre.sql`
- Catálogo server-side gerado de `systems.tsx`, `synergies.ts` e `movesets.ts`: `scripts/landSpeciesCatalog.generated.sql`
- Gerador do catálogo: `scripts/generateLandCatalog.mjs`
- Cliente/tipos e merge: `src/game/landProduction.ts`, `src/components/land-production/LandProductionPanel.tsx`
- Compra por categoria, demonstração e HUD: `src/routes/idle.tsx`, `src/components/hud/GameHud.tsx`, `src/components/PokemarktNpcShop.tsx`
- XP temporário de fruta no cliente: `src/game/systems.tsx`, `src/routes/idle.tsx`
- Testes novos: `scripts/landSystem3.integration.mjs`, `scripts/landSystem3Edge.integration.mjs`, `scripts/landSystem3Migration.integration.mjs`

## Regras implementadas no servidor

### Propriedade e compra

- Duas categorias:
  - Comum: **200 Cristais Vermelhos** (preço atualizado em 04/12/2026; antes 3.000), eficiência 80%, armazém 1.500, limite 5 frutas/dia, mineração máxima 320/dia.
  - Superior: 10.000 Cristais Vermelhos, eficiência 100%, armazém 3.000, limite 10 frutas/dia, mineração máxima 400/dia, custos de produção -20%.
- O preço da Comum é atualizado pela migration `20261205130000_land_common_price_200.sql`; o valor é debitado pelo servidor.
- Compra atômica com `FOR UPDATE`, saldo e posição validados no servidor. Não há certificado no servidor 3.0.
- Até três propriedades por conta (limite existente preservado).
- Propriedades antigas recebem categoria `superior` e não são cobradas novamente.
- Nível 1/2/3 continua definindo 2/4/6 espaços. Categoria e nível são independentes.

### Raridade

O servidor classifica o indivíduo pelo save real, não pelo payload:

- Épico: `rarity = epic`.
- Mítico: mítico/mítico brilhante sem tag Black/Ancestral.
- Black Mítico: `safari:black_mitic` e eventos `black_mitic:*`.
- Black Mítico Plus: eventos `black_mitic_plus:*`, `*:plus`, `governante` ou `brilhant`.
- Ancestral: evento `ancestral` ou registro ancestral com 13 traits e espécie do catálogo.

Comuns, incomuns e espécies sem catálogo são rejeitados. Raros agora são aceitos apenas para ouro/descanso. Trabalhadores legados inelegíveis foram movidos para o resgate seguro, mantendo XP, fome, lealdade, energia e traits.

### Ciclo e limites

- Ciclo individual de 4 horas; reconciliação por `clock_timestamp()` do servidor, até 42 ciclos por solicitação.
- Energia máxima 100; trabalho -20; descanso +40.
- Limite de quatro ciclos produtivos por trabalhador e por espaço em janela de 24h definida pelo servidor.
- Limites persistidos fora do save do cliente; trocar trabalhador, equipamento ou dispositivo não zera.
- Trabalhadores em descanso depois de quatro ciclos produtivos; dois ciclos de descanso completam o dia.

### Mineração

Base diária por trabalhador na Land Superior, dividida em quatro ciclos:

| Classe | Cristal Vermelho | Ouro | Cristal normal | Custo ouro/dia | Custo cristal normal/dia | Chance rara |
|---|---:|---:|---:|---:|---:|---:|
| Raro | 0 | 400 | 0 | 100 | 0 | 0% |
| Épico | 2 | 200 | 4 | 500 | 8 | 2% |
| Mítico | 6 | 400 | 8 | 1.000 | 15 | 4% |
| Black | 16 | 800 | 12 | 2.000 | 25 | 8% |
| Black Plus | 16,8 | 840 | 12,6 | 2.000 | 25 | 8% |
| Ancestral | 40 | 2.000 | 25 | 5.000 | 60 | 15% |

- Sinergia Black: 1–2 +5%; 3 +15%; 4 +25%; 5 +35%; 6 +56,25%.
- 6 Ancestrais: ×5/3.
- Apenas o maior bônus elegível; Pokémon no time não contam.
- Limite diário: 400 Superior / 320 Comum; teto aplicado antes do armazenamento.
- O bônus Black Plus está embutido no rendimento próprio (16,8), não é multiplicado novamente na equipe.
- Frações são acumuladas no servidor; a coleta converte inteiros com tolerância de arredondamento e mantém o resto.
- Loot raro usa itens existentes: stones elementais, `cr_prisma`, Great/Ultra Ball. Não foi criado item fictício de semente.

### Combustível

- Estoque `fuel` separado: ouro e cristal normal.
- Custos por ciclo: mineração pela classe, agricultura 300, irrigação 200, defesa 200, treinamento 500 de ouro; Superior aplica 20% de desconto.
- Sem combustível, a atividade não começa e não cobra energia. O trabalhador descansa.
- O abastecimento explícito existe via ação `supply`.
- A antiga ponte de compatibilidade de reserva automática foi removida. Loja e depósito são explícitos; ativar a produção não debita o Banco.

### Agricultura

- Capacidade diária sorteada uma vez por janela e persistida: 3–5 Comum; 5–10 Superior.
- Oito pontos de referência; cada agricultor ativo gera um ponto com bônus de crescimento.
- Bônus combinados: Água 15%/Shiny 25%, Inseto 10%, chuva 15%; limite 45%.
- Planta: +10% de eficiência agrícola.
- Agricultor Shiny Épico ou superior: chance de Fruta do Conhecimento Superior de 15% sem água, 20% com água normal, 25% com água Shiny. A fruta superior substitui a normal, não duplica.
- Teto diário inclui frutas normais + superiores.
- O sorteio não reinicia por refresh, troca de equipe ou dispositivo.

### Frutas

- `knowledge_fruit`: efeito de +20% XP por 60 minutos.
- `knowledge_fruit_superior`: +30% XP por 60 minutos.
- Aplicação ao treinador ou a um Pokémon do time, descanso ou Coleção.
- Servidor recusa aplicar outra fruta enquanto a anterior estiver ativa.
- Efeito não altera XP passivo da Land; no cliente, multiplica XP de aventura do treinador e do pet.
- O antigo ganho instantâneo de XP foi removido.

### Treinamento

- XP usa a curva oficial `20 + 16 × nível²`; treinador `150 + 80 × nível`.
- Potencial diário por classe no Superior: épico 1, mítico 2, black 3, black plus 3,15, ancestral 5 níveis de pet.
- Equipe de treinadores: épico 1, mítico 2, black 3, black plus 3,15, ancestral 4 níveis de treinador/dia.
- Limite por pet: 5 níveis equivalentes/dia; limite da conta: 4 níveis equivalentes/dia entre todas as Lands.
- Common aplica eficiência de 80%.
- XP é aplicado em passos, sem salto de nível.

### Eventos, captura e elementos

- Eventos por ciclo: insetos, seca, desmoronamento, tempestade, ferimento, visitantes, descoberta e chuva.
- Penalidades não destroem recurso guardado; ferimento dura um ciclo; propriedade não fica permanentemente inutilizável.
- Defensores reduzem penalidades; água reduz seca; fantasma reduz invasões; fogo reduz dano.
- A Estação de Captura 2.0 foi preservada: visitantes no fechamento do ciclo, bolas reais, filtros, resgate e chances existentes.
- Suportes usam espaços reais: água/inseto/planta em cultivo, terra em mineração, fogo/fantasma/voador em defesa, elétrico em treino. Bônus iguais não empilham; vale o maior.
- Atração voadora foi registrada em `active_rules`, mas a geração de visitantes ainda usa a atratividade base existente.

## Interface

Na implantação original, o desenho da Central foi preservado. A atualização de produção ao vivo mantém esse estilo e acrescenta abas, animações e detalhamento. Os controles anteriores continuam disponíveis:

- cristal vermelho no card “Cristais” do armazém;
- frutas normais + superiores no card “Frutas”;
- produção de cristal vermelho na previsão de mineração;
- relatório usando o cristal vermelho do ciclo;
- no HUD “Minha Land”, o contador agora mostra Cristais Vermelhos em vez de certificados;
- Pokémon com fome/lealdade zero **entram na Land mesmo assim**; o card mostra a fome e, se precisar, o botão **🍖 Alimentar** usa Morango/Limão na própria propriedade.
- na organização de equipe, Pokémon bloqueados por fome/lealdade aparecem marcados com “🍖 alimentar” e há o botão **Alimentar todos**, que usa Morango/Limão da Mochila e desbloqueia a designação.

A aquisição foi ligada ao modal existente de construção, mantendo o mesmo estilo:

- modal “Comprar Land” com duas opções: Comum (200) e Superior (10.000);
- cada opção mostra eficiência, armazém, frutas/dia, teto de mineração e desconto;
- o botão de posicionar fica bloqueado sem mapa Land Revo ou sem saldo;
- o certificado não é mais exigido nem vendido no Pokémarkt;
- sem Land, o modal mostra o aviso de **modo demonstração** e permite visualizar as categorias e comprar, mas não inicia atividades.

A nova aba Loja e suprimentos substitui a ponte automática de combustível. As duas frutas têm uso/fusão pela mochila e pela Central e negociação no Mercado.

## Testes executados

Sequencialmente, em PostgreSQL/PGlite local, com as migrations 2.0 e 3.0:

- Compra Superior (10.000) e Comum (200), saldo insuficiente, limite de três propriedades e débito em Cristal Vermelho.
- Bloqueio de raridade abaixo de Épico.
- 6 Épicos = 12; 6 Míticos = 36; 6 Black = 150; 6 Black Plus = 157,5; 6 Ancestrais = 400 (arredondamento de coleta).
- Eficiência Comum de 80% e teto de 320.
- Consumo exato de combustível e bloqueio sem combustível/sem energia.
- Armazém cheio preservando recompensas e bloqueando trabalho.
- Limite por espaço sobrevivendo à troca de trabalhador.
- Versão antiga/requisição paralela recusada.
- Coleta duplicada sem duplicar Cristal Vermelho.
- Fruta 10%/20%, duração de 60 min, expiração, bloqueio de acúmulo e ausência de XP instantâneo.
- Treinamento e teto de 4 níveis de treinador entre ciclos e entre múltiplas Lands.
- Agricultura Comum/Superior e teto de 5/10 frutas.
- Eventos automáticos sem apagar recursos, com textos de evento em UTF-8 correto.
- Preservação de propriedade antiga e envio de trabalhador comum ao resgate com XP/fome/energia.
- Compra 3.0 no cliente sem certificado, com categoria explícita e as duas opções; Pokémarkt sem certificado de Land.
- Designação de Pokémon com fome/lealdade zero permitida; ação **feed** dentro da Land consome Morango/Limão e atualiza fome/lealdade do trabalhador.
- Botão **Alimentar todos** no painel de equipe, com consumo real de Morango/Limão e desbloqueio de fome/lealdade.
- Preview local da Central compilado e aberto contra o banco PostgreSQL local, com estado e eventos legíveis.
- Smoke test remoto com save real: RPC `status` ok, guard de save ok, 18 Lands antigas preservadas como Superior e `checkpoint_save` ainda aceito.
- Regressões SQL: Farm Offline, Black Mitic Lab, BLACKMITIC4 e Main Quest continuam passando com a migration 3.0 carregada.

### Comandos

```powershell
$env:PGLITE_MODULE="C:/caminho/temporario/node_modules/@electric-sql/pglite/dist/index.js"
node scripts/landSystem3.integration.mjs
node scripts/landSystem3Edge.integration.mjs
node scripts/landSystem3Migration.integration.mjs
node scripts/landLive.integration.mjs
node scripts/gameSql.integration.mjs
node --test scripts/landLive.test.mjs scripts/landProduction.test.mjs scripts/landCheckpointSync.test.mjs scripts/gameRestart-save.test.mjs scripts/landCertificate.test.mjs scripts/hud-personalization.test.mjs
```

## Riscos econômicos e pendências

1. **Saldos e previsões.** Barras animadas não distribuem materiais por segundo. Os ganhos só são confirmados no fechamento do ciclo e coletados pela API.
2. **Abastecimento.** Comprar/depositar durante um ciclo não o reinicia. Trabalhadores sem combustível nesse ciclo descansam e tentam novamente no próximo.
3. **Armazém.** Ouro e cristal normal são armazenados para coleta, mas não contam no limite de unidades de alto valor (cristal vermelho, frutas e loot). Isso evita que 6 mineradores parem por causa do ouro, mas não é uma interpretação literal de “todas as unidades”.
4. **Itens raros.** Não existe item de “semente” no catálogo atual; foram usados stones, minérios/cristal prismático e bolas existentes. Nenhum item novo foi inventado.
5. **Atratividade voadora.** O bônus é registrado, mas a geração de visitantes ainda usa a atratividade base da tabela antiga.
6. **Black/Ancestral** dependem da tag `event` e do catálogo server-side. Registros antigos sem tag podem ser classificados como míticos se não tiverem traits/espécie suficientes; o catálogo deve ser regenerado quando novas espécies forem adicionadas.
7. **Typecheck global** do projeto continua com erros preexistentes (`lucide-react`, espécies, legado); a migration foi validada por execução real no banco, não por `tsc`.
8. **Deploy do cliente.** A migration já está aplicada no Supabase. Clientes antigos continuam compatíveis com o guard — `checkpoint_save` foi testado com um save real —, mas o painel 3.0 só aparece depois que o Lovable publicar o commit. O deploy deve ser coordenado para os jogadores recarregarem e receberem o bundle novo.
### Correção de nível do treinador em 18/12/2026

O gatilho de tetos do save rodava antes da resolução do `INSERT ... ON CONFLICT DO UPDATE` usado pelo salvamento automático. Assim, todo upsert comparava o nível recebido com o nível 1 e limitava o treinador existente a 5.001. A Land e a fruta devolvem o retrato oficial do save; ao aplicar esse retrato, o cliente reduzia o nível exibido. O gatilho agora usa o nível da linha existente também no caminho de upsert, e o merge da Land nunca reduz o nível/XP local abaixo do progresso já confirmado.

### Atualização: seis propriedades e tickets

O limite atual é de **6 Lands por conta**, incluindo as antigas. A loja vende tickets Comuns por 200 Cristais Vermelhos e Superiores por 10.000. Cada construção consome um ticket da categoria somente após validar a posição. O pacote global de expansão entrega 6 tickets Superiores e 30.000 Cristais Vermelhos na mochila, mesmo para contas que já têm propriedades.

A **Gruta dos Míticos** mostra trabalhadores, candidatos da coleção e a produção-base por trabalhador (8 vermelhos, 500 ouro e 10 cristais normais por quatro ciclos produtivos). A fila da equipe é aplicada depois de contabilizar o ciclo e antes de iniciar o próximo. Cancelar uma substituição devolve o candidato ao resgate; **Coletar tudo** o envia à coleção.
