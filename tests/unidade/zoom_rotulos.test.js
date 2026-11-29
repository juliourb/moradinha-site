// Ajustes de 28/11: contas do zoom no eixo vertical, rótulos do pipeline e leitura
// da razão do estoque sem número finito.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { aproximar, mover, enquadrar, temZoom, prender } from "../../src/js/util/zoomEixo.js";
import { ROTULO_TABELA } from "../../src/js/util/rotulosTabelas.js";
import { escapar } from "../../src/js/util/escapar.js";
import { montarEstrutura } from "../../src/js/dados/pacote.js";

describe("zoom no eixo vertical", () => {
  const limites = [0, 100];

  it("aproxima em torno do centro, que fica na mesma posição", () => {
    expect(aproximar([0, 100], 0.5, 80, limites)).toEqual([40, 90]);
    expect(temZoom([40, 90], limites)).toBe(true);
    expect(temZoom(limites, limites)).toBe(false);
  });

  it("afastar nunca passa do eixo inteiro", () => {
    expect(aproximar([40, 90], 4, 80, limites)).toEqual([0, 100]);
  });

  it("mover não sai dos limites nem muda o tamanho", () => {
    expect(mover([40, 60], 100, limites)).toEqual([80, 100]);
    expect(mover([40, 60], -100, limites)).toEqual([0, 20]);
  });

  it("há um menor intervalo (1/200 do eixo)", () => {
    const [a, b] = prender([50, 50], limites);
    expect(b - a).toBeCloseTo(0.5);
  });

  it("enquadra a faixa de 95% com folga; sem faixa, uma janela em volta do valor", () => {
    expect(enquadrar({ v: 50, lo: 40, hi: 60 }, limites)).toEqual([37, 63]);
    expect(enquadrar({ v: 50, lo: null, hi: null }, limites)).toEqual([45, 55]);
  });
});

describe("rótulos das tabelas do pipeline", () => {
  const pasta = join(process.cwd(), "pacotes");
  const reais = readdirSync(pasta, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("teste_"))
    .map((e) => e.name)
    .flatMap((d) => readdirSync(join(pasta, d)).filter((e) => e !== "ficticio").map((e) => join(pasta, d, e, "pipeline.json")));

  it("toda tabela dos pacotes publicados tem rótulo curto", () => {
    expect(reais.length).toBeGreaterThan(0);
    const semRotulo = reais.flatMap((f) => JSON.parse(readFileSync(f, "utf8")).etapas.map((e) => e.saidas?.[0])).filter((t) => t && !ROTULO_TABELA[t]);
    expect(semRotulo).toEqual([]);
  });

  it("texto do pacote com sinais de marcação é escapado", () => {
    expect(escapar('indicadores classe_<n> & "x"')).toBe("indicadores classe_&lt;n&gt; &amp; &quot;x&quot;");
  });
});

describe("razão do estoque sem número finito", () => {
  it("infinito vira 'sem dado'", () => {
    const base = { fracao_imputada: 0, fracao_sigilo: 0, n_setores: 1, fonte_estoque: "x", hex_novo: false, enderecos_cnefe: null };
    const { linhas } = montarEstrutura({
      hexRows: [], baseRows: [], apRows: [],
      atrRows: [{ h3: "a", n_municipios: 1, n_aps: 1, recortes: "" }],
      qualRows: [{ ...base, h3: "a", periodo: "2023", g_estoque: Infinity }, { ...base, h3: "a", periodo: "2024", g_estoque: 1.2 }],
    });
    expect(linhas.get("a").qualidade["2023"].gEstoque).toBeNull();
    expect(linhas.get("a").qualidade["2024"].gEstoque).toBe(1.2);
  });
});
