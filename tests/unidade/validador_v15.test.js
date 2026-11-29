// Regra V15 do validador (pacote 1.3): taxa do cadastro por 100 domicílios.
import { describe, it, expect } from "vitest";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DuckDBInstance } from "@duckdb/node-api";
import { validarPacote } from "../../ferramentas/validar.mjs";

describe("validador: regra V15 (taxa do cadastro)", () => {
  it("o pacote de teste passa; uma taxa trocada é recusada", async () => {
    const origem = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio13");
    expect((await validarPacote(origem)).falhas).toEqual([]);
    const copia = mkdtempSync(join(tmpdir(), "v15-"));
    try {
      cpSync(origem, copia, { recursive: true });
      const arquivo = join(copia, "cadunico_areas.parquet");
      const conn = await (await DuckDBInstance.create(":memory:")).connect();
      await conn.run(`COPY (SELECT * REPLACE (taxa + 1 AS taxa) FROM read_parquet('${join(origem, "cadunico_areas.parquet")}')) TO '${arquivo}' (FORMAT PARQUET)`);
      const m = JSON.parse(readFileSync(join(copia, "manifesto.json"), "utf8"));
      m.arquivos["cadunico_areas.parquet"] = createHash("sha256").update(readFileSync(arquivo)).digest("hex");
      writeFileSync(join(copia, "manifesto.json"), JSON.stringify(m));
      const { falhas } = await validarPacote(copia);
      expect(falhas.map((f) => f.regra)).toEqual(["V15"]);
    } finally {
      rmSync(copia, { recursive: true, force: true });
    }
  }, 60000);
});
