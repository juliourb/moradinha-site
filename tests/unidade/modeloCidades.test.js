// @vitest-environment jsdom
// "O modelo em cada cidade" (Metodologia): tudo lido do modelo.json da edição
// padrão de cada cidade; nenhum número escrito à mão.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumoModeloCidades, nomeDesenho } from "../../src/js/dados/metodologia.js";
import { montarModeloCidadesHtml } from "../../src/js/metodologia.js";

const ler = (d) => JSON.parse(readFileSync(join(process.cwd(), "pacotes", d, "a416a54", "modelo.json"), "utf8"));
const CIDADES = [
  { id: "al_rm_maceio", nome: "Grande Maceió", edicao: "a416a54", modelo: ler("al_rm_maceio") },
  { id: "sp_capital", nome: "São Paulo", edicao: "a416a54", modelo: ler("sp_capital") },
];

describe("O modelo em cada cidade", () => {
  const r = resumoModeloCidades(CIDADES);

  it("treino: uma linha por componente e cidade, números do pacote", () => {
    expect(r.treino).toHaveLength(6);
    for (const t of r.treino) {
      const m = CIDADES.find((c) => c.id === t.cidadeId).modelo[t.componente];
      expect(t.domicilios).toBe(m.treino.n_domicilios);
      expect(t.areas).toBe(m.treino.n_aps);
      expect(t.dobras).toBe(m.treino.dobras);
      expect(t.usado).toBe(m.usado);
    }
  });

  it("pesos: cada coluna soma 100%; só componentes com modelo", () => {
    expect(r.colunas.map((c) => c.id)).toEqual(["coabitacao|al_rm_maceio", "coabitacao|sp_capital", "onus|al_rm_maceio", "onus|sp_capital"]);
    for (const c of r.colunas) {
      const soma = r.variaveis.reduce((s, v) => s + (v.pesos[c.id] ?? 0), 0);
      expect(soma).toBeCloseTo(100, 9);
    }
  });

  it("território: só no ônus de Maceió, 5 variáveis contínuas", () => {
    const t = r.treino.find((x) => x.componente === "onus" && x.cidadeId === "al_rm_maceio");
    expect(t.nContinuas).toBe(5);
    expect(r.variaveis.filter((v) => v.territorio)).toHaveLength(5);
    expect(r.treino.filter((x) => x.nContinuas > 0)).toHaveLength(1);
  });

  it("desenho pelo prefixo da configuração", () => {
    expect(nomeDesenho("e3_d5")).toBe("casa");
    expect(nomeDesenho("e4_d5_territorio")).toBe("casa + entorno");
    expect(nomeDesenho("x9")).toBe("x9");
  });

  it("HTML: precariedade sem modelo com o motivo; avisos; variáveis diferentes no ônus (11 e 6)", () => {
    const html = montarModeloCidadesHtml(r);
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
    const prec = doc.querySelectorAll('#met-modelo-treino tr[data-componente="precariedade"]');
    expect(prec).toHaveLength(2);
    for (const tr of prec) expect(tr.textContent).toContain("sem modelo");
    expect(html).toContain(CIDADES[0].modelo.precariedade.motivo);
    expect(html).toContain("ônus usa 11 em Grande Maceió e 6 em São Paulo");
    expect(html).not.toContain("coabitação usa");
    expect(html).toContain("Peso não é causa");
    expect(html).toContain("cômodo");
    expect(html).toContain("pode ter</b> ônus");
    expect(doc.querySelectorAll("#met-modelo-pesos tbody tr")).toHaveLength(r.variaveis.length + 1); // + soma do território
  });
});
