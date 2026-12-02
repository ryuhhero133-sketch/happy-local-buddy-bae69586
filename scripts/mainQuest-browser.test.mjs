// Optional isolated browser tests; no real account, save or backend is used.
// Start: node node_modules/vite/bin/vite.js --config scripts/previews/vite.config.ts
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const enabled = Boolean(process.env.PLAYWRIGHT_MODULE);
const { chromium } = enabled ? await import(process.env.PLAYWRIGHT_MODULE) : {};
const browser = enabled ? await chromium.launch({
  headless: true, chromiumSandbox: true,
  ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
}) : null;
after(() => browser?.close());
const url = process.env.MAIN_QUEST_PREVIEW_URL ?? "http://127.0.0.1:5176/main-quest.html";
const artifacts = process.env.MAIN_QUEST_ARTIFACT_DIR ?? join(tmpdir(), "main-quest-regression");
if (enabled) await mkdir(artifacts, { recursive: true });

async function open(options = {}, query = "") {
  const context = await browser.newContext({ viewport: { width: 1366, height: 634 }, reducedMotion: "reduce", ...options });
  const externalRequests = [];
  await context.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== new URL(url).origin) {
      externalRequests.push(requestUrl.origin);
      await route.abort();
    } else await route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${url}${query}`);
  await page.locator(".capture-quest-orb").click();
  await page.locator(query.includes("public") ? ".capture-quests-modal__box" : query.includes("event") ? ".evento-desembarque__box" : ".mq-journal").waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors, externalRequests };
}
async function assertNoOverflow(page) {
  const overflow = await page.evaluate(() => {
    const scroll = document.querySelector(".mq-journal__scroll");
    const journal = document.querySelector(".mq-journal").getBoundingClientRect();
    return {
      content: scroll.scrollWidth > scroll.clientWidth + 1,
      page: document.documentElement.scrollWidth > innerWidth,
      frame: journal.left < 0 || journal.right > innerWidth || journal.top < 0 || journal.bottom > innerHeight,
    };
  });
  assert.deepEqual(overflow, { content: false, page: false, frame: false }, `${page.url()} @ ${JSON.stringify(page.viewportSize())}`);
}

async function assertMainQuestFits(page) {
  await assertNoOverflow(page);
  const layout = await page.evaluate(() => {
    const scroll = document.querySelector(".mq-journal__scroll");
    const journal = document.querySelector(".mq-journal").getBoundingClientRect();
    const hidden = [...document.querySelectorAll(".mq-banner > img, .mq-title-ribbon, .mq-stage, .mq-reward, .mq-main__footer .mq-continue, .mq-theme-picker")]
      .filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width === 0 || rect.height === 0 || rect.top < journal.top || rect.bottom > journal.bottom || rect.top < 0 || rect.bottom > innerHeight;
      }).map(element => element.className);
    return { verticalScroll: scroll.scrollHeight > scroll.clientHeight + 1, scrollTop: scroll.scrollTop, hidden };
  });
  assert.deepEqual(layout, { verticalScroll: false, scrollTop: 0, hidden: [] });
}

test("desktop: três etapas reais, quarta acessível, recompensa original e continuar sem resgate", { skip: !enabled }, async () => {
  const { context, page, errors, externalRequests } = await open();
  assert.equal(await page.locator(".mq-stage").count(), 3);
  assert.equal(await page.locator(".mq-stage.is-complete").count(), 1);
  assert.equal(await page.locator(".mq-stage.is-active").count(), 1);
  assert.equal(await page.locator(".mq-stage.is-locked").count(), 1);
  assert.equal(await page.getByRole("progressbar", { name: "Progresso: Uma Pokébola a menos" }).getAttribute("aria-valuenow"), "3");
  assert.equal(await page.locator(".mq-reward").count(), 3);
  assert.equal(await page.locator(".mq-reward.is-selected").getAttribute("aria-label"), "Etapa II: Pokébola, quantidade 8");
  await page.locator(".mq-banner > img").evaluate(image => image.decode());
  await assertMainQuestFits(page);
  await page.screenshot({ path: join(artifacts, "main-quest-desktop.png") });
  await page.getByRole("button", { name: "Próximas etapas", exact: true }).click();
  assert.equal(await page.locator(".mq-stage").count(), 1);
  assert.match(await page.locator(".mq-stage").innerText(), /IV — Eu conheço você/);
  assert.equal(await page.locator(".mq-continue").isDisabled(), true);
  await page.getByRole("button", { name: "Etapas anteriores", exact: true }).click();
  await page.locator(".mq-continue").click();
  await page.locator(".mq-journal").waitFor({ state: "detached" });
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-action"), "boby");
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "0");
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test("conta pública: modal anterior, sem aba ou download da nova interface", { skip: !enabled }, async () => {
  const { context, page, errors } = await open({}, "?public=1");
  assert.equal(await page.locator(".mq-journal").count(), 0);
  assert.equal(await page.getByRole("tab").count(), 0);
  assert.equal(await page.locator(".capture-quests-modal__row").count(), 20);
  assert.equal(await page.locator(".capture-chest").count(), 4);
  const newAssets = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter(entry => /main-quest\/(banner|QuestJournalPreview|main-quest\.css)/.test(entry.name)).length);
  assert.equal(newAssets, 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("20 capturas e 4 baús: resgate único, recibo, Escape e foco preservados", { skip: !enabled }, async () => {
  const { context, page, errors } = await open();
  await page.getByRole("tab", { name: /Capturas 20/ }).click();
  assert.equal(await page.locator(".mq-capture").count(), 20);
  assert.equal(await page.locator(".mq-chest").count(), 4);
  assert.equal(await page.locator(".mq-chest:enabled").count(), 1);
  await page.locator(".mq-chest:enabled").click();
  await page.locator("[data-mq-reward-dialog]").waitFor();
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "1");
  assert.match(await page.locator(".mq-receipt").innerText(), /50 Poções/);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("[data-mq-reward-dialog]").count(), 0);
  assert.equal(await page.locator(".mq-chest:enabled").count(), 0);
  assert.equal(await page.getByRole("tab", { name: /Capturas 20/ }).evaluate(element => element === document.activeElement), true);
  await page.screenshot({ path: join(artifacts, "main-quest-captures.png") });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".mq-journal").count(), 0);
  assert.equal(await page.locator(".capture-quest-orb").evaluate(element => element === document.activeElement), true);
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "1");
  assert.deepEqual(errors, []);
  await context.close();
});

test("diálogo, objetivo pronto, escolha final e conclusão nunca concedem prêmios no painel", { skip: !enabled }, async () => {
  for (const [query, label, action, disabled] of [
    ["?stage=0", "CONTINUAR JORNADA", "boby", false],
    ["?stage=1&count=5", "ENTREGAR A BOBY", "boby", false],
    ["?stage=20", "FAZER A ESCOLHA FINAL", "choice", false],
    ["?stage=21", "JORNADA CONCLUÍDA", "nenhuma", true],
  ]) {
    const { context, page, errors } = await open({}, query);
    const button = page.locator(".mq-continue");
    assert.match(await button.innerText(), new RegExp(label));
    assert.equal(await button.isDisabled(), disabled);
    if (!disabled) await button.click();
    assert.equal(await page.locator("#fixture-actions").getAttribute("data-action"), action);
    assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "0");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("teclado: tabs com setas, foco contido e atalhos do jogo bloqueados", { skip: !enabled }, async () => {
  const { context, page, errors } = await open();
  const close = page.getByRole("button", { name: "Fechar diário de missões", exact: true });
  assert.equal(await close.evaluate(element => element === document.activeElement), true);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.getByLabel("Tema visual da Main Quest", { exact: true }).evaluate(element => element === document.activeElement), true);
  await page.keyboard.press("Tab");
  assert.equal(await close.evaluate(element => element === document.activeElement), true);
  await page.getByRole("tab", { name: /Main Quest/ }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("tab", { name: /Capturas 20/ }).getAttribute("aria-selected"), "true");
  await page.keyboard.press("Home");
  assert.equal(await page.getByRole("tab", { name: /Main Quest/ }).getAttribute("aria-selected"), "true");
  await page.keyboard.press(" ");
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-game-keys"), "0");
  assert.deepEqual(errors, []);
  await context.close();
});

test("seis temas reutilizáveis mantêm proporção sem esticar ou cortar o banner", { skip: !enabled }, async () => {
  const { context, page, errors, externalRequests } = await open({}, "?stage=5&count=3");
  for (const theme of ["sunset", "forest", "guardian", "safari", "ancestral", "ruby"]) {
    await page.getByLabel("Tema visual da Main Quest", { exact: true }).selectOption(theme);
    const image = page.locator(".mq-banner > img");
    await image.evaluate(element => element.decode());
    const ratio = await image.evaluate(element => ({
      rendered: element.clientWidth / element.clientHeight,
      native: element.naturalWidth / element.naturalHeight,
    }));
    assert.ok(Math.abs(ratio.rendered - ratio.native) < .03);
    await assertMainQuestFits(page);
    if (["forest", "ruby"].includes(theme)) {
      await page.locator(".mq-journal__scroll").evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: join(artifacts, `main-quest-${theme}.png`) });
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test("card inteiro sem scroll em desktop, mobile e paisagem; capturas continuam acessíveis", { skip: !enabled }, async () => {
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [667, 375], [844, 390], [1024, 600], [1280, 600], [1366, 634], [1366, 768]]) {
    const { context, page, errors } = await open({
      viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000,
    });
    await assertMainQuestFits(page);
    await page.screenshot({ path: join(artifacts, `main-quest-${width}x${height}.png`) });
    const action = await page.locator(".mq-continue").boundingBox();
    assert.ok(action.y >= 0 && action.y + action.height <= height);
    await page.getByRole("tab", { name: /Capturas 20/ }).click();
    await assertNoOverflow(page);
    await page.locator(".mq-capture").last().scrollIntoViewIfNeeded();
    assert.match(await page.locator(".mq-capture").last().innerText(), /O Último Dragão/);
    await page.locator(".mq-chest:enabled").scrollIntoViewIfNeeded();
    await page.locator(".mq-chest:enabled").click();
    await page.locator(".mq-receipt .mq-continue").click();
    assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "1");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("textos longos, quatro slots e conclusão cabem inteiros sem rolagem", { skip: !enabled }, async () => {
  for (const [width, height, stages] of [
    [1366, 634, [0, 2, 5, 8, 12, 16, 17, 20, 21]],
    [320, 568, [8, 17]],
  ]) {
    const { context, page, errors } = await open({ viewport: { width, height } }, `?stage=${stages[0]}`);
    for (const stage of stages) {
      if (stage !== stages[0]) {
        await page.goto(`${url}?stage=${stage}`);
        await page.locator(".capture-quest-orb").click();
        await page.locator(".mq-main").waitFor();
        await page.evaluate(() => document.fonts.ready);
      }
      await assertMainQuestFits(page);
      if (stage === 17) assert.equal(await page.locator(".mq-reward").count(), 4);
      if (stage === 17 && width === 1366) await page.screenshot({ path: join(artifacts, "main-quest-four-rewards.png") });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("movimento reduzido desliga loops e transições do painel", { skip: !enabled }, async () => {
  const { context, page } = await open({ reducedMotion: "reduce" });
  const animated = await page.locator(".mq-journal *").evaluateAll(elements => elements.filter(element => {
    const style = getComputedStyle(element);
    return style.animationName !== "none" || style.transitionDuration.split(",").some(duration => parseFloat(duration) > 0);
  }).map(element => element.className));
  assert.deepEqual(animated, []);
  await context.close();
});

test("aviso Desembarque ainda antecede o diário quando devido", { skip: !enabled }, async () => {
  const { context, page, errors } = await open({}, "?event=1");
  assert.equal(await page.locator(".mq-journal").count(), 0);
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.locator(".capture-quest-orb").click();
  await page.locator(".mq-journal").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("shiny: fotos monocromáticas, mapas reais, três objetivos e baús no lugar das bolas", { skip: !enabled }, async () => {
  const { context, page, errors, externalRequests } = await open({}, "?shiny=1&stage=0");
  assert.equal(await page.locator(".mq-shiny-stage").count(), 3);
  assert.equal(await page.locator(".mq-shiny-chest").count(), 3);
  assert.match(await page.locator(".mq-shiny-stage").first().innerText(), /Pikachu Shiny[\s\S]*MP38/);
  assert.match(await page.locator(".mq-shiny-stage").nth(2).innerText(), /Abra Shiny[\s\S]*MP43/);
  assert.deepEqual(await page.locator(".mq-stage__portrait").evaluateAll(elements =>
    elements.map(element => getComputedStyle(element).filter)), ["grayscale(1)", "grayscale(1)", "grayscale(1)"]);
  assert.equal(await page.locator(".mq-main").getByText(/Fale com|converse|NPC/i).count(), 0);
  assert.match(await page.locator(".mq-shiny-bonus").innerText(), /\+25 Cristais Vermelhos/);
  assert.equal(await page.locator(".mq-crystal-icon").count(), 1);
  assert.match(await page.locator(".mq-crystal-icon").getAttribute("src"), /cristal-red/);
  assert.equal(await page.locator(".mq-stage__crystal").count(), 3);
  await page.locator(".mq-shiny-chest").first().hover();
  assert.match(await page.locator(".mq-shiny-chest").first().locator('[role="tooltip"]').innerText(), /Master Ball: 3%/);
  await page.mouse.move(0, 0);
  await assertMainQuestFits(page);
  await page.screenshot({ path: join(artifacts, "main-quest-shiny-desktop.png") });
  await page.getByRole("button", { name: "Próximas etapas", exact: true }).click();
  assert.equal(await page.locator(".mq-shiny-stage").count(), 1);
  assert.match(await page.locator(".mq-shiny-chest").innerText(), /Baú Épico/);
  assert.equal(await page.locator(".mq-continue").isDisabled(), true);
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test("shiny: concluir captura VIP, abrir prêmio Pokémon uma vez e recarregar sem duplicação", { skip: !enabled }, async () => {
  const { context, page, errors } = await open({}, "?shiny=1&stage=0&ready=1&vip=1&persist=1&prize=pokemon");
  assert.equal(await page.locator(".mq-stage__portrait.is-caught").count(), 1);
  assert.equal(await page.locator(".mq-stage__portrait.is-caught").evaluate(element => getComputedStyle(element).filter), "none");
  assert.match(await page.locator(".mq-shiny-bonus").innerText(), /\+200/);
  await page.getByRole("button", { name: "CONCLUIR CAPTURA", exact: true }).click();
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-action"), "complete");
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "1");
  await page.getByRole("button", { name: "ABRIR BAÚ", exact: true }).click();
  await page.locator("[data-mq-reward-dialog]").waitFor();
  assert.match(await page.locator(".mq-receipt").innerText(), /Eevee normal · nível 1 · sem estrelas extras/);
  assert.match(await page.locator(".mq-receipt").innerText(), /entregue na sua Coleção/);
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "2");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".mq-shiny-chest.is-received").count(), 1);
  assert.equal(await page.locator(".mq-main__footer .mq-continue").isDisabled(), true);
  await page.reload();
  await page.locator(".capture-quest-orb").click();
  await page.locator(".mq-shiny-chest.is-received").waitFor();
  await page.locator(".mq-shiny-chest").first().click();
  assert.equal(await page.locator(".mq-main__footer .mq-continue").isDisabled(), true);
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "0");
  assert.deepEqual(errors, []);
  await context.close();
});

test("shiny: captura sem selo mostra o farm do mato e não conclui", { skip: !enabled }, async () => {
  const { context, page, errors } = await open({}, "?shiny=1&stage=0&ready=1&noseal=1");
  assert.match(await page.locator(".mq-main__footer .mq-continue").innerText(), /OBTER SELO DO MATO/);
  assert.match(await page.locator(".mq-next-step").innerText(), /farme o Selo da Promessa/i);
  assert.match(await page.locator(".mq-shiny-bonus").innerText(), /Selo: 0\/1/);
  await page.locator(".mq-main__footer .mq-continue").click();
  await page.locator(".mq-journal").waitFor({ state: "detached" });
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-action"), "nenhuma");
  assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "0");
  assert.deepEqual(errors, []);
  await context.close();
});

test("shiny: sem conexão, carregando e ocupado nunca habilitam um resgate indevido", { skip: !enabled }, async () => {
  for (const [query, label, disabled] of [
    ["?shiny=1&stage=0&error=1", "TENTAR NOVAMENTE", false],
    ["?shiny=1&stage=0&loading=1", "CARREGANDO CAMPANHA…", true],
    ["?shiny=1&stage=0&ready=1&busy=1", "CONFIRMANDO…", true],
  ]) {
    const { context, page, errors } = await open({}, query);
    assert.match(await page.locator(".mq-main__footer .mq-continue").innerText(), new RegExp(label));
    assert.equal(await page.locator(".mq-main__footer .mq-continue").isDisabled(), disabled);
    if (!disabled) {
      await page.locator(".mq-main__footer .mq-continue").click();
      assert.match(await page.locator(".mq-main__footer .mq-continue").innerText(), /CONTINUAR CAÇADA/);
    }
    assert.equal(await page.locator("#fixture-actions").getAttribute("data-claims"), "0");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("fusão: seis stones, custo visível, sucesso e falha com visual próprio", { skip: !enabled }, async () => {
  const fusionUrl = process.env.STONE_FUSION_PREVIEW_URL ?? "http://127.0.0.1:5176/stone-fusion.html";
  const context = await browser.newContext({ viewport: { width: 1100, height: 780 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(fusionUrl);
  await page.locator(".sf-forge").waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator(".sf-stone").count(), 6);
  assert.match(await page.locator(".sf-forge").innerText(), /10× Stone/);
  assert.match(await page.locator(".sf-forge").innerText(), /5× Vermelho/);
  assert.match(await page.locator(".sf-forge").innerText(), /1× Roxo/);
  assert.match(await page.locator(".sf-forge").innerText(), /60%/);
  await page.getByRole("button", { name: /Água/ }).click();
  await page.getByRole("button", { name: /FUNDIR STONES/ }).click();
  await page.locator(".sf-result__win").waitFor();
  assert.match(await page.locator(".sf-result__win").innerText(), /A FORJA BRILHOU/);
  await page.screenshot({ path: join(artifacts, "stone-fusion-win.png") });
  await page.getByRole("button", { name: /FUNDIR STONES/ }).click();
  await page.locator(".sf-result__fail").waitFor();
  assert.match(await page.locator(".sf-result__fail").innerText(), /A pedra rachou/);
  assert.equal(await page.getByRole("button", { name: /FUNDIR STONES/ }).isDisabled(), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("livro de missões: aba Fusão abre a forja e executa", { skip: !enabled }, async () => {
  const url = process.env.QUEST_BOOK_PREVIEW_URL ?? "http://127.0.0.1:5176/quest-book.html";
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  await page.locator(".quest-book").waitFor();
  await page.getByRole("button", { name: /Fusão/ }).click();
  await page.locator(".sf-forge").waitFor();
  await page.getByRole("button", { name: /Água/ }).click();
  await page.getByRole("button", { name: /FUNDIR STONES/ }).click();
  await page.locator(".sf-result__win").waitFor();
  assert.match(await page.locator(".sf-result__win").innerText(), /A FORJA BRILHOU/);
  await page.screenshot({ path: join(artifacts, "quest-book-fusion.png") });
  assert.deepEqual(errors, []);
  await context.close();
});

test("mercado: Cristal Vermelho visível e Safira ausente", { skip: !enabled }, async () => {
  const url = process.env.MARKET_RED_PREVIEW_URL ?? "http://127.0.0.1:5176/market-red.html";
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  await page.locator(".market-window").waitFor();
  assert.match(await page.locator(".market-balances").innerText(), /Cristais Vermelhos/);
  assert.doesNotMatch(await page.locator(".market-window").innerText(), /Safiras/);
  assert.ok(await page.locator(".market-money--redcrystal img").count() >= 1);
  const currencies = await page.locator('select[aria-label="Filtrar por moeda"] option').evaluateAll(options => options.map(option => option.value));
  assert.deepEqual(currencies, ["all", "gold", "crystal", "redcrystal"]);
  await page.getByRole("button", { name: "Anunciar", exact: true }).click();
  const saleCurrencies = await page.locator(".market-sale-form select option").evaluateAll(options => options.map(option => option.value));
  assert.deepEqual(saleCurrencies, ["gold", "crystal", "redcrystal"]);
  await page.screenshot({ path: join(artifacts, "market-red-crystal.png") });
  assert.deepEqual(errors, []);
  await context.close();
});

test("shiny: card inteiro sem rolagem em telas pequenas e objetivos longos", { skip: !enabled }, async () => {
  for (const [width, height, stage] of [
    [320, 568, 0], [320, 568, 6], [360, 740, 14], [390, 844, 18],
    [667, 375, 6], [844, 390, 18], [1024, 600, 14], [1280, 600, 0], [1366, 634, 0], [1366, 768, 18],
  ]) {
    const { context, page, errors } = await open({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 },
      `?shiny=1&stage=${stage}`);
    await assertMainQuestFits(page);
    await page.screenshot({ path: join(artifacts, `main-quest-shiny-${width}x${height}-stage${stage}.png`) });
    if (stage === 18) assert.match(await page.locator(".mq-next-step").innerText(), /500 abates/);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
