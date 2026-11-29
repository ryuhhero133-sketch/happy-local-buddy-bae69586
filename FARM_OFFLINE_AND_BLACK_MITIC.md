# Farm Offline e loja BLACK MITIC

## Farm Offline (VIP GOLD)

- Opção no perfil aberto pela foto do treinador e no Perfil do Laboratório.
- Batalhar por pelo menos uma janela de 30s mede o ritmo; sem abates não há ganho.
- Salvar antes de sair. Coleta no próximo login, **antes** de liberar autosaves.
- Até 240 minutos por ausência, somente durante a validade do GOLD.
- Relatório: ouro efetivamente creditado, itens, XP/níveis do treinador e do líder.
- Horário do banco, lock do save e registro privado da versão paga impedem
  reaproveitar o mesmo checkpoint. Relógio do aparelho não aumenta o pagamento.
- O catch-up local antigo de 8h não é somado novamente.
- Falha na confirmação inicial pausa autosave e pede recarregar, sem sobrescrever
  a âncora do período offline.

## Laboratório → Incubadora → BLACK MITIC

- **3.000 Diamantes Vermelhos (cr_red) → 2 Tickets Black Mitic**.
- **Limite vitalício de 30 Black Mitic por conta**, contando ovos pendentes e
  já ativados. A 31ª compra é bloqueada sem consumir ticket. O teto de 6 ovos
  pendentes continua valendo.
- **1 ticket → 1 ovo da espécie escolhida**:
  Charizard, Charizard Shiny, Raichu, Dragonite, Lapras, Gengar e Blastoise.
- Dragonite Shiny e Venusaur saíram das **novas compras**. Ovos já comprados
  continuam visíveis e ativáveis; ninguém perde o que já adquiriu.
- Ativar o ovo entrega o escolhido na Coleção, Nv. 100, com 7 traits distintos
  sorteados no servidor usando o pool Black Mitic existente.
- Cada card mostra **+20% de ouro** e **+20% de XP** como líder Black Mitic
  (raridade `mythic_shiny`, espelhando `rarityDropBonus` em `idle.tsx`), antes
  de traits e sinergias, além do **poder base** (soma dos seis stats).
- Sem alimentação, stone ou espera. Coleção cheia não consome o ovo.
- Ícones: ovo Black Mitic e `ball-ultra` em WebP com transparência; a loja usa
  cards, moldura e arte de pacote próprios. O seletor `ball-ultra` foi copiado
  do projeto (o caminho externo informado não existe nesta máquina).
- Wallet, ovos e requests privados; preços/catálogo fixos no servidor; UUID
  de request, lock por conta e versão esperada protegem compras simultâneas.
- Ovos da loja não usam a fila aleatória dos ovos comuns/PLUS e não consomem
  os ovos antigos. Limite de 6 ovos considera também os Black Mitic comuns.

## Código BLACKMITIC4

- Resgate único por conta: **4 Tickets Black Mitic**.
- Tickets entram na carteira privada da loja e no espelho do save.
- Cada ticket vale 1 ovo; o limite de 30 Black Mitic e o teto de 6 ovos
  pendentes continuam valendo.
- Se a conta já estiver em 30/30, o código não é consumido e não entrega
  tickets; a carteira no teto também não é alterada.

## Verificação

```powershell
node --test scripts/offlineFarm.test.mjs scripts/blackMiticLab.test.mjs scripts/christmasBanner.test.mjs scripts/christmasRewardCode.test.mjs scripts/natalEggCodes.test.mjs
```

33 verificações focadas passaram (recursos novos, ícones, limite, códigos,
incubadora, cash e coleção). Integração SQL da loja também executada em transação
com ROLLBACK no projeto: sete espécies compráveis, bloqueio de Dragonite Shiny
e Venusaur em novas compras, ativação de ovo legado de Venusaur, limite
vitalício de 30 sem consumir ticket, preço, traits, replay, versão antiga,
conta diferente, saldo insuficiente e coleção cheia.

Integração local Postgres/WASM (PGlite 0.6.1, instalação temporária fora do repo):

```powershell
$env:PGLITE_MODULE = '<instalação temporária>\node_modules\@electric-sql\pglite\dist\index.js'
node scripts/gameSql.integration.mjs
```

Usa as migrations reais com schemas mínimos de teste. Inclui 3h/5h offline,
teto de 4h, XP, expiração do GOLD, versão já paga e horário local forjado.
O fixture de relógio é **somente local**; não enfraquecer permissões de
`session_replication_role` no projeto hospedado para executá-lo.

Os novos objetos privados têm RLS sem policies e sem grants de acesso aos
clientes intencionalmente. As RPCs autenticadas SECURITY DEFINER verificam
`auth.uid()` e qualificam schemas; não são executáveis por `anon`.
Veja [RLS sem policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
e [funções autenticadas](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).

Não houve alteração dos nove triggers de `game_saves` nem da Fase 2.
O typecheck global permanece bloqueado por erros antigos (lucide-react,
tipos de espécies e outros trechos de idle.tsx); não foi normalizado o projeto.
A suíte geral registrou 282 passes, 25 falhas de assets/mapas/testes antigos e
6 testes opcionais ignorados. Build de produção passou; primeiro ensaio precisou
ser repetido após encerrar o servidor de desenvolvimento por falta de memória.
No navegador, o componente real da loja foi conferido em fixture local
(`scripts/previews/black-mitic.html`) com props e callbacks de teste, sem comprar
itens em conta real. O layout desktop (3 colunas, última linha centralizada) e o
compacto (2 colunas, última centralizada) foram inspecionados por screenshot.
O `ball-ultra.png` informado não existe no caminho externo nesta máquina; foi
usada a cópia já presente no projeto, convertida para WebP com transparência
pelo script `scripts/prepareBlackMiticLabIcons.mjs` (Sharp instalado apenas em
diretório temporário, fora das dependências do jogo).
