# Main Quest — prévia pessoal

- Entrada: Pokébola das 20 capturas, na HUD de batalha.
- Conta permitida: Nissan Klow, UUID `16d47359-8fbb-4a81-9596-918b2d53b75b`.
- O nome editável não libera a prévia. O UUID é conferido ao fornecer os dados e ao abrir o componente.
- Outras contas mantêm o modal anterior, sem baixar os banners ou o painel novo.
- Se o aviso Desembarque estiver devido, ele continua aparecendo primeiro. Feche-o e abra a Pokébola novamente.

## Dados e ações

`mainQuestPresentation.ts` adapta a saga existente, sem gravar estado. Os cinco capítulos continuam com quatro etapas cada; a página mostra até três e as setas dão acesso às demais. Os títulos dos seis temas são apenas direção de arte, não missões novas.

Contadores usam `idle.saga`, a mochila e o mapa atual. Objetivos futuros não herdam o contador da etapa ativa. Diálogos só terminam no fluxo original. Os slots exibem os prêmios exatos das etapas visíveis; raridades vêm de `inventoryRarity`.

Continuar/Entregar apenas encaminha à localização do NPC. A escolha final abre o diálogo existente. Não há novo resgate da saga. Os quatro baús reutilizam `onOpenCaptureChest`, o sorteio e as flags existentes.

Não há alterações de banco, RLS, economia, farm, requisitos, recompensas ou progressão.

## Card sem rolagem

A Main Quest usa um card horizontal compacto: banner/título no topo, etapas e recompensas lado a lado e ação sempre à vista. No celular, os blocos se reorganizam e os sprites ficam menores, sem cortar objetivos ou prêmios. A lista independente de **Capturas 20** continua rolável.

Os testes verificam a altura real do card e a visibilidade de todos os slots e da ação, inclusive em 1366×634 (área útil de navegador semelhante à captura enviada), 1280×600, 320×568 e paisagem. Não é apenas uma barra de scroll escondida.

## Assets

`src/assets/main-quest/` contém seis banners WebP transparentes derivados das artes fornecidas, ornamento separado, fonte Pixelify Sans local (licença `OFL.txt`) e ícones individuais.

Os banners preservam as proporções do desenho; apenas margens transparentes dos exports foram aparadas. O script opcional `scripts/prepareMainQuestAssets.mjs` requer os PNGs originais locais e `sharp`.

Pokébolas, poção, revive, morango e fruta reutilizam sprites do projeto. Os dois orbs são cópias locais otimizadas das artes já usadas pelo jogo, identificadas nos respectivos `orb-xp-*.png.asset.json`. Suco e Refeição não possuíam bitmaps dedicados: usam SVGs pixel art individuais. Nenhuma imagem completa da interface é usada como fundo.

## Validação local

Fixture isolada: `scripts/previews/main-quest.html`. Não carrega autenticação, saves ou backend; todos os estados são sintéticos.

```powershell
node --test scripts/mainQuest.test.mjs scripts/captureQuests.test.mjs scripts/eventoDesembarque.test.mjs scripts/hud-personalization.test.mjs scripts/hud-layout.test.mjs
node node_modules/vite/bin/vite.js --config scripts/previews/vite.config.ts
```

O teste opcional `scripts/mainQuest-browser.test.mjs` usa `PLAYWRIGHT_MODULE`, `CHROME_EXECUTABLE` e `MAIN_QUEST_ARTIFACT_DIR`. Cobre card sem scroll, textos longos, quatro slots, os seis temas, 320–1366 px, paisagem, movimento reduzido, foco/teclado, conta pública, conclusão, escolha final, capturas, recibo e resgate único dos baús.

APK/WebView foi considerado no CSS (rolagem, safe areas e fallback de `vh`), mas não houve execução em aparelho Android físico.
