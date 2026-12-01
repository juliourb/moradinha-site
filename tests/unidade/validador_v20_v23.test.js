// Regras V20 a V23 do validador (pacote 1.6): a ficha do hexágono fecha a
// conta, chega ao mapa, o teto soma zero e a ocultação é coerente.
import { describe, it, expect } from "vitest";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DuckDBInstance } from "@duckdb/node-api";
import { validarPacote } from "../../ferramentas/validar.mjs";

const origem = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio16");

/** Copia o ficticio16, reescreve um Parquet com o SQL dado, acerta o hash e valida. */
async function regrasQueFalham(arquivo, selecao) {
  const copia = mkdtempSync(join(tmpdir(), "v20-"));
  try {
    cpSync(origem, copia, { recursive: true });
    const caminho = join(copia, arquivo);
    const inst = await DuckDBInstance.create(":memory:");
    const conn = await inst.connect();
    await conn.run(`COPY (${selecao(`read_parquet('${join(origem, arquivo)}')`)}) TO '${caminho}' (FORMAT parquet)`);
    conn.closeSync?.();
    const m = JSON.parse(readFileSync(join(copia, "manifesto.json"), "utf8"));
    m.arquivos[arquivo] = createHash("sha256").update(readFileSync(caminho)).digest("hex");
    writeFileSync(join(copia, "manifesto.json"), JSON.stringify(m));
    return [...new Set((await validarPacote(copia)).falhas.map((f) => f.regra))].sort();
  } finally {
    rmSync(copia, { recursive: true, force: true });
  }
}

describe("validador: regras da ficha (pacote 1.6)", () => {
  it("o pacote de teste passa", async () => {
    expect((await validarPacote(origem)).falhas).toEqual([]);
  }, 60000);

  it("V20: contribuição que não fecha a taxa", async () => {
    const r = await regrasQueFalham("ficha_contrib.parquet", (t) =>
      `SELECT h3, componente, variavel, CASE WHEN variavel = 'd0150' THEN pontos + 0.5 ELSE pontos END AS pontos FROM ${t}`);
    expect(r).toEqual(["V20"]);
  }, 60000);

  it("V21 e V22: teto alterado não chega ao mapa e não soma zero", async () => {
    const r = await regrasQueFalham("ficha_conta.parquet", (t) =>
      `SELECT * REPLACE (CASE WHEN teto <> 0 THEN teto * 2 ELSE teto END AS teto) FROM ${t}`);
    expect(r).toEqual(["V21"]);
    const r2 = await regrasQueFalham("ficha_conta.parquet", (t) =>
      `SELECT * REPLACE (CASE WHEN teto > 0 THEN teto * 2 ELSE teto END AS teto,
         CASE WHEN teto > 0 THEN (apos_parte_onus + teto * 2) * fator_total ELSE mapa END AS mapa) FROM ${t}`);
    expect(r2).toContain("V22");
  }, 120000);

  it("V23: domicílios em hexágono oculto e fração que não soma 1", async () => {
    const r = await regrasQueFalham("ficha_setores.parquet", (t) =>
      `SELECT * REPLACE (coalesce(domicilios, 1.0) AS domicilios) FROM ${t}`);
    expect(r).toEqual(["V23"]);
    const r2 = await regrasQueFalham("ficha_perfil.parquet", (t) =>
      `SELECT * FROM ${t} WHERE NOT (variavel = 'd0150' AND rotulo = (SELECT MIN(rotulo) FROM ${t} WHERE variavel = 'd0150'))`);
    expect(r2).toEqual(["V23"]);
  }, 120000);
});
