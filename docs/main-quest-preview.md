# Main Quest — prévia pessoal

- Entrada: Pokébola das 20 capturas, na HUD de batalha.
- Conta permitida: Nissan Klow, UUID `16d47359-8fbb-4a81-9596-918b2d53b75b`.
- O nome editável não libera a prévia. O UUID é conferido ao fornecer os dados e ao abrir o componente.
- Outras contas mantêm o modal anterior, sem baixar os banners ou o painel novo.
- Se o aviso Desembarque estiver devido, ele continua aparecendo primeiro. Feche-o e abra a Pokébola novamente.

## Dados e ações

Na conta de prévia, a Main Quest agora mostra **Caçadores do Brilho**: 20 capturas shiny dos matos GBA, sem diálogos obrigatórios. São cinco capítulos com quatro missões; a página mostra até três e as setas dão acesso à quarta. Os seis temas continuam disponíveis.

`src/game/shinyMainQuest.ts` define os alvos e a apresentação. O progresso e os resgates ficam em tabelas privadas próprias, separados de `idle.saga`. Uma captura nova precisa coincidir com espécie, mapa e origem de mato GBA da etapa ativa. Sprites reais 4×4 ficam monocromáticos até a captura.

Cada missão concluída libera um Baú Verde (Épico a cada quarta missão) e credita 200 Cristais Vermelhos com VIP ativo, ou 25 sem VIP. O sorteio do baú acontece no servidor, com Master Ball a 3%. O primeiro objetivo de cada mapa exige o **Selo do mato** (2% por abate, item existente e próprio do mapa). [Alvos, selos, chances e limites](shiny-main-quest.md).

O ícone do Cristal Vermelho aparece nas etapas e no resumo de recompensas. O botão **Forja** do menu (e a aba **Fusão** do livro) usa 10 stones + 5 Cristais Vermelhos + 1 Cristal Roxo para tentar outra Stone (60%). O Mercado passou a usar Cristal Vermelho no lugar de Safira.

A saga original, seus diálogos/recompensas, as 20 capturas antigas e os quatro baús antigos continuam intactos. O adapter anterior permanece para regressão. A única alteração global de balanceamento é o teto de captura de mítico para shinies nos mapas GBA, nos modos manual e automático; spawn, farm, capturas normais e Master Ball garantida não mudam.

## Card sem rolagem

A Main Quest usa um card horizontal compacto: banner/título no topo, etapas e recompensas lado a lado e ação sempre à vista. No celular, os blocos se reorganizam e os sprites ficam menores, sem cortar objetivos ou prêmios. A lista independente de **Capturas 20** continua rolável.

Os testes verificam a altura real do card e a visibilidade de todos os slots e da ação, inclusive em 1366×634 (área útil de navegador semelhante à captura enviada), 1280×600, 320×568 e paisagem. Não é apenas uma barra de scroll escondida.

## Assets

`src/assets/main-quest/` contém seis banners WebP transparentes derivados das artes fornecidas, ornamento separado, fonte Pixelify Sans local (licença `OFL.txt`) e ícones individuais.

Os banners preservam as proporções do desenho; apenas margens transparentes dos exports foram aparadas. O script opcional `scripts/prepareMainQuestAssets.mjs` requer os PNGs originais locais e `sharp`.

Pokébolas, poção, revive, morango e fruta reutilizam sprites do projeto. Os dois orbs são cópias locais otimizadas das artes já usadas pelo jogo, identificadas nos respectivos `orb-xp-*.png.asset.json`. Suco e Refeição não possuíam bitmaps dedicados: usam SVGs pixel art individuais. Nenhuma imagem completa da interface é usada como fundo.

## Validação local

Fixture isolada: `scripts/previews/main-quest.html?shiny=1&stage=0`. Não carrega autenticação, saves reais ou backend; todos os estados são sintéticos. Sem `shiny=1`, continua mostrando o adapter anterior para testes de regressão.

```powershell
node --test scripts/shinyMainQuest.test.mjs scripts/stoneFusion.test.mjs scripts/marketRedCrystal.test.mjs scripts/mainQuest.test.mjs scripts/captureQuests.test.mjs scripts/eventoDesembarque.test.mjs scripts/hud-personalization.test.mjs scripts/hud-layout.test.mjs
node node_modules/vite/bin/vite.js --config scripts/previews/vite.config.ts
```

O teste opcional `scripts/mainQuest-browser.test.mjs` usa `PLAYWRIGHT_MODULE`, `CHROME_EXECUTABLE` e `MAIN_QUEST_ARTIFACT_DIR`. Cobre card sem scroll, textos longos, quatro slots, os seis temas, 320–1366 px, paisagem, movimento reduzido, foco/teclado, conta pública, conclusão, escolha final, capturas, recibo e resgate único dos baús.

Também cobre as fotos shiny monocromáticas/coloridas, VIP, conclusão/baú, prêmio Pokémon, reload, indisponibilidade de rede e os novos slots sem rolagem. `scripts/gameSql.integration.mjs`, com `PGLITE_MODULE`, executa migração e fixtures em Postgres/WASM na memória, sem projeto remoto.

APK/WebView foi considerado no CSS (rolagem, safe areas e fallback de `vh`), mas não houve execução em aparelho Android físico.
