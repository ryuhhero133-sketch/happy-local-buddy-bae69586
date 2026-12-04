# LAND — Central de Produção

> **Land System 3.0:** as regras econômicas atuais estão em `docs/land-system-3.md`. Este documento descreve a base 2.0 preservada.

## Estado da entrega — 04/12/2026

Implementação integrada à Land existente. As migrations 2.0 e 3.0 foram aplicadas no projeto remoto `REVO EMERALD BLESSED` em 04/12/2026; o frontend depende do deploy do commit pelo Lovable.

O guard novo já está ativo no banco e foi testado com `checkpoint_save` de um save real. Ainda assim, o deploy do cliente deve ser coordenado para os jogadores recarregarem e receberem o bundle com o painel 3.0.

## Como o jogador usa

1. O botão **Minha Land** fica no HUD, no canto inferior direito, e abre a **Central de Produção**.
2. O botão pode ser segurado e arrastado para qualquer canto; a posição fica salva por conta/dispositivo. O chevron recolhe o botão para uma cápsula compacta.
3. Se ainda não existir uma Land, o botão mostra **Construir Land** e só aparece na Land Revo; ele abre o modal **Comprar Land**, com as opções Comum e Superior e o posicionamento no mapa.
4. Com uma Land existente, o botão funciona em qualquer mapa e abre a Central diretamente. O mesmo acesso aparece em **Menu → Minha Land**.
5. O botão **Plantações e evolução** dentro da Central continua abrindo o painel antigo de plantio, evolução e construção.

## O que foi preservado

- IDs, posições, níveis e plantações das Lands existentes; não há outra Land no mapa nem compra duplicada de propriedade.
- Até 3 propriedades, certificado real, construção de 60 segundos e espaçamento mínimo.
- Laranjeira, morango e banana: 3 espaços, maturação de 30 minutos, coleta de 2 segundos e rendimento 1/2/3.
- Requisitos de evolução e espécies inseto conforme o mapeamento atual.
- **Ajuste aprovado:** evolução debita apenas a Mochila, verificável no save do servidor. O cofre local não é convertido, consumido ou apagado.
- Não altera Party/Guilda, Main Quest restrita à Nissan Klow, preços, mercado em Cristal Vermelho ou Forja de Stones.

## Balanceamento aprovado

Por trabalhador e ciclo completo de quatro horas:

| Regra | Land 1 | Land 2 | Land 3 |
|---|---:|---:|---:|
| Espaços de trabalho | 2 | 4 | 6 |
| Armazém, em unidades | 500 | 1.000 | 1.500 |
| Mineração, cristais do Banco | 20 | 40 | 60 |
| Treinamento, XP base | 400 | 800 | 1.200 |
| Fruta do Conhecimento | 1 | 2 | 3 |

- Trabalho custa 20 de energia; descanso recupera 40, até 100.
- Energia é **exclusiva da Land**, persistida no servidor. Não reintroduz a energia temporal removida dos combates.
- Retirar e designar novamente não restaura a energia. Fora da Land, os intervalos completos de descanso são contabilizados pelo relógio do servidor.
- Uma Fruta do Conhecimento concede 100 XP ao Pokémon da Coleção ou 50 XP ao treinador.
- Pokémon: `20 + 16 × nível²`; treinador: `150 + 80 × nível`.
- Bônus de EXP conhecidos são avaliados no início do ciclo; livros/orbs têm seu tempo sobreposto ponderado. Traits de XP mantêm seus bônus existentes. Novos bônus observados não são aplicados retroativamente a ciclos encerrados.
- Eficiência inicial de 100%, sem multiplicadores econômicos novos por raridade/elemento.

## Funcionamento e segurança

`public.land_production_action` é a única entrada nova de API. Exige autenticação, propriedade, versão esperada e UUID de requisição.

1. Bloqueia o save do dono com `FOR UPDATE`.
2. Reconcilia ciclos vencidos usando timestamps e sorteios do servidor.
3. Valida e aplica a ação em uma transação.
4. Incrementa a versão uma única vez e retorna snapshot, estado e confirmação oficial.

As tabelas de produção ficam no schema `private`, com RLS e sem acesso direto para `anon`/`authenticated`. Helpers privados não têm permissão de execução pela API. O permit de escrita é uma linha privada vinculada à transação, não um parâmetro ou GUC configurável pelo cliente.

O save continua sendo o save existente. As tabelas privadas guardam apenas o estado autoritativo da operação dessas mesmas propriedades. O guard impede alteração local de Lands, restauração de Pokémon em escrow e criação/consumo local da nova fruta. O recibo `idle.landCheckpoint` também impede que um cliente antigo contorne a versão usando um `savedAt` futuro.

Na recarga, o recibo do servidor prevalece sobre o relógio do aparelho e o pacote local é guardado em `rubym.land.recovery.v1.<uid>` para recuperação manual, nunca aplicado sozinho. Se o servidor não tiver recibo ou os recibos forem iguais, continua valendo a proteção normal de progresso local do jogo.

O cliente aplica o delta confirmado sem sobrescrever ouro, batalhas, capturas ou outros campos que tenham mudado durante a requisição. Não há sucesso otimista. Falha de confirmação pede nova consulta ao estado oficial.

**Limite de escopo:** o restante do jogo ainda usa seu modelo legado de snapshots. Isto não converte todos os combates, itens antigos e compras do jogo em um motor anti-cheat autoritativo; a Land valida seus próprios resultados e debita o inventário oficialmente salvo.

## Ciclos, equipe e armazém

- Ciclos individuais persistidos de 4 horas; continuam logicamente sem navegador aberto.
- Reconciliação sob demanda em lotes de até 42 ciclos (7 dias). Atrasos maiores continuam disponíveis em lotes seguintes; nenhum período é descartado.
- Nenhum cron por jogador, heartbeat, Realtime ou polling de rede por segundo.
- O painel usa relógio monotônico local para desenhar o progresso e faz uma consulta na conclusão do ciclo enquanto estiver aberto.
- Pokémon atuais e substitutos programados ficam em escrow: não podem aparecer em outra Land, coleção, time ou banco de descanso simultaneamente.
- Trocas e retiradas programadas são aplicadas depois do ciclo atual. O trabalhador anterior vai para o resgate seguro com seu XP preservado.
- Cuidados legados ficam pausados em escrow, sem aumentar fome/lealdade gratuitamente.
- Espaço produtivo é reservado **antes** do início do trabalho. Se o rendimento completo não couber, o trabalhador descansa e não paga energia por produção descartada.
- Coleta respeita tetos do Banco, itens e coleção. Excedentes continuam na propriedade. Retornos de trabalhadores são preservados mesmo quando o resgate de capturas está cheio.

## Visitantes, captura e eventos

Configuração inicial do servidor:

- Bioma florestal; atratividade configurável, aplicada pelo servidor.
- Máximo de 1/2/3 visitantes por ciclo conforme o nível.
- Allowlist: Caterpie/Pidgey; Oddish/Pikachu a partir do nível 2; Scyther raro no nível 3.
- Estação liberada no nível 2, sem cobrança nova. Pokébola no nível 2; Great/Ultra no nível 3.
- Estoque de 100 bolas por Land, depositadas/retiradas do inventário real.
- Filtro de raridade mínima, espécies e prioridade de bolas; uma bola por tentativa, com sucesso ou falha.
- Usa a fórmula manual atual de captura de alvo com HP cheio, incluindo redução geral de 30%. Não concede dano gratuito, Master Ball, míticos, ancestrais ou shiny.
- Pokémon capturados entram no nível 1, como na captura manual existente, com traits normais sorteados no servidor. O relatório registra o nível observado do visitante.
- Capturas aguardam no resgate seguro, com teto de 20 pendências. Sem bolas ou com resgate cheio, não há tentativa nem consumo.
- Eventos negativos iniciais: chance de 10% por ciclo, resolvidos automaticamente por protetores. Sem defesa, no máximo lesão temporária em um trabalhador e integridade limitada a 90–100%. Não apagam recursos guardados.
- Emissão adicional de cristais raros está **desativada por padrão** (`special_chance = 0`), até aprovação de uma taxa específica.

As regras podem ser ajustadas administrativamente nas tabelas privadas; o cliente não envia chances, rendimento ou horário.

## Arquivos principais

- `supabase/migrations/20261204142411_land_production_centre.sql`
- `src/game/landProduction.ts`
- `src/components/land-production/LandProductionPanel.tsx`
- `src/components/land-production/LandGlyph.tsx`
- `src/components/land-production/land-production.css`
- Integração: `src/routes/idle.tsx`, `src/game/lands.ts`, `src/lib/saveManager.ts`.

## Verificações realizadas

- Testes SQL locais em PostgreSQL/PGlite, com o trigger real de tetos do projeto: offline, 3/50 ciclos, idempotência, duas requisições com a mesma versão, isolamento de dono, energia zero, armazém cheio/quase cheio, fila de equipe, retirada e reatribuição, guard contra replay, XP/traits/bônus, captura real com RNG semeado, sem bolas, espécies restritas, coleção/item/moeda no teto, resgate, eventos e coleta de planta interrompida.
- Regressões SQL de Farm Offline, Black Mitic Lab, código BLACKMITIC4 e Main Quest passaram com a nova migration instalada no banco local.
- Testes de merge, relógio local, recibo entre dispositivos, certificado de Land e HUD arrastável: 18 aprovados.
- Navegador ligado ao banco **local**, não a respostas de recompensa simuladas: coleta, programação de atividades e substituição de equipe confirmadas.
- Layouts de 1440 e 390 pixels verificados em viewports locais isolados, sem overflow horizontal ou imagens quebradas. Não equivale a teste físico em dois aparelhos.
- Bundle isolado da interface compilado com sucesso.
- **Typecheck global não aprovado:** a execução completa terminou com 202 erros preexistentes (204 no baseline anterior), principalmente `lucide-react`, espécies e tipos legados. Nenhum erro foi apontado nos novos módulos de Land, no `AuthGate` alterado ou nos trechos de `saveManager.ts` usados pela proteção entre dispositivos. O build completo e o smoke test autenticado de produção continuam pendentes.

### Executar testes

Use uma instalação temporária de `@electric-sql/pglite` e aponte `PGLITE_MODULE` para seu `dist/index.js`:

```powershell
$env:PGLITE_MODULE="C:/caminho/temporario/node_modules/@electric-sql/pglite/dist/index.js"
node scripts/landProduction.integration.mjs
node scripts/gameSql.integration.mjs
node --test scripts/landProduction.test.mjs scripts/landCheckpointSync.test.mjs scripts/gameRestart-save.test.mjs scripts/landCertificate.test.mjs scripts/hud-personalization.test.mjs
```

### Prévia interativa local

Em dois terminais, com a mesma variável `PGLITE_MODULE`:

```powershell
node scripts/landProduction.preview.mjs
```

```powershell
npx vite --config scripts/previews/vite.config.ts
```

Acesse `http://127.0.0.1:5176/land-production.html`. A prévia usa conta e recursos sintéticos em um banco descartável local, executando as funções SQL reais. Nunca acessa contas de jogadores.

## Antes da liberação

1. Resolver ou validar separadamente os bloqueios existentes do typecheck/build completo.
2. Coordenar atualização do cliente com a aplicação da migration, evitando um intervalo de uso do painel legado contra o novo guard.
3. Reexecutar advisors e conferir permissões/RLS do backend publicado.
4. Fazer smoke test autenticado e teste simultâneo em dois aparelhos reais.
5. Não remover tabelas/escrows para fazer rollback: primeiro retornar os Pokémon e preservar armazéns/recibos. Não reescrever histórico Git publicado.
