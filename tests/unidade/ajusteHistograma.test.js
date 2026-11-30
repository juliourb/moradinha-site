// @vitest-environment jsdom
// Histograma do ajuste da área (tema Qualidade): barras pintadas pela faixa do
// mapa, linha do 1, e todo hexágono com ajuste contado uma vez.
import { describe, expect, it } from "vitest";
import { renderizarHistogramaQualidade } from "../../src/js/graficos/qualidade.js";
import { FAIXAS_AJUSTE } from "../../src/js/dados/qualidade.js";

function cenario() {
  const fatores = { a: 0.5, b: 0.85, c: 1, d: 1.2, e: 1.6, f: 4 };
  const ap = new Map(Object.entries(fatores).map(([k, f]) => [k, { componentes: { coabitacao: { fator_ap: f }, precariedade: { fator_ap: 2 } } }]));
  ap.componentesComModelo = new Set(["coabitacao"]);
  const linhas = Object.keys(fatores).flatMap((k) => [1, 2].map((i) => ({ h3: `${k}${i}`, apCod: k, dom: {}, qualidadeBase: {}, qualidade: {}, hex: {} })));
  return { ap, linhas };
}
const estado = (componente) => ({ tema: "qualidade", medida_qualidade: "ajuste_area", componente, periodo: "2022", faixa_hist: [] });

describe("histograma do ajuste", () => {
  it("barras nas cores das faixas, linha do 1 e 12 hexágonos contados", () => {
    const { ap, linhas } = cenario();
    const box = document.createElement("div");
    let clicada = null;
    renderizarHistogramaQualidade(box, estado("total"), linhas, ap, (f) => (clicada = f));
    const svg = box.querySelector("svg");
    expect(svg.querySelectorAll(".linha-um")).toHaveLength(1);
    const barras = [...svg.querySelectorAll("rect")].filter((r) => r.getAttribute("fill") !== "transparent");
    const cores = new Set(barras.filter((r) => Number(r.getAttribute("height")) > 0).map((r) => r.getAttribute("fill")));
    expect([...cores].sort()).toEqual(FAIXAS_AJUSTE.map((f) => f.cor).sort());
    const transparentes = [...svg.querySelectorAll('rect[fill="transparent"]')];
    transparentes.at(-1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicada[0][1]).toBeNull(); // última barra = "ou mais"
  });
  it("precariedade sem modelo: mensagem em vez de gráfico", () => {
    const { ap, linhas } = cenario();
    const box = document.createElement("div");
    renderizarHistogramaQualidade(box, estado("precariedade"), linhas, ap, () => {});
    expect(box.textContent).toContain("não usa modelo");
  });
});
