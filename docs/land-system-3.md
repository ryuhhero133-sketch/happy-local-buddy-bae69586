# LAND SYSTEM 3.0 — relatório de implementação

## Estado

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

Comuns, incomuns, raros e espécies sem catálogo são rejeitados. Trabalhadores legados inelegíveis foram movidos para o resgate seguro, mantendo XP, fome, lealdade, energia e traits.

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
- **Ponte de compatibilidade:** como a HUD atual não tem uma tela de combustível e foi solicitado não alterar a interface, ao apertar **Ativar produção** o servidor reserva até 20.000 de ouro e 200 cristais normais do Banco para o estoque da Land. É consumo real, não presente; o restante continua exigindo `supply`. Essa é uma decisão temporária que deve ser revista quando a tela de abastecimento for adicionada.

### Agricultura

- Capacidade diária sorteada uma vez por janela e persistida: 3–5 Comum; 5–10 Superior.
- Oito pontos de referência; cada agricultor ativo gera um ponto com bônus de crescimento.
- Bônus combinados: Água 15%/Shiny 25%, Inseto 10%, chuva 15%; limite 45%.
- Planta: +10% de eficiência agrícola.
- Shiny Planta: chance de Fruta do Conhecimento Superior de 15% sem água, 20% com água normal, 25% com água Shiny. A fruta superior substitui a normal, não duplica.
- Teto diário inclui frutas normais + superiores.
- O sorteio não reinicia por refresh, troca de equipe ou dispositivo.

### Frutas

- `knowledge_fruit`: efeito de +10% XP por 60 minutos.
- `knowledge_fruit_superior`: +20% XP por 60 minutos.
- Aplicação ao treinador ou a um Pokémon da Coleção.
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

Conforme a última instrução, **não houve reformulação visual da HUD ou da Central**. O painel atual continua com o desenho anterior; foram apenas ajustadas compatibilidades de dados para exibir:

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

Ainda não há tela dedicada de abastecimento de combustível, compra de fruta superior ou detalhamento de sinergia; esses controles permanecem via servidor/estado e a reserva automática de combustível continua ativa como ponte.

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
node scripts/gameSql.integration.mjs
node --test scripts/landProduction.test.mjs scripts/landCheckpointSync.test.mjs scripts/gameRestart-save.test.mjs scripts/landCertificate.test.mjs scripts/hud-personalization.test.mjs
```

## Riscos econômicos e pendências

1. **Interface parcial.** Compra por categoria e demonstração sem Land já estão no modal existente. Combustível, fruta superior e alguns indicadores de sinergia ainda não têm tela dedicada; o abastecimento explícito continua disponível pela API e a reserva automática cobre o primeiro ciclo.
2. **Ponte de combustível automática.** A reserva inicial de 20.000/200 ao ativar é uma solução de compatibilidade, não a regra ideal de depósito manual. Deve ser removida quando houver UI de abastecimento.
3. **Armazém.** Ouro e cristal normal são armazenados para coleta, mas não contam no limite de unidades de alto valor (cristal vermelho, frutas e loot). Isso evita que 6 mineradores parem por causa do ouro, mas não é uma interpretação literal de “todas as unidades”.
4. **Itens raros.** Não existe item de “semente” no catálogo atual; foram usados stones, minérios/cristal prismático e bolas existentes. Nenhum item novo foi inventado.
5. **Atratividade voadora.** O bônus é registrado, mas a geração de visitantes ainda usa a atratividade base da tabela antiga.
6. **Black/Ancestral** dependem da tag `event` e do catálogo server-side. Registros antigos sem tag podem ser classificados como míticos se não tiverem traits/espécie suficientes; o catálogo deve ser regenerado quando novas espécies forem adicionadas.
7. **Typecheck global** do projeto continua com erros preexistentes (`lucide-react`, espécies, legado); a migration foi validada por execução real no banco, não por `tsc`.
8. **Deploy do cliente.** A migration já está aplicada no Supabase. Clientes antigos continuam compatíveis com o guard — `checkpoint_save` foi testado com um save real —, mas o painel 3.0 só aparece depois que o Lovable publicar o commit. O deploy deve ser coordenado para os jogadores recarregarem e receberem o bundle novo.
