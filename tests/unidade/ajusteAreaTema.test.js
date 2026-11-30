// Tema "Ajuste da área" (pedido de Julio, 30/11): faixas fixas, só componentes
// com modelo, Total = coabitação, e a conferência combinada contra os pacotes
// a416a54 publicados (áreas abaixo de 0,80 ou acima de 1,25).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, beforeAll } from "vitest";
import { DuckDBInstance } from "@duckdb/node-api";
import { montarEstrutura, contratoAoMenos } from "../../src/js/dados/pacote.js";
import {
  valorMedidaQualidade, indiceFaixaAjuste, resumoAjuste, temAjusteArea, lerComponentesComModelo, componenteDoAjuste, FAIXAS_AJUSTE,
} from "../../src/js/dados/qualidade.js";

function apDe(fatores, comModelo = ["coabitacao", "onus"]) {
  const ap = new Map([["ap1", { componentes: Object.fromEntries(Object.entries(fatores).map(([c, f]) => [c, { fator_ap: f }])) }]]);
  ap.componentesComModelo = new Set(comModelo);
  return ap;
}
const linha = { h3: "a", apCod: "ap1", dom: {}, qualidadeBase: {}, qualidade: {}, hex: {} };

describe("faixas do ajuste", () => {
  it("cortes: zero e 0,79 na primeira; 0,80 e 0,8999 na segunda; 0,90 a 1,10 perto; 1,10 exclusivo acima; 1,25 na quarta", () => {
    expect([0, 0.79, 0.8, 0.8999, 0.9, 1, 1.1, 1.1001, 1.25, 1.2501, 3].map(indiceFaixaAjuste)).toEqual([0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4]);
    expect(indiceFaixaAjuste(null)).toBeNull();
    expect(FAIXAS_AJUSTE).toHaveLength(5);
  });
  it("lê o fator da AP só em componente com modelo; Total mostra a coabitação", () => {
    const ap = apDe({ coabitacao: 0.85, onus: 1.3, precariedade: 2 });
    expect(valorMedidaQualidade(linha, "2025", "ajuste_area", "onus", ap)).toBe(1.3);
    expect(valorMedidaQualidade(linha, "2025", "ajuste_area", "total", ap)).toBe(0.85);
    expect(componenteDoAjuste("total")).toBe("coabitacao");
    expect(valorMedidaQualidade(linha, "2025", "ajuste_area", "precariedade", ap)).toBeNull();
  });
  it("sem a lista de componentes com modelo, não supõe modelo", () => {
    const ap = apDe({ coabitacao: 0.85 });
    delete ap.componentesComModelo;
    expect(valorMedidaQualidade(linha, "2025", "ajuste_area", "coabitacao", ap)).toBeNull();
    expect(temAjusteArea(ap)).toBe(false);
  });
  it("componentes com modelo vêm do modelo.json (usado = true)", () => {
    expect([...lerComponentesComModelo({ coabitacao: { usado: true }, onus: { usado: true }, precariedade: { usado: false } })]).toEqual(["coabitacao", "onus"]);
  });
  it("contrato: 1.4 ≥ 1.4, 1.10 > 1.4, 1.3 < 1.4", () => {
    expect(contratoAoMenos({ contrato: "1.4" }, "1.4")).toBe(true);
    expect(contratoAoMenos({ contrato: "1.10" }, "1.4")).toBe(true);
    expect(contratoAoMenos({ contrato: "1.3" }, "1.4")).toBe(false);
  });
});

// Conferência do pedido: áreas com ajuste abaixo de 0,80 ou acima de 1,25.
const CONFERENCIA = [
  { dominio: "sp_capital", componente: "coabitacao", fora: 156, de: 332 },
  { dominio: "sp_capital", componente: "onus", fora: 118, de: 332 },
  { dominio: "al_rm_maceio", componente: "coabitacao", fora: 22, de: 53 },
  { dominio: "al_rm_maceio", componente: "onus", fora: 1, de: 53 },
];

const pacotes = {};
beforeAll(async () => {
  const instancia = await DuckDBInstance.create(":memory:");
  const conn = await instancia.connect();
  const ler = async (sql) => (await (await conn.run(sql)).getRowObjects()).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])));
  for (const dominio of ["sp_capital", "al_rm_maceio"]) {
    const pasta = join(process.cwd(), "pacotes", dominio, "a416a54");
    const p = (arq) => join(pasta, arq).replace(/\\/g, "/");
    const [atrRows, apRows] = await Promise.all([ler(`SELECT * FROM read_parquet('${p("hex_atributos.parquet")}')`), ler(`SELECT * FROM read_parquet('${p("ap.parquet")}')`)]);
    const { linhas, ap } = montarEstrutura({ hexRows: [], baseRows: [], qualRows: [], atrRows, apRows });
    ap.componentesComModelo = lerComponentesComModelo(JSON.parse(readFileSync(join(pasta, "modelo.json"), "utf8")));
    pacotes[dominio] = { linhas: [...linhas.values()], ap };
  }
}, 60000);

describe("conferência nos pacotes a416a54", () => {
  for (const c of CONFERENCIA) {
    it(`${c.dominio} ${c.componente}: ${c.fora} de ${c.de} áreas fora de 0,80–1,25`, () => {
      const r = resumoAjuste(pacotes[c.dominio].linhas, pacotes[c.dominio].ap, c.componente);
      const fora = r.faixas[0].areas + r.faixas[4].areas;
      const com = r.faixas.reduce((s, f) => s + f.areas, 0);
      expect(fora).toBe(c.fora);
      expect(com).toBe(c.de);
    });
  }
  it("precariedade não tem ajuste (sem modelo nas duas cidades)", () => {
    for (const d of Object.values(pacotes)) {
      const r = resumoAjuste(d.linhas, d.ap, "precariedade");
      expect(r.comModelo).toBe(false);
      expect(r.faixas.every((f) => f.hex === 0 && f.areas === 0)).toBe(true);
    }
  });
  it("todo hexágono cai numa faixa ou em 'sem ajuste'", () => {
    for (const d of Object.values(pacotes)) {
      const r = resumoAjuste(d.linhas, d.ap, "onus");
      expect(r.faixas.reduce((s, f) => s + f.hex, 0) + r.sem.hex).toBe(d.linhas.length);
    }
  });
});
