// @vitest-environment jsdom
// Diferença moradinha − Cadastro Único (pacote 1.3) e o nome curto da AP.
import { describe, it, expect } from "vitest";
import { montarAnalises } from "../../src/js/dados/analises.js";
import { classeDiferenca, textoGeorreferenciadas } from "../../src/js/dados/diferenca.js";
import { textoDelta } from "../../src/js/ui/diferenca.js";
import { nomeAP } from "../../src/js/util/ap.js";
import { estadoInicial, CHAVE_LOCALSTORAGE } from "../../src/js/estado/pergunta.js";
import { ajustesDaDiferenca } from "../../src/js/ui/pergunta.js";

const cadunico = {
  periodo_comparacao: "2025", min_familias: 30, indicadores: [{ id: "x", componente: "onus", rotulo: "X" }],
  pontos_ap: [], comparacao: [],
  diferenca: { faixa_parecidos: 2, componentes: [{ componente: "onus", indicador: "x" }] },
};
const linhaCad = (h3, indicador, base, familias, dom, taxa) => ({ h3, indicador, familias_base: base, familias, fracao: null, domicilios_ibge: dom, familias_taxa: familias, taxa });
const analises = montarAnalises({
  lisa: { mapas: [], cidade: [] }, lisaHexRows: [], grupoRows: [], cadunico, cadGrupoRows: [],
  cadHexRows: [
    linhaCad("a", "x", 40, 20, 100, 20), linhaCad("a", "consideradas", 40, 40, 100, 40),
    linhaCad("b", "x", 10, null, 100, null), linhaCad("b", "consideradas", 10, 10, 100, 10),
  ],
  cadAreaRows: [
    { nivel: "ap", cod: "1", indicador: "x", domicilios_ibge: 200, familias_base: 50, familias_taxa: 24, taxa: 12 },
    { nivel: "ap", cod: "1", indicador: "consideradas", domicilios_ibge: 200, familias_base: 50, familias_taxa: 50, taxa: 25 },
  ],
});
const linha = (h3, deficit) => [h3, { h3, apCod: "1", hex: { 2025: { onus: { absoluto: deficit } } }, dom: { 2025: 120 } }];
const linhas = new Map([linha("a", 6), linha("b", 30)]);

describe("diferença moradinha − cadastro", () => {
  const dif = analises.diferenca;
  it("hexágono: cada lado com os seus domicílios; classe pela faixa do pacote", () => {
    expect(dif.hexagono(linhas.get("a"), "onus")).toMatchObject({ deficit: 6, familias: 20, taxaMoradinha: 5, taxaMds: 20, delta: -15, domIbge: 100, domMoradinha: 120 });
    expect(dif.classe(linhas.get("a"), "onus")).toBe("mds_maior");
    expect(dif.classe(linhas.get("b"), "onus")).toBe("sem_comparacao");
    expect([-2.01, -2, 0, 2, 2.01, null].map((v) => classeDiferenca(v, 2))).toEqual(["mds_maior", "parecidos", "parecidos", "parecidos", "moradinha_maior", "sem_comparacao"]);
  });
  it("área de ponderação: soma o moradinha de todos os hexágonos e usa a taxa do pacote", () => {
    expect(dif.area(linhas, "ap", "1", "onus")).toMatchObject({ deficit: 36, taxaMoradinha: 15, taxaMds: 12, delta: 3, domMoradinha: 240, domIbge: 200, familias: 24 });
  });
  it("pacote 1.2 não tem diferença", () => {
    const sem = montarAnalises({ lisa: { mapas: [], cidade: [] }, lisaHexRows: [], grupoRows: [], cadunico: { ...cadunico, diferenca: undefined }, cadHexRows: [], cadGrupoRows: [] });
    expect(sem.diferenca).toBeNull();
  });
  it("textos", () => {
    expect([-7.54, 2.35, 0.01, null].map(textoDelta)).toEqual(["−7,5", "+2,4", "0,0", "—"]);
    expect(textoGeorreferenciadas([{ percentual: 79.75 }])).toBe("79,8% no município");
    expect(textoGeorreferenciadas([])).toBeNull();
    expect(["Área 024", "Sé", "AP 01", null].map((n) => nomeAP(n, "270"))).toEqual(["AP 024", "AP Sé", "AP 01", "AP 270"]);
  });
  it("o tema só aceita um componente e o ano do cadastro", () => {
    expect(ajustesDaDiferenca({ componente: "total" }, "2025")).toMatchObject({ componente: "onus", periodo: "2025", comparar: null });
    expect(ajustesDaDiferenca({ componente: "coabitacao" }, "2025").componente).toBe("coabitacao");
    // escolha guardada num pacote 1.3 não vale num pacote anterior
    localStorage.setItem(CHAVE_LOCALSTORAGE, JSON.stringify({ tema: "diferenca" }));
    expect(estadoInicial({ periodos: [{ id: "2025" }], arquivos: { "lisa.json": "" } }).tema).toBe("deficit");
    expect(estadoInicial({ periodos: [{ id: "2025" }], arquivos: { "lisa.json": "", "cadunico_areas.parquet": "" } }).tema).toBe("diferenca");
  });
});
