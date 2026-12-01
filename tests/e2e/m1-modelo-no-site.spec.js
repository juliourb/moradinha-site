// M1 (fase A do "modelo no site", 30/11): tema "Ajuste da área" no explorador e
// "O modelo em cada cidade" na Metodologia, com as edições a416a54 (pacote 1.4).
// As capturas vão para relatorios/M1/ (o CI as publica como artefato).
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { edicaoPadrao } from "./catalogo.js";

const PASTA = join(process.cwd(), "relatorios", "M1");
mkdirSync(PASTA, { recursive: true });

const CIDADES = [
  { id: "sp_capital", nome: "sp", fora: { coabitacao: 156, onus: 118 }, areas: 332 },
  { id: "al_rm_maceio", nome: "maceio", fora: { coabitacao: 22, onus: 1 }, areas: 53 },
];

function observarErros(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}

async function abrirResultados(page, dominio, edicao) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/resultados.html?dominio=${dominio}&edicao=${edicao}`);
  await page.waitForSelector('#pane-resultados[data-analises="prontas"]', { state: "attached", timeout: 60000 });
}

async function escolherAjuste(page) {
  await page.click('#f1-seg-tema button[data-v="qualidade"]');
  await page.click("#f1-sel-medida-qualidade");
  await page.locator('.mq-opcao[data-v="ajuste_area"]').click();
}

/** Áreas por faixa, lidas da legenda (segunda contagem de cada linha). */
async function areasNaLegenda(page) {
  return page.$$eval("#f1-legend [data-faixa-ajuste]", (linhas) =>
    Object.fromEntries(linhas.map((l) => [l.dataset.faixaAjuste, Number(l.querySelectorAll(".n")[1].textContent.replace(/\D/g, ""))]))
  );
}

test.describe("Tema Ajuste da área", () => {
  for (const c of CIDADES) {
    test(`${c.nome}: faixas, conferência das áreas, Total e precariedade`, async ({ page }) => {
      test.setTimeout(120000);
      const erros = observarErros(page);
      await abrirResultados(page, c.id, "a416a54");
      await escolherAjuste(page);

      for (const comp of ["coabitacao", "onus"]) {
        await page.click(`#f1-seg-comp button[data-v="${comp}"]`);
        await expect(page.locator("#f1-legend [data-faixa-ajuste]")).toHaveCount(6);
        const areas = await areasNaLegenda(page);
        expect(areas.muito_a_mais + areas.muito_a_menos).toBe(c.fora[comp]);
        expect(Object.entries(areas).filter(([k]) => k !== "sem_ajuste").reduce((s, [, v]) => s + v, 0)).toBe(c.areas);
        if (comp === "onus") await expect(page.locator("#f1-legend")).toContainText("quem pode ter ônus");
        await expect(page.locator("#f1-legend")).toContainText("aprendeu também com a própria área");
        await expect(page.locator("#f1-aviso-mapa")).toBeHidden();
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(PASTA, `${c.nome}-ajuste-${comp}.png`) });
      }

      await page.click('#f1-seg-comp button[data-v="total"]');
      await expect(page.locator("#f1-legend")).toContainText("mostra a coabitação");
      const areasTotal = await areasNaLegenda(page);
      expect(areasTotal.muito_a_mais + areasTotal.muito_a_menos).toBe(c.fora.coabitacao);
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(PASTA, `${c.nome}-ajuste-total.png`) });

      await page.click('#f1-seg-comp button[data-v="precariedade"]');
      await expect(page.locator("#f1-aviso-mapa")).toBeVisible();
      await expect(page.locator("#f1-aviso-mapa-txt")).toContainText("não usa modelo");
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(PASTA, `${c.nome}-ajuste-precariedade.png`) });

      // Gráficos de qualidade: histograma com as cores das faixas e a linha do 1.
      await page.click('#f1-seg-comp button[data-v="coabitacao"]');
      await page.click('#f1-carrossel-pontos button[data-i="1"]');
      await expect(page.locator("#f1-qhist svg .linha-um")).toHaveCount(1);
      await page.screenshot({ path: join(PASTA, `${c.nome}-ajuste-graficos.png`), fullPage: true });

      const r = await new AxeBuilder({ page }).include("#f1-legend").analyze();
      expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
      expect(erros).toEqual([]);
    });
  }

  test("edição anterior ao pacote 1.4: a medida não aparece", async ({ page }) => {
    const erros = observarErros(page);
    await abrirResultados(page, "al_rm_maceio", "e0cc1b0");
    await page.click('#f1-seg-tema button[data-v="qualidade"]');
    await page.click("#f1-sel-medida-qualidade");
    await expect(page.locator('.mq-opcao[data-v="ajuste_area"]')).toBeHidden();
    await expect(page.locator('.mq-opcao[data-v="cv_ap"]')).toBeVisible();
    expect(erros).toEqual([]);
  });
});

test.describe("Metodologia: O modelo em cada cidade", () => {
  test("treino e pesos das duas cidades, avisos e quadro com oito medidas", async ({ page, request }) => {
    const erros = observarErros(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/metodologia.html?dominio=al_rm_maceio&edicao=a416a54");
    await page.waitForSelector('#met-modelo-cidades[data-pronto="true"]', { timeout: 40000 });
    const treino = page.locator("#met-modelo-treino tbody tr");
    await expect(treino).toHaveCount(6);
    await expect(page.locator('#met-modelo-treino tr[data-componente="precariedade"]').first()).toContainText("sem modelo");
    await expect(page.locator("#met-modelo-pesos thead")).toContainText("Grande Maceió");
    await expect(page.locator("#met-modelo-pesos thead")).toContainText("São Paulo");
    await expect(page.locator("#met-modelo-cidades")).toContainText("Peso não é causa");
    await expect(page.locator("#met-n-medidas")).toHaveText("oito");
    await expect(page.locator('#met-quadro-qualidade tr[data-medida="ajuste_area"]')).toHaveCount(1);
    await page.locator("#modelo-em-cada-cidade").scrollIntoViewIfNeeded();
    await page.locator("#met-modelo-cidades").screenshot({ path: join(PASTA, "metodologia-modelo-em-cada-cidade.png") });

    // um componente por vez
    await expect(page.locator("#met-modelo-cidades")).toContainText("cômodo");
    await page.click('#met-modelo-comp button[data-v="onus"]');
    await expect(page.locator("#met-modelo-cidades")).toContainText("pode ter ônus");
    await expect(page.locator("#met-modelo-pesos")).toHaveAttribute("data-componente", "onus");
    await expect(page.locator("#met-modelo-pesos thead th")).toHaveCount(3);
    await page.locator("#met-modelo-cidades").screenshot({ path: join(PASTA, "metodologia-pesos-onus.png") });

    // As curvas só aparecem quando o modelo.json da edição padrão de TODAS as cidades
    // declara a máscara por domicílios (pacote 1.5 ou mais novo); senão, o aviso (E86).
    const comMascara = [];
    for (const id of ["al_rm_maceio", "sp_capital"]) {
      const { origem } = await edicaoPadrao(request, id);
      const modelo = await (await request.get(`/${origem}/modelo.json`)).json();
      const usados = Object.values(modelo).filter((m) => m?.usado === true);
      comMascara.push(usados.length > 0 && usados.every((m) => m.mascara_d17 === "domicilios"));
    }
    if (comMascara.every(Boolean)) {
      await expect(page.locator("button.link-curva").first()).toBeVisible();
      await expect(page.locator("#met-curvas-aviso")).toHaveCount(0);
    } else {
      await expect(page.locator("button.link-curva")).toHaveCount(0);
      await expect(page.locator("#met-curvas-aviso")).toBeVisible();
    }
    await page.locator("#met-quadro-qualidade").screenshot({ path: join(PASTA, "metodologia-quadro-qualidade.png") });
    const r = await new AxeBuilder({ page }).include("#met-modelo-cidades").analyze();
    expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
    expect(erros).toEqual([]);
  });

  test("pop-up da curva com modelo.json que declara a máscara por domicílios (simulado)", async ({ page }) => {
    const erros = observarErros(page);
    await page.route("**/modelo.json", async (rota) => {
      const r = await rota.fetch();
      const m = await r.json();
      const marcado = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, mascara_d17: "domicilios" }]));
      await rota.fulfill({ response: r, json: marcado });
    });
    // contrato 1.5 simulado: o manifesto declara o categorias.json, com nomes de teste
    await page.route("**/manifesto.json", async (rota) => {
      const r = await rota.fetch();
      const m = await r.json();
      await rota.fulfill({ response: r, json: { ...m, arquivos: { ...m.arquivos, "categorias.json": "0".repeat(64) } } });
    });
    const especie = (rotulo, fim) => ({ variavel: "d0200", rotulo, nome: `Domicílios de teste, Tipo de espécie é ${fim}`, origem: "ibge", dicionario_versao: "20261113" });
    const categorias = [
      especie("V00047", "casa"), especie("V00048", "casa de vila ou em condomínio"), especie("V00049", "apartamento"),
      { variavel: "luz_allangle", rotulo: "(-inf, 9.6883099172113027)", nome: "Luz noturna", origem: "projeto", dicionario_versao: null, unidade: "nW/(cm²·sr)" },
    ];
    await page.route("**/categorias.json", (rota) => rota.fulfill({ json: categorias }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/metodologia.html?dominio=al_rm_maceio&edicao=a416a54");
    await page.waitForSelector('#met-modelo-cidades[data-pronto="true"]', { timeout: 40000 });
    await page.click('#met-modelo-comp button[data-v="onus"]');
    // pop-up da curva: categorias (espécie) e território (luz noturna, só Maceió)
    await page.click('button.link-curva[data-variavel="d0200"]');
    await expect(page.locator("#met-curva-backdrop")).toBeVisible();
    await expect(page.locator('#met-curva-grafico svg[data-grafico="curva-modelo"] rect')).not.toHaveCount(0);
    await expect(page.locator("#met-curva-dialog .ajuda")).toHaveCount(1);
    // nomes das categorias: o começo comum sai do eixo e vai para a nota
    const eixo = page.locator('#met-curva-grafico svg[data-grafico="curva-modelo"] .axis text');
    await expect(eixo.filter({ hasText: /^casa$/ })).toHaveCount(1);
    await expect(eixo.filter({ hasText: /^apartamento$/ })).toHaveCount(1);
    await expect(page.locator("#met-curva-nota")).toContainText('começam por "Domicílios de teste, Tipo de espécie é"');
    await expect(page.locator("#met-curva-nota")).toContainText("13/11/2026");
    await page.locator("#met-curva-dialog").screenshot({ path: join(PASTA, "metodologia-curva-especie-onus.png") });
    await page.keyboard.press("Escape");
    await expect(page.locator("#met-curva-backdrop")).toBeHidden();
    await page.click('button.link-curva[data-variavel="luz_allangle"]');
    await expect(page.locator("#met-curva-grafico .curva-legenda span")).toHaveCount(2); // 1 cidade (span + amostra de cor)
    await expect(page.locator("#met-curva-grafico svg")).toContainText("nW/(cm²·sr)");
    await page.locator("#met-curva-dialog").screenshot({ path: join(PASTA, "metodologia-curva-luz-onus.png") });
    await page.click("#met-curva-fechar");
    const r = await new AxeBuilder({ page }).include("#met-modelo-cidades").analyze();
    expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
    expect(erros).toEqual([]);
  });

  test("edição antiga: quadro volta a sete medidas, sem o ajuste", async ({ page }) => {
    await page.goto("/metodologia.html?dominio=al_rm_maceio&edicao=1946c74");
    await page.waitForSelector('#met-modelo-cidades[data-pronto="true"]', { timeout: 40000 });
    await expect(page.locator("#met-n-medidas")).toHaveText("sete");
    await expect(page.locator('#met-quadro-qualidade tr[data-medida="ajuste_area"]')).toHaveCount(0);
  });

  test("Confiabilidade → Por quê? leva à seção", async ({ page }) => {
    await page.goto("/confiabilidade.html?dominio=sp_capital&edicao=a416a54");
    const link = page.locator("a.link-modelo-cidades");
    await link.waitFor({ state: "attached", timeout: 40000 });
    expect(await link.getAttribute("href")).toContain("metodologia.html?dominio=sp_capital&edicao=a416a54#modelo-em-cada-cidade");
  });
});
