// Pacote 1.2: tema Agrupamentos, contornos, comunidade e Cadastro Único.
// "ficticio12" é Maceió com os agrupamentos calculados pelo moradinha e um
// Cadastro Único INVENTADO (só para os testes). "bd10cbd" é um pacote 1.1.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const Q = "?dominio=al_rm_maceio&edicao=ficticio12";
const ANTIGO = "?dominio=al_rm_maceio&edicao=bd10cbd";
const PACOTE = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio12");
const ler = (nome) => JSON.parse(readFileSync(join(PACOTE, nome), "utf8"));
const lisa = ler("lisa.json");
const resumo = (componente, medida, periodo) => lisa.mapas.find((m) => m.componente === componente && m.medida === medida && m.periodo === periodo);

async function abrir(page, pagina, consulta, pronto, w = 1440, h = 900) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`/${pagina}.html${consulta}`);
  await page.waitForSelector(pronto, { state: "attached", timeout: 40000 });
  await page.waitForTimeout(600);
  return erros;
}

async function abrirAgrupamentos(page, w, h) {
  const erros = await abrir(page, "resultados", Q, '#pane-resultados[data-analises="prontas"]', w, h);
  await page.locator('#f1-seg-tema button[data-v="agrupamentos"]').click();
  await expect(page.locator("#f1-porque circle").first()).toBeVisible();
  return erros;
}

const semGraves = async (page, seletor) => {
  const r = await new AxeBuilder({ page }).include(seletor).analyze();
  const graves = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(graves, graves.map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.target})`).join("\n")).toEqual([]);
};

test.describe("Resultados: tema Agrupamentos", () => {
  test("resposta, cartões, legenda e quatro gráficos conferem com o pacote", async ({ page }) => {
    const erros = await abrirAgrupamentos(page);
    const estado = await page.evaluate(() => window.__moradinhaEstado());
    const r = resumo(estado.componente, estado.medida, estado.periodo);
    await expect(page.locator("#f1-ans-big")).toContainText(String(r.altos.n_grupos));
    await expect(page.locator("#f1-ans-big")).toContainText(/grupos? altos?/);
    await expect(page.locator("#f1-cards .card")).toHaveCount(3);
    for (const c of ["coabitacao", "onus", "precariedade"]) {
      await expect(page.locator(`#f1-cards .card[data-c="${c}"] .v`)).toHaveText(String(resumo(c, estado.medida, estado.periodo).altos.n_grupos));
    }
    await expect(page.locator(".legend button[data-classe]")).toHaveCount(6);
    for (const k of ["porque", "gcomp", "gserie", "gcad"]) {
      await expect(page.locator(`.dcard[data-k="${k}"] svg`).first()).toBeVisible();
      await expect(page.locator(`.dcard[data-k="${k}"] button.ajuda`)).toHaveCount(1);
    }
    await expect(page.locator("#f1-detail")).toContainText("Grupo alto 1");
    await expect(page.locator("#f1-detail")).toContainText("Cadastro Único");
    await expect(page.locator("#f1-detail")).toContainText("Comunidade");
    expect(erros).toEqual([]);
    await semGraves(page, "#pane-resultados .side");
    await semGraves(page, "#f1-dock");
  });

  test("cartão muda o componente; seletor leva ao grupo e mostra o hexágono", async ({ page }) => {
    await abrirAgrupamentos(page);
    await page.locator('#f1-cards .card[data-c="onus"]').click();
    let estado = await page.evaluate(() => window.__moradinhaEstado());
    expect(estado.componente).toBe("onus");
    const sel = page.locator("#f1-sel-grupo");
    const valor = await sel.locator("option").nth(1).getAttribute("value");
    await sel.selectOption(valor);
    await expect(page.locator("#f1-detail .bloco-hex")).toContainText("Chance de acontecer por sorteio");
    estado = await page.evaluate(() => window.__moradinhaEstado());
    expect(estado.selecionado).toBeTruthy();
    // a largura do painel não estoura com nomes longos
    expect(await page.locator("#pane-resultados .side").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  });

  test("legenda filtra por tipo; clicar de novo limpa", async ({ page }) => {
    await abrirAgrupamentos(page);
    const linha = page.locator('.legend button[data-classe="alto_alto"]');
    await linha.click();
    await expect(page.locator("#f1-recorte-ativo")).toContainText("alto cercado de altos");
    await page.locator('.legend button[data-classe="alto_alto"]').click();
    await expect(page.locator("#f1-recorte-ativo")).toBeHidden();
  });

  test("gráfico ampliado abre e fecha; barra da composição troca o componente", async ({ page }) => {
    await abrirAgrupamentos(page);
    await page.getByRole("button", { name: /Ampliar o gráfico Por que foi marcado/ }).click();
    await expect(page.locator('.dcard[data-k="porque"]')).toHaveClass(/ampliado/);
    await page.keyboard.press("Escape");
    await expect(page.locator('.dcard[data-k="porque"]')).not.toHaveClass(/ampliado/);
    await page.locator('#f1-gcomp [data-componente="precariedade"]').first().click({ force: true });
    const estado = await page.evaluate(() => window.__moradinhaEstado());
    expect(estado.componente).toBe("precariedade");
  });

  test("Déficit: contorno de grupos é opcional, desligado ao abrir, com legenda quando ligado", async ({ page }) => {
    await abrir(page, "resultados", Q, '#pane-resultados[data-analises="prontas"]');
    const altos = page.locator('.layers input[data-camada="grupos_alto"]');
    await expect(altos).not.toBeChecked();
    await expect(page.locator(".legend-contornos")).toHaveCount(0);
    await altos.check();
    await expect(page.locator(".legend-contornos")).toContainText("grupo alto");
    await expect(page.locator(".legend-contornos")).not.toContainText("grupo baixo");
  });

  test("celular: sem rolagem lateral no tema Agrupamentos", async ({ page }) => {
    await abrirAgrupamentos(page, 390, 800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("Confiabilidade e Metodologia com pacote 1.2", () => {
  test("Cadastro Único: células conferem com o pacote e levam aos pontos", async ({ page }) => {
    const cad = ler("cadunico.json");
    const erros = await abrir(page, "confiabilidade", Q, '#pane-confiabilidade[data-analises="prontas"]');
    await page.locator('.nav-lateral a[href$="#f3-secao-cadunico"]').click();
    await expect(page.locator("#f3-cadunico .celcad")).toHaveCount(cad.comparacao.length);
    await expect(page.locator("#f3-cadunico")).toContainText("A regra, definida antes de olhar o resultado");
    const alvo = cad.comparacao.find((x) => x.nivel === "hexagono" && x.faixa_cobertura === "alta");
    await page.locator(`#f3-cadunico .celcad[data-indicador="${alvo.indicador}"][data-nivel="hexagono"][data-faixa="alta"]`).click();
    await expect(page.locator('#f3-cad-grafico circle[data-dentro="true"]')).toHaveCount(alvo.n);
    expect(erros).toEqual([]);
    await semGraves(page, "#f3-secao-cadunico");
  });

  test("Metodologia explica agrupamentos e Cadastro Único com os parâmetros do pacote", async ({ page }) => {
    await abrir(page, "metodologia", Q, '#met-analises[data-pronto="true"]');
    await expect(page.locator('#met-analises [data-lisa="permutacoes"]')).toHaveText(lisa.parametros.permutacoes.toLocaleString("pt-BR"));
    await expect(page.locator("#met-quadro-cadunico tbody tr")).toHaveCount(ler("cadunico.json").indicadores.length);
    await semGraves(page, "#met-analises");
  });
});

test.describe("pacote anterior (sem agrupamentos nem Cadastro Único)", () => {
  test("Resultados: sem o tema, sem contornos e sem erro", async ({ page }) => {
    const erros = await abrir(page, "resultados", ANTIGO, '[data-pronto="true"]');
    await expect(page.locator('#f1-seg-tema button[data-v="agrupamentos"]')).toBeHidden();
    await expect(page.locator(".layers .contornos-grupos")).toHaveCount(0);
    await expect(page.locator("#f1-detail")).not.toContainText("Cadastro Único");
    expect(erros).toEqual([]);
  });

  test("Confiabilidade e Metodologia: sem as seções novas", async ({ page }) => {
    await page.goto(`/confiabilidade.html${ANTIGO}`);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#f3-secao-cadunico")).toHaveCount(0);
    await expect(page.locator('.nav-lateral a[href$="#f3-secao-cadunico"]')).toBeHidden();
    await page.goto(`/metodologia.html${ANTIGO}`);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#met-analises")).toHaveCount(0);
  });
});
