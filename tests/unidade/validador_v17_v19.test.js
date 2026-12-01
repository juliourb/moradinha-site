// Regras V17 a V19 do validador (pacote 1.5): máscara D17 por número de
// domicílios, nome de cada categoria das curvas e ponto de partida do modelo.
import { describe, it, expect } from "vitest";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { validarPacote } from "../../ferramentas/validar.mjs";

const origem = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio15");

/** Copia o ficticio15, aplica `mexer` a um JSON, acerta o hash e valida. */
async function regrasQueFalham(arquivo, mexer) {
  const copia = mkdtempSync(join(tmpdir(), "v17-"));
  try {
    cpSync(origem, copia, { recursive: true });
    const caminho = join(copia, arquivo);
    const dados = JSON.parse(readFileSync(caminho, "utf8"));
    writeFileSync(caminho, JSON.stringify(mexer(dados) ?? dados));
    const m = JSON.parse(readFileSync(join(copia, "manifesto.json"), "utf8"));
    m.arquivos[arquivo] = createHash("sha256").update(readFileSync(caminho)).digest("hex");
    writeFileSync(join(copia, "manifesto.json"), JSON.stringify(m));
    return [...new Set((await validarPacote(copia)).falhas.map((f) => f.regra))];
  } finally {
    rmSync(copia, { recursive: true, force: true });
  }
}

describe("validador: regras do pacote 1.5", () => {
  it("o pacote de teste passa", async () => {
    expect((await validarPacote(origem)).falhas).toEqual([]);
  }, 60000);

  it("V17: componente com modelo sem a marca da máscara", async () => {
    expect(await regrasQueFalham("modelo.json", (m) => { delete m.coabitacao.mascara_d17; })).toEqual(["V17"]);
  }, 60000);

  it("V17 e V19: componente sem modelo com os campos novos", async () => {
    const r = await regrasQueFalham("modelo.json", (m) => { m.precariedade.mascara_d17 = "domicilios"; m.precariedade.ponto_de_partida = 0; });
    expect(r.sort()).toEqual(["V17", "V19"]);
  }, 60000);

  it("V18: curva sem nome, nome vazio, linha sobrando e linha repetida", async () => {
    expect(await regrasQueFalham("categorias.json", (c) => c.slice(1))).toEqual(["V18"]);
    expect(await regrasQueFalham("categorias.json", (c) => { c[0].nome = " "; })).toEqual(["V18"]);
    expect(await regrasQueFalham("categorias.json", (c) => [...c, { ...c[0], rotulo: "V99999" }])).toEqual(["V18"]);
    expect(await regrasQueFalham("categorias.json", (c) => [...c, c[0]])).toEqual(["V18"]);
  }, 120000);

  it("V19: componente com modelo sem ponto de partida", async () => {
    expect(await regrasQueFalham("modelo.json", (m) => { delete m.onus.ponto_de_partida; })).toEqual(["V19"]);
  }, 60000);

  it("V1: categorias.json obrigatório no 1.5", async () => {
    const copia = mkdtempSync(join(tmpdir(), "v17-"));
    try {
      cpSync(origem, copia, { recursive: true });
      rmSync(join(copia, "categorias.json"));
      const m = JSON.parse(readFileSync(join(copia, "manifesto.json"), "utf8"));
      delete m.arquivos["categorias.json"];
      writeFileSync(join(copia, "manifesto.json"), JSON.stringify(m));
      const regras = (await validarPacote(copia)).falhas.map((f) => `${f.regra} ${f.arquivo}`);
      expect(regras).toContain("V1 categorias.json");
    } finally {
      rmSync(copia, { recursive: true, force: true });
    }
  }, 60000);
});
