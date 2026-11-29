import { describe, it, expect } from "vitest";
import { latLngToCell, cellToBoundary } from "h3-js";
import { montarAnalises, grupoEmFoco, textoChance, percentual, pontosComparacao } from "../../src/js/dados/analises.js";
import { indexarComunidades } from "../../src/js/dados/comunidades.js";
import { formatar } from "../../src/js/util/formato.js";

const linhaLisa = (h3, classe, grupo) => ({ componente: "total", medida: "absoluto", periodo: "2025", h3, classe, grupo, valor: 1, valor_vizinhos: 1, n_vizinhos: 6, p: 0.01 });
const analises = montarAnalises({
  lisa: { mapas: [], cidade: [] },
  lisaHexRows: [linhaLisa("d", "baixo_baixo", 1), linhaLisa("b", "alto_alto", 2), linhaLisa("a", "alto_alto", 1), linhaLisa("c", "alto_alto", 1), linhaLisa("e", "sem_marca", 0)],
  grupoRows: [],
  cadunico: { periodo_comparacao: "2025", indicadores: [{ id: "x", componente: "onus" }], pontos_ap: [], comparacao: [{ indicador: "x", nivel: "hexagono", faixa_cobertura: "baixa", n: 1 }, { indicador: "x", nivel: "hexagono", faixa_cobertura: "media", n: 1 }] },
  cadHexRows: ["a", "b", "c"].flatMap((h3, i) => [
    { h3, indicador: "x", familias_base: 40, familias: 10, fracao: 0.25 },
    { h3, indicador: "consideradas", familias_base: [90, 10, 50][i], familias: null, fracao: null },
  ]),
  cadGrupoRows: [],
});
const linhas = new Map(["a", "b", "c", "d"].map((h3) => [h3, { h3, apCod: h3 === "c" ? "2" : "1", hex: { 2025: { onus: { absoluto: 5 } } }, dom: { 2025: 100 } }]));
const apMap = new Map([["1", { ap_nome: "Centro" }], ["2", { ap_nome: "Norte" }]]);

describe("agrupamentos", () => {
  it("lista os grupos altos antes dos baixos e nomeia pela área de ponderação", () => {
    const g = analises.grupos("total", "absoluto", "2025", linhas, apMap);
    expect(g.map((x) => x.id)).toEqual(["alto_alto|1", "alto_alto|2", "baixo_baixo|1"]);
    expect(g[0].nome).toBe("Grupo alto 1 · Centro e mais 1");
    expect(grupoEmFoco(g, "d")).toEqual({ grupo: g[2], escolhido: true });
    expect(grupoEmFoco(g, "e").grupo).toBe(g[0]);
  });
  it("chance e percentual", () => {
    expect(textoChance(0.0004, formatar)).toBe("menos de 1 em 1.000");
    expect(textoChance(0.0035, formatar)).toBe("0,35 em 100");
    expect(percentual(1, 0)).toBeNull();
  });
  it("faixas de cobertura seguem as contagens do pacote", () => {
    const p = pontosComparacao(analises, linhas, apMap, "x", "hexagono");
    expect(p.map((x) => [x.id, x.faixa])).toEqual([["a", "alta"], ["b", "baixa"], ["c", "media"]]);
    expect(p[0]).toMatchObject({ modelo: 5, cadastro: 25, cobertura: 90 });
  });
});

describe("comunidades", () => {
  const h = latLngToCell(-9.65, -35.73, 8);
  const anel = cellToBoundary(h, true);
  const cx = anel.slice(0, -1).reduce((s, p) => s + p[0], 0) / (anel.length - 1);
  const cy = anel.slice(0, -1).reduce((s, p) => s + p[1], 0) / (anel.length - 1);
  const quadrado = (x, y, d) => [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]];
  const idx = indexarComunidades({ features: [
    { properties: { nome: "Dentro" }, geometry: { type: "Polygon", coordinates: quadrado(cx, cy, 0.0005) } },
    { properties: { nome: "Longe" }, geometry: { type: "Polygon", coordinates: quadrado(cx + 1, cy, 0.0005) } },
  ] });
  it("acha a comunidade sob o ponto e a que toca o hexágono", () => {
    expect(idx.total).toBe(2);
    expect(idx.noPonto([cx, cy])).toEqual(["Dentro"]);
    expect(idx.noPonto([cx + 0.01, cy])).toEqual([]);
    expect(idx.noHexagono(h)).toEqual(["Dentro"]);
  });
});
