// @vitest-environment jsdom
// "O modelo em cada cidade" (Metodologia): tudo lido do modelo.json da edição
// padrão de cada cidade; nenhum número escrito à mão.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumoModeloCidades, nomeDesenho, dadosCurva, limitesFaixa } from "../../src/js/dados/metodologia.js";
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

  it("HTML: precariedade sem modelo com o motivo; avisos; um componente por vez", () => {
    const html = montarModeloCidadesHtml(r, "onus");
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
    const prec = doc.querySelectorAll('#met-modelo-treino tr[data-componente="precariedade"]');
    expect(prec).toHaveLength(2);
    for (const tr of prec) expect(tr.textContent).toContain("sem modelo");
    expect(html).toContain(CIDADES[0].modelo.precariedade.motivo);
    expect(html).toContain("ônus usa 11 em Grande Maceió e 6 em São Paulo");
    expect(html).toContain("Peso não é causa");
    expect(html).toContain("pode ter</b> ônus");
    // só o ônus: 11 variáveis (6 da casa + 5 do território) + a soma do território; 2 colunas de cidade
    expect(doc.querySelectorAll("#met-modelo-pesos tbody tr")).toHaveLength(12);
    expect(doc.querySelectorAll("#met-modelo-pesos thead th")).toHaveLength(3);
    // a416a54: máscara D17 ainda por peso → sem botão de curva (E86)
    expect(r.curvasLiberadas).toBe(false);
    expect(doc.querySelectorAll("button.link-curva")).toHaveLength(0);
    expect(doc.querySelector("#met-curvas-aviso")).not.toBeNull();
    const marcar = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, mascara_d17: "domicilios" }]));
    const liberado = resumoModeloCidades(CIDADES.map((c) => ({ ...c, modelo: marcar(c.modelo) })));
    expect(liberado.curvasLiberadas).toBe(true);
    const docL = new DOMParser().parseFromString(`<div>${montarModeloCidadesHtml(liberado, "onus")}</div>`, "text/html");
    expect(docL.querySelectorAll("button.link-curva")).toHaveLength(11);
    expect(docL.querySelector("#met-curvas-aviso")).toBeNull();
    expect(doc.querySelector('#met-modelo-comp button[aria-pressed="true"]').dataset.v).toBe("onus");

    const coab = montarModeloCidadesHtml(r, "coabitacao");
    expect(coab).not.toContain("usa 11");
    expect(coab).not.toContain("(território)");
    expect(coab).toContain("cômodo");
    expect(coab).not.toContain("pode ter</b> ônus");
    expect(html).not.toContain("cômodo");
  });
});

describe("curva de uma variável", () => {
  it("faixa contínua: limites com infinito", () => {
    expect(limitesFaixa("(-inf, 9.5)")).toEqual({ a: -Infinity, b: 9.5 });
    expect(limitesFaixa("[82.07, +inf)")).toEqual({ a: 82.07, b: Infinity });
    expect(limitesFaixa("V00047")).toBeNull();
  });
  it("espécie na coabitação: duas cidades, pontos = escore × 100, categorias em ordem", () => {
    const d = dadosCurva(CIDADES, "coabitacao", "d0200");
    expect(d.continua).toBe(false);
    expect(d.series.map((s) => s.id)).toEqual(["al_rm_maceio", "sp_capital"]);
    const esc = CIDADES[1].modelo.coabitacao.curvas.find((c) => c.variavel === "d0200" && c.rotulo === "V00047").escore;
    expect(d.series[1].pontos.find((p) => p.rotulo === "V00047").pontos).toBeCloseTo(100 * esc, 12);
    expect(d.categorias[0]).toBe("V00047");
    // V00052 só existe na curva de São Paulo (em Maceió está escondida)
    expect(d.categorias).toContain("V00052");
    expect(d.series[0].pontos.some((p) => p.rotulo === "V00052")).toBe(false);
  });
  it("território no ônus: só Maceió, contínua com limites", () => {
    const d = dadosCurva(CIDADES, "onus", "luz_allangle");
    expect(d.continua).toBe(true);
    expect(d.series).toHaveLength(1);
    expect(d.series[0].pontos[0].a).toBe(-Infinity);
    expect(Number.isFinite(d.series[0].pontos[0].b)).toBe(true);
  });
});
