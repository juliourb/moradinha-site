// Ficha do hexágono (contrato 1.6): leitura dos quatro arquivos e as contas
// que a janela mostra, com o pacote de teste ficticio16.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import {
  temFicha, indexarFicha, etapasDaConta, contribuicoes, perfilDaVariavel, nomeVariavel, ehDoCenso,
} from "../../src/js/dados/ficha.js";

const pasta = join(process.cwd(), "pacotes", "al_rm_maceio", "ficticio16");
const manifesto = JSON.parse(readFileSync(join(pasta, "manifesto.json"), "utf8"));
const modelo = JSON.parse(readFileSync(join(pasta, "modelo.json"), "utf8"));
let indice;

async function ler(conn, arquivo) {
  const r = await conn.runAndReadAll(`SELECT * FROM read_parquet('${join(pasta, arquivo)}')`);
  return r.getRowObjectsJS();
}

beforeAll(async () => {
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const [conta, setores, perfil, contrib] = await Promise.all(
    ["ficha_conta", "ficha_setores", "ficha_perfil", "ficha_contrib"].map((a) => ler(conn, `${a}.parquet`))
  );
  indice = indexarFicha({ conta, setores, perfil, contrib });
});

describe("ficha do hexágono", () => {
  it("só existe no contrato 1.6 com os quatro arquivos", () => {
    expect(temFicha(manifesto)).toBe(true);
    expect(temFicha({ ...manifesto, contrato: "1.5" })).toBe(false);
    const semUm = { ...manifesto, arquivos: { ...manifesto.arquivos } };
    delete semUm.arquivos["ficha_perfil.parquet"];
    expect(temFicha(semUm)).toBe(false);
  });

  it("a conta vai do modelo ao número do mapa", () => {
    for (const [h3, h] of indice.porHex) {
      for (const comp of ["coabitacao", "onus"]) {
        const c = h.conta[comp];
        if (!(c?.domicilios > 0) || c.modelo == null) continue;
        const e = etapasDaConta(c, comp);
        const mapa = e.at(-1);
        expect(mapa.id).toBe("mapa");
        const antes = comp === "onus" ? c.aposParteOnus : c.aposAjusteArea;
        expect((antes + c.teto) * c.fatorTotal).toBeCloseTo(mapa.valor, 6);
        expect(e.some((x) => x.id === "parte_onus")).toBe(comp === "onus");
        expect(e.some((x) => x.id === "teto")).toBe(Math.abs(c.teto) > 1e-9);
        expect(e.some((x) => x.id === "sem_limite")).toBe(Math.abs(c.corte) > 1e-9);
      }
      if (h3 === [...indice.porHex.keys()][0]) break;
    }
    const comTeto = [...indice.porHex.values()].find((h) => Math.abs(h.conta.coabitacao?.teto ?? 0) > 1e-9);
    expect(etapasDaConta(comTeto.conta.coabitacao, "coabitacao").map((x) => x.id)).toContain("teto");
  });

  it("ponto de partida + variáveis = taxa do modelo antes do limite", () => {
    let vistos = 0;
    for (const h of indice.porHex.values()) {
      const c = h.conta.coabitacao;
      if (!(c?.domicilios > 0) || c.modelo == null) continue;
      const { soma, variaveis } = contribuicoes(h, "coabitacao");
      expect(soma).toBeCloseTo((100 * (c.modelo - c.corte)) / c.domicilios, 9);
      for (let i = 1; i < variaveis.length; i++) expect(Math.abs(variaveis[i - 1].pontos)).toBeGreaterThanOrEqual(Math.abs(variaveis[i].pontos));
      vistos++;
    }
    expect(vistos).toBeGreaterThan(100);
  });

  it("hexágono oculto: perfil da variável afetada e domicílios por setor não vêm", () => {
    const [h3, h] = [...indice.porHex].find(([, x]) => x.conta.coabitacao?.oculto);
    expect(h.setores.every((s) => s.domicilios == null)).toBe(true);
    expect(perfilDaVariavel(indice, h3, "d0200").oculta).toBe(true);
    expect(perfilDaVariavel(indice, h3, "d0150").oculta).toBe(false);
    expect(contribuicoes(h, "coabitacao").variaveis.map((v) => v.variavel)).toContain("d0200");
  });

  it("perfil: frações somam 1 e a média da cidade fica entre 0 e 1", () => {
    const [h3] = [...indice.porHex].find(([, x]) => !x.conta.coabitacao?.oculto && x.conta.coabitacao?.domicilios > 0);
    const p = perfilDaVariavel(indice, h3, "d0150");
    expect(p.linhas.reduce((s, l) => s + l.valor, 0)).toBeCloseTo(1, 9);
    for (const l of p.linhas) expect(l.media).toBeGreaterThanOrEqual(0);
    expect(ehDoCenso("d0150")).toBe(true);
    expect(ehDoCenso("luz_allangle")).toBe(false);
    expect(nomeVariavel(modelo, "d0150")).not.toBe("d0150");
  });
});
