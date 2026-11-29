// Pacote 1.3: tema "Diferença CadÚnico", painel com três colunas, resumo na
// Confiabilidade e notas na Metodologia. "ficticio13" é o ficticio12 com
// domicílios por setor INVENTADOS; o ficticio12 (1.2) não ganha nada disso.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const Q = "?dominio=al_rm_maceio&edicao=ficticio13";
const ANTERIOR = "?dominio=al_rm_maceio&edicao=ficticio12";
const cad = JSON.parse(readFileSync(join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio13", "cadunico.json"), "utf8"));
const br = (v, casas) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const delta = (v) => (Math.abs(v) < 0.05 ? "0,0" : `${v < 0 ? "−" : "+"}${br(Math.abs(v), 1)}`);
const resumo = (c) => cad.diferenca.componentes.find((x) => x.componente === c);

async function abrir(page, consulta, w = 1440, h = 900) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`/resultados.html${consulta}`);
  await page.waitForSelector('#pane-resultados[data-analises="prontas"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(600);
  return erros;
}
const semGraves = async (page, seletor) => {
  const r = await new AxeBuilder({ page }).include(seletor).analyze();
  const graves = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(graves, graves.map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.target})`).join("\n")).toEqual([]);
};
const botao = (page, v) => page.locator(`#f1-seg-tema button[data-v="${v}"]`);

test.describe("Diferença CadÚnico (pacote 1.3)", () => {
  test("tema: ônus em 2025, legenda, resposta e cartões conferem com o pacote", async ({ page }) => {
    const erros = await abrir(page, Q);
    await expect(botao(page, "diferenca")).toHaveText("Diferença CadÚnico");
    await botao(page, "diferenca").click();
    const estado = await page.evaluate(() => window.__moradinhaEstado());
    expect([estado.componente, estado.periodo]).toEqual(["onus", cad.periodo_comparacao]);
    await expect(page.locator("#f1-sel-per")).toBeDisabled();
    await expect(page.locator('#f1-seg-comp button[data-v="total"]')).toBeDisabled();
    await expect(page.locator("#f1-dock")).toBeHidden();
    await expect(page.locator("#f1-ctl-medida")).toBeHidden();
    await expect(page.locator(".legend")).toContainText("Diferença: moradinha − MDS, por 100 domicílios");
    for (const nome of ["MDS maior", "parecidos", "moradinha maior", `menos de ${cad.min_familias} famílias`]) {
      await expect(page.locator(".legend .legend-classes")).toContainText(nome);
    }
    await expect(page.locator("#f1-ans-big")).toContainText(delta(resumo("onus").delta));
    await expect(page.locator("#f1-ans-range")).toContainText(br(resumo("onus").mediana_abs, 1));
    await page.locator('#f1-cards .card[data-c="coabitacao"]').click();
    await page.locator('#f1-cards .card[data-c="coabitacao"]').click();
    await expect(page.locator("#f1-ans-big")).toContainText(delta(resumo("coabitacao").delta));
    await semGraves(page, "#pane-resultados .side");
    await botao(page, "deficit").click();
    await expect(page.locator("#f1-dock")).toBeVisible();
    await expect(page.locator("#f1-sel-per")).toBeEnabled();
    await expect(page.locator('#f1-seg-comp button[data-v="total"]')).toBeEnabled();
    expect(erros).toEqual([]);
  });

  test("painel: hexágono, AP e domínio, com os rótulos combinados", async ({ page }) => {
    await abrir(page, Q);
    await botao(page, "diferenca").click();
    // o hexágono com mais famílias consideradas tem valores nas três colunas
    await page.evaluate((h) => window.__moradinhaSelecionarHex(h), "888185c281fffff");
    const tabela = page.locator("#f1-detail .tabela-dif");
    await expect(tabela.locator("thead th")).toHaveCount(3);
    await expect(tabela.locator("thead th").nth(0)).toHaveText("Hexágono");
    await expect(tabela.locator("thead th").nth(1)).toHaveText(/^AP /);
    await expect(tabela.locator("thead th").nth(2)).toHaveText("Grande Maceió");
    for (const r of ["Total moradinha (2025)", "Total IBGE (2022)", "Domicílios moradinha", "Famílias MDS", "Taxa moradinha", "Taxa MDS", "Delta moradinha − MDS"]) {
      await expect(tabela).toContainText(r);
    }
    const bloco = tabela.locator('tbody[data-componente="onus"]');
    const celula = (rotulo) => bloco.locator("tr", { hasText: rotulo }).locator("td").nth(2);
    await expect(celula("Taxa MDS")).toHaveText(br(resumo("onus").taxa_mds, 1));
    await expect(celula("Taxa moradinha")).toHaveText(br(resumo("onus").taxa_moradinha, 1));
    await expect(celula("Delta moradinha − MDS")).toHaveText(delta(resumo("onus").delta));
    await expect(tabela.locator("tbody.totais tr").nth(1).locator("td").nth(2)).toHaveText(br(cad.domicilios_ibge.ocupados, 0));
    await expect(page.locator("#f1-detail")).not.toContainText("Área 0");
    expect(await page.locator("#pane-resultados .side").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await semGraves(page, "#pane-resultados .side");
    // no tema Déficit o painel do hexágono usa a mesma tabela
    await botao(page, "deficit").click();
    await expect(page.locator("#f1-detail .tabela-dif")).toBeVisible();
    await expect(page.locator("#f1-detail .tabela-cad")).toHaveCount(0);
  });

  test("Confiabilidade mostra a diferença antes da correlação; Metodologia traz as notas", async ({ page }) => {
    await page.goto(`/confiabilidade.html${Q}`);
    await page.locator('.nav-lateral a[href$="#f3-secao-cadunico"]').click();
    const tabela = page.locator("#f3-dif-tabela");
    await expect(tabela.locator("tbody tr")).toHaveCount(3);
    await expect(tabela.locator('tr[data-componente="onus"]')).toContainText(delta(resumo("onus").delta));
    await expect(page.locator("#f3-cadunico")).toContainText("Apoio: a ordem das áreas");
    await semGraves(page, "#f3-secao-cadunico");
    await page.goto(`/metodologia.html${Q}`);
    await page.waitForSelector('#met-analises[data-pronto="true"]', { state: "attached", timeout: 30000 });
    const notas = page.locator("#met-cadunico-diferenca");
    await expect(notas).toBeVisible();
    await expect(notas).toContainText("só domicílios ocupados");
    await expect(notas).toContainText("de 74,0% a 81,5%, conforme o município");
    await expect(notas).toContainText(br(cad.domicilios_ibge.ocupados, 0));
  });

  test("pacote 1.2: sem o tema, com a tabela anterior e sem as notas novas", async ({ page }) => {
    const erros = await abrir(page, ANTERIOR);
    await expect(botao(page, "diferenca")).toBeHidden();
    await page.evaluate(() => window.__moradinhaSelecionarHex("8881850265fffff"));
    await expect(page.locator("#f1-detail .tabela-cad")).toBeVisible();
    await expect(page.locator("#f1-detail .tabela-dif")).toHaveCount(0);
    await page.goto(`/metodologia.html${ANTERIOR}`);
    await page.waitForSelector('#met-analises[data-pronto="true"]', { state: "attached", timeout: 30000 });
    await expect(page.locator("#met-cadunico-diferenca")).toHaveCount(0);
    expect(erros).toEqual([]);
  });
});
