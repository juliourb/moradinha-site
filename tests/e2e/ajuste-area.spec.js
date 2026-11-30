// Painel do hexágono: a conta do ajuste da área. "ficticio14" é o ficticio13
// com a previsão do modelo INVENTADA (1.4); o ficticio13 (1.3) não a traz.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function abrir(page, edicao, w = 1440) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(`/resultados.html?dominio=al_rm_maceio&edicao=${edicao}`);
  await page.waitForSelector('#pane-resultados[data-analises="prontas"]', { state: "attached", timeout: 40000 });
  await page.locator("#f1-rank tr").first().click();
  await expect(page.locator("table.conta-area")).toBeVisible();
  return erros;
}

test.describe("Ajuste da área no painel do hexágono", () => {
  for (const w of [1024, 1440]) {
    test(`pacote 1.4 em ${w}: a conta completa, sem rolagem lateral`, async ({ page }) => {
      const erros = await abrir(page, "ficticio14", w);
      const tabela = page.locator("table.conta-area");
      for (const rotulo of ["Modelo previu", "Ajuste da área", "Amostra do Censo mediu", "Parte que tem ônus", "No mapa (área inteira)"]) {
        await expect(tabela).toContainText(rotulo);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w + 1);
      expect(await tabela.evaluate((t) => t.scrollWidth - t.parentElement.clientWidth)).toBeLessThanOrEqual(1);
      const r = await new AxeBuilder({ page }).include('[data-bloco="ajuste-area"]').analyze();
      expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
      expect(erros).toEqual([]);
    });
  }
  test("pacote anterior: avisa que não há ajuste da área", async ({ page }) => {
    await abrir(page, "ficticio13");
    const bloco = page.locator('[data-bloco="ajuste-area"]');
    await expect(bloco).toContainText("ainda não traz a previsão do modelo");
    await expect(bloco.locator("table")).not.toContainText("Modelo previu");
    await expect(bloco).toContainText("podem ter ônus");
  });
});
