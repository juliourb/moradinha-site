// Ficha do hexágono (contrato 1.6) no painel de Resultados. "ficticio16" é o
// ficticio15 com a ficha INVENTADA; o ficticio15 (1.5) não tem ficha.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";

const PASTA = join(process.cwd(), "relatorios", "M3");

async function abrir(page, edicao, w = 1440) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(`/resultados.html?dominio=al_rm_maceio&edicao=${edicao}`);
  await page.waitForSelector('#pane-resultados[data-analises="prontas"]', { state: "attached", timeout: 40000 });
  return erros;
}

// Hexágono do pacote de teste escolhido lendo o Parquet no disco (o teste roda no Node).
async function primeiroHex(onde) {
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const arq = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio16", "ficha_conta.parquet");
  const r = await conn.runAndReadAll(`SELECT h3 FROM read_parquet('${arq}') WHERE componente = 'coabitacao' AND ${onde} ORDER BY h3 LIMIT 1`);
  return r.getRowObjectsJS()[0]?.h3 ?? null;
}

async function selecionarOculto(page, oculto) {
  const h3 = await primeiroHex(`domicilios > 50 AND oculto = ${oculto}`);
  expect(h3).not.toBeNull();
  await page.evaluate((h) => window.__moradinhaSelecionarHex(h), h3);
  return h3;
}

test.describe("Ficha do hexágono", () => {
  test("pacote 1.5: sem botão de ficha", async ({ page }) => {
    await abrir(page, "ficticio15");
    await page.locator("#f1-rank tr").first().click();
    await expect(page.locator("#f1-detail h2")).toContainText("Hexágono");
    await expect(page.locator("#f1-ver-ficha")).toHaveCount(0);
  });

  test("hexágono sem ocultação: conta, contribuições, perfil e curva", async ({ page }) => {
    const erros = await abrir(page, "ficticio16");
    const h3 = await selecionarOculto(page, false);
    await page.locator("#f1-ver-ficha").click();
    const dlg = page.locator("#f1-ficha");
    await expect(dlg).toBeVisible();
    await expect(page.locator("#f1-ficha-titulo")).toContainText(h3);
    await expect(dlg.locator("table.ficha-conta tr.resultado")).toContainText("Número do mapa");
    await expect(dlg.locator("[data-oculto]")).toHaveCount(0);
    await expect(dlg.locator("table.ficha-contrib tr.resultado")).toContainText("Taxa do modelo");
    // primeira variável do Censo: perfil e curva com a parte do hexágono
    const botao = dlg.locator('table.ficha-contrib button.link-curva[data-variavel^="d0"]').first();
    await botao.click();
    await expect(botao).toHaveAttribute("aria-expanded", "true");
    const detalhe = dlg.locator("tr.detalhe-variavel:not([hidden])");
    await expect(detalhe.locator("table.ficha-perfil")).toBeVisible();
    await expect(detalhe.locator('svg[data-grafico="curva-modelo"] .posicao-hex')).toHaveCount(1);
    await dlg.screenshot({ path: join(PASTA, "ficha-sem-ocultacao.png") });
    // trocar o componente para precariedade: sem modelo
    await dlg.locator('#f1-ficha-comp button[data-v="precariedade"]').click();
    await expect(dlg.locator("[data-sem-modelo]")).toBeVisible();
    await expect(dlg.locator('table.ficha-conta tr[data-etapa="taxa_unica"]')).toHaveCount(1);
    const r = await new AxeBuilder({ page }).include("#f1-ficha").analyze();
    expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#f1-ficha-backdrop")).toBeHidden();
    await expect(page.locator("#f1-ver-ficha")).toBeFocused();
    expect(erros).toEqual([]);
  });

  test("hexágono oculto: aviso, perfil da variável afetada e domicílios por setor ocultos", async ({ page }) => {
    await abrir(page, "ficticio16");
    await selecionarOculto(page, true);
    await page.locator("#f1-ver-ficha").click();
    const dlg = page.locator("#f1-ficha");
    await expect(dlg.locator("[data-oculto]")).toContainText("menos de 30 domicílios");
    await expect(dlg.locator("table.ficha-setores tbody")).toContainText("oculto");
    await dlg.locator('button.link-curva[data-variavel="d0200"]').click();
    await expect(dlg.locator('tr[data-detalhe="d0200"] .aviso-oculto')).toContainText("Perfil oculto");
    await expect(dlg.locator('tr[data-detalhe="d0200"] svg[data-grafico="curva-modelo"]')).toHaveCount(1);
    await expect(dlg.locator('tr[data-detalhe="d0200"] .posicao-hex')).toHaveCount(0);
    await dlg.screenshot({ path: join(PASTA, "ficha-oculta.png") });
  });

  test("o teto aparece só onde mexeu", async ({ page }) => {
    await abrir(page, "ficticio16");
    const h3 = await primeiroHex("abs(teto) > 1e-9");
    await page.evaluate((h) => window.__moradinhaSelecionarHex(h), h3);
    await page.locator("#f1-ver-ficha").click();
    await page.locator('#f1-ficha-comp button[data-v="coabitacao"]').click();
    await expect(page.locator('#f1-ficha table.ficha-conta tr[data-etapa="teto"]')).toContainText("Teto da área");
  });
});
