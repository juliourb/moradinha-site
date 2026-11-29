// SPEC_F6 B1: painel de vereditos da Confiabilidade. Usa o pacote real
// (bd10cbd) para conferir os vereditos esperados em Maceió (F6.1-11, F6.1-13).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  veredictoPergunta1, veredictoPergunta2, veredictoPergunta3, veredictoPergunta4, matrizOqueFalta, rotuloUso, variaveisNaoUsadas, modelosLeemSoOCenso,
} from "../../src/js/dados/confiabilidade.js";

const PASTA = join(process.cwd(), "pacotes", "al_rm_maceio", "bd10cbd");
function lerJSON(nome) {
  return JSON.parse(readFileSync(join(PASTA, nome), "utf8"));
}
const manifesto = lerJSON("manifesto.json");
const totais = lerJSON("totais.json");
const qualidade = lerJSON("qualidade.json");
const modelo = lerJSON("modelo.json");
const referenciaFjp = lerJSON("referencia_fjp.json");

describe("F6.1-11: vereditos esperados em Maceió", () => {
  it("pergunta 2: coabitação 'sim' (58%), ônus 'sim' (56%), precariedade 'não' (99%)", () => {
    const coab = veredictoPergunta2(modelo.coabitacao);
    const onus = veredictoPergunta2(modelo.onus);
    const prec = veredictoPergunta2(modelo.precariedade);
    expect(coab.veredicto).toBe("sim");
    expect(Math.round(coab.numero)).toBe(58);
    expect(onus.veredicto).toBe("sim");
    expect(Math.round(onus.numero)).toBe(56);
    expect(prec.veredicto).toBe("não");
    expect(Math.round(prec.numero)).toBe(99);
  });

  it("pergunta 3: 'em parte' nos três componentes", () => {
    for (const c of ["coabitacao", "onus", "precariedade"]) {
      expect(veredictoPergunta3(manifesto, totais, c).veredicto).toBe("em parte");
    }
  });

  it("clicar numa célula / navegar: vereditos têm número sempre que há dado", () => {
    for (const c of ["coabitacao", "onus", "precariedade"]) {
      expect(veredictoPergunta1(qualidade, referenciaFjp, c).numero).not.toBeNull();
    }
  });
});

describe("F6.1-13: viés destaca Marechal Deodoro, Satuba e Rio Largo (coabitação)", () => {
  it("razao_somas fora de 0,90–1,10 para esses três municípios", () => {
    const viesMunicipio = modelo.coabitacao.vies.filter((v) => v.grupo_tipo === "município");
    const foraDaFaixa = viesMunicipio.filter((v) => v.razao_somas < 0.9 || v.razao_somas > 1.1).map((v) => v.grupo);
    expect(foraDaFaixa.sort()).toEqual(["Marechal Deodoro", "Rio Largo", "Satuba"].sort());
  });
});

describe("N12: matriz 'o que falta'", () => {
  it("rotuloUso traduz 'do ano' e mantém os demais legíveis", () => {
    expect(rotuloUso("do ano")).toBe("do próprio ano");
    expect(rotuloUso("congelada em 2022")).toBe("congelada em 2022");
    expect(rotuloUso(null)).toBe("sem dado");
  });

  it("matrizOqueFalta tem uma linha por variável e uma célula por período", () => {
    const matriz = matrizOqueFalta(qualidade, manifesto);
    expect(matriz.length).toBe(qualidade.fontes.length);
    for (const linha of matriz) expect(linha.celulas.length).toBe(manifesto.periodos.length);
    const estoque = matriz.find((l) => l.variavel === "estoque");
    expect(estoque.celulas.every((c) => c.uso === "do próprio ano")).toBe(true);
  });

  it("com o modelo: só as variáveis lidas por modelo em uso, mais o estoque", () => {
    const matriz = matrizOqueFalta(qualidade, manifesto, modelo);
    const nomes = matriz.map((l) => l.variavel);
    expect(nomes).toContain("estoque");
    expect(nomes).toContain("luz_allangle");
    expect(nomes).not.toContain("escolas_pub");
    expect(variaveisNaoUsadas(qualidade, modelo)).toEqual(["escolas_pub"]);
    expect(modelosLeemSoOCenso(modelo)).toBe(false);
  });

  it("2022 não aparece como 'sem dado': é o ano do próprio valor ou fixa do Censo", () => {
    const matriz = matrizOqueFalta(qualidade, manifesto, modelo);
    const em2022 = (v) => matriz.find((l) => l.variavel === v).celulas.find((c) => c.periodo === "2022").uso;
    expect(em2022("luz_allangle")).toBe("do próprio ano");
    expect(em2022("atencao_basica")).toBe("do próprio ano");
    expect(em2022("fracao_fcu")).toBe("fixa do Censo");
    for (const linha of matriz) expect(linha.celulas.map((c) => c.uso)).not.toContain("sem dado");
  });

  it("São Paulo (modelos só com o Censo): território fica fora da tabela", () => {
    const sp = (nome) => JSON.parse(readFileSync(join(process.cwd(), "pacotes", "sp_capital", "c39bdc4", nome), "utf8"));
    const nomes = matrizOqueFalta(sp("qualidade.json"), sp("manifesto.json"), sp("modelo.json")).map((l) => l.variavel);
    expect(nomes.sort()).toEqual(["d0150", "d0200", "d0250", "d0260", "d0270", "d0310", "estoque"]);
    expect(modelosLeemSoOCenso(sp("modelo.json"))).toBe(true);
  });

  it("pacote de teste: o estoque com nome longo continua na tabela", () => {
    const t = (nome) => JSON.parse(readFileSync(join(process.cwd(), "pacotes", "teste_pequeno", "ficticio", nome), "utf8"));
    expect(matrizOqueFalta(t("qualidade.json"), t("manifesto.json"), t("modelo.json")).map((l) => l.variavel)).toEqual(["estoque de domicílios"]);
  });
});

describe("veredictoPergunta4", () => {
  it("conta achados públicos sem veredito", () => {
    const achados = lerJSON("achados.json");
    const r = veredictoPergunta4(achados);
    expect(r.veredicto).toBeNull();
    expect(r.numero).toBeGreaterThanOrEqual(0);
  });
});
