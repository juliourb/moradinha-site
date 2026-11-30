// Conta do ajuste da área (painel do hexágono) e regra V16 do validador.
import { describe, it, expect } from "vitest";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DuckDBInstance } from "@duckdb/node-api";
import { validarPacote } from "../../ferramentas/validar.mjs";
import { contaDaArea } from "../../src/js/ui/ajusteArea.js";

const base = { direta: 200, direta_cv: 20, motor_2022: 180, sem_direta: false, ressalva: false };

describe("contaDaArea", () => {
  it("pacote 1.4: modelo × ajuste = amostra; amostra × ajuste ao total = mapa", () => {
    const c = contaDaArea({ ...base, modelo_2022: 160, fator_ap: 1.25, taxa_onus: null, fator_total: 0.9 }, "coabitacao");
    expect(c.modelo * c.fatorArea).toBeCloseTo(c.amostra, 9);
    expect(c.noMapa).toBe(180);
  });
  it("ônus: entra a parte que tem ônus", () => {
    const c = contaDaArea({ ...base, motor_2022: 240, modelo_2022: 250, fator_ap: 0.8, taxa_onus: 0.25, fator_total: 1.2 }, "onus");
    expect(c.noMapa).toBeCloseTo(200 * 0.25 * 1.2, 9);
  });
  it("pacote antigo: sem modelo nem ajuste da área; ônus sem número do mapa", () => {
    const c = contaDaArea(base, "coabitacao");
    expect([c.modelo, c.fatorArea, c.noMapa]).toEqual([null, null, 180]);
    expect(c.fatorTotal).toBeCloseTo(0.9, 9);
    expect(contaDaArea(base, "onus").noMapa).toBeNull();
  });
  it("área sem número da amostra não mostra amostra, ajuste nem mapa", () => {
    const c = contaDaArea({ ...base, sem_direta: true, direta: null, motor_2022: null, modelo_2022: 5, fator_ap: null }, "coabitacao");
    expect([c.amostra, c.fatorArea, c.fatorTotal, c.noMapa, c.cv]).toEqual([null, null, null, null, null]);
  });
});

describe("validador: regra V16 (ajuste da área)", () => {
  const origem = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio14");
  async function comTroca(expressao) {
    const copia = mkdtempSync(join(tmpdir(), "v16-"));
    try {
      cpSync(origem, copia, { recursive: true });
      const arquivo = join(copia, "ap.parquet");
      const conn = await (await DuckDBInstance.create(":memory:")).connect();
      await conn.run(`COPY (SELECT * REPLACE (${expressao}) FROM read_parquet('${join(origem, "ap.parquet")}')) TO '${arquivo}' (FORMAT PARQUET)`);
      const m = JSON.parse(readFileSync(join(copia, "manifesto.json"), "utf8"));
      m.arquivos["ap.parquet"] = createHash("sha256").update(readFileSync(arquivo)).digest("hex");
      writeFileSync(join(copia, "manifesto.json"), JSON.stringify(m));
      return (await validarPacote(copia)).falhas.map((f) => f.regra);
    } finally {
      rmSync(copia, { recursive: true, force: true });
    }
  }
  it("o pacote de teste passa", async () => {
    expect((await validarPacote(origem)).falhas).toEqual([]);
  }, 60000);
  it("ajuste trocado é recusado", async () => {
    expect(await comTroca("fator_ap * 2 AS fator_ap")).toEqual(["V16"]);
  }, 60000);
  it("taxa do ônus trocada não fecha com o total do mapa", async () => {
    expect(await comTroca("taxa_onus / 2 AS taxa_onus")).toEqual(["V16"]);
  }, 60000);
});
