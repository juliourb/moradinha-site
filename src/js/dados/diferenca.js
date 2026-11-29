// Diferença entre o moradinha e o Cadastro Único (pacote 1.3), em pontos por
// 100 domicílios. Cada lado usa os seus domicílios: o moradinha, os do ano de
// comparação; o cadastro, os domicílios ocupados do Censo 2022 que o próprio
// ministério informa por setor. Só somas e divisões do que vem no pacote
// (SPEC_00 §8); a faixa "parecidos" também vem do pacote.

import { formatar } from "../util/formato.js";

export const CLASSES_DIFERENCA = ["mds_maior", "parecidos", "moradinha_maior", "sem_comparacao"];
export const COR_DIFERENCA = {
  mds_maior: "#2c7bb6",
  parecidos: "#f1dc8c",
  moradinha_maior: "#d1495b",
  sem_comparacao: "#a9a9a4",
};

/** Rótulo das classes na legenda; o mínimo de famílias vem do pacote. */
export function nomeClasseDiferenca(classe, minimo) {
  return {
    mds_maior: "MDS maior",
    parecidos: "parecidos",
    moradinha_maior: "moradinha maior",
    sem_comparacao: `menos de ${minimo} famílias`,
  }[classe];
}

export function classeDiferenca(delta, faixa) {
  if (delta == null) return "sem_comparacao";
  if (Math.abs(delta) <= faixa) return "parecidos";
  return delta < 0 ? "mds_maior" : "moradinha_maior";
}

const taxa = (parte, todo) => (parte == null || todo == null || !(todo > 0) ? null : (100 * parte) / todo);
const menos = (a, b) => (a == null || b == null ? null : a - b);

/** "79,8% no município" ou "de 70,1% a 85,0%, conforme o município"; null sem o dado. */
export function textoGeorreferenciadas(lista) {
  const v = (lista ?? []).map((x) => x.percentual).filter((x) => x != null);
  if (!v.length) return null;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const um = (x) => `${formatar(x, 1)}%`;
  if (v.length === 1 || um(min) === um(max)) return `${um(min)} no município`;
  return `de ${um(min)} a ${um(max)}, conforme o município`;
}

/**
 * @param {object} p
 * @param {object} p.cadunico cadunico.json
 * @param {Map} p.cadHex h3 → Map(indicador → {base, familiasTaxa, domiciliosIbge, taxa})
 * @param {Array} p.areaRows linhas de cadunico_areas.parquet
 */
export function montarDiferenca({ cadunico, cadHex, areaRows }) {
  if (!cadunico?.diferenca || !areaRows?.length) return null;
  const periodo = cadunico.periodo_comparacao;
  const faixa = cadunico.diferenca.faixa_parecidos;
  const porComponente = new Map(cadunico.diferenca.componentes.map((c) => [c.componente, c]));
  const areas = new Map();
  for (const r of areaRows) {
    const chave = `${r.nivel}|${r.cod}`;
    let a = areas.get(chave);
    if (!a) areas.set(chave, (a = new Map()));
    a.set(r.indicador, {
      domiciliosIbge: Number(r.domicilios_ibge), base: Number(r.familias_base),
      familiasTaxa: r.familias_taxa == null ? null : Number(r.familias_taxa),
      taxa: r.taxa == null ? null : Number(r.taxa),
    });
  }

  /** Domicílios em déficit do componente no hexágono e taxa do moradinha. */
  function moradinhaHex(linha, componente) {
    const deficit = linha.hex[periodo]?.[componente]?.absoluto ?? null;
    const dom = linha.dom[periodo] ?? null;
    return { deficit, dom, taxa: dom != null && dom >= 1 ? taxa(deficit, dom) : null };
  }

  /** Coluna "Hexágono" do painel. */
  function hexagono(linha, componente) {
    const ind = porComponente.get(componente)?.indicador;
    const m = moradinhaHex(linha, componente);
    const dados = cadHex.get(linha.h3);
    const v = dados?.get(ind);
    const domIbge = dados?.get("consideradas")?.domiciliosIbge ?? null;
    return {
      domMoradinha: m.dom, domIbge, deficit: m.deficit, familias: v?.familiasTaxa ?? null,
      taxaMoradinha: m.taxa, taxaMds: v?.taxa ?? null, delta: menos(m.taxa, v?.taxa ?? null),
      familiasBase: v?.base ?? 0,
    };
  }

  // somas do moradinha por área de ponderação e no domínio, feitas uma vez
  let somas = null;
  function somar(linhas) {
    if (somas?.linhas === linhas) return somas.porArea;
    const porArea = new Map();
    for (const linha of linhas.values()) {
      for (const chave of [`ap|${linha.apCod}`, "dominio|dominio"]) {
        let a = porArea.get(chave);
        if (!a) porArea.set(chave, (a = { dom: 0, comp: new Map() }));
        const dom = linha.dom[periodo];
        if (dom != null) a.dom += dom;
        for (const componente of porComponente.keys()) {
          let c = a.comp.get(componente);
          if (!c) a.comp.set(componente, (c = { deficit: 0, dom: 0, n: 0 }));
          const v = linha.hex[periodo]?.[componente]?.absoluto;
          if (v == null || dom == null) continue;
          c.deficit += v;
          c.dom += dom;
          c.n += 1;
        }
      }
    }
    somas = { linhas, porArea };
    return porArea;
  }

  /** Coluna de uma área de ponderação (nivel "ap") ou do domínio. */
  function area(linhas, nivel, cod, componente) {
    const ind = porComponente.get(componente)?.indicador;
    const chave = nivel === "dominio" ? "dominio|dominio" : `ap|${cod}`;
    const a = somar(linhas).get(chave);
    const c = a?.comp.get(componente);
    const v = areas.get(chave)?.get(ind);
    const taxaMoradinha = c?.n ? taxa(c.deficit, c.dom) : null;
    return {
      domMoradinha: a?.dom ?? null,
      domIbge: areas.get(chave)?.get("consideradas")?.domiciliosIbge ?? null,
      deficit: c?.n ? c.deficit : null, familias: v?.familiasTaxa ?? null,
      taxaMoradinha, taxaMds: v?.taxa ?? null, delta: menos(taxaMoradinha, v?.taxa ?? null),
      familiasBase: v?.base ?? 0,
    };
  }

  return {
    periodo,
    faixa,
    minimo: cadunico.min_familias,
    componentes: [...porComponente.keys()],
    resumo: (componente) => porComponente.get(componente) ?? null,
    indicador: (componente) => cadunico.indicadores.find((i) => i.id === porComponente.get(componente)?.indicador) ?? null,
    hexagono,
    area,
    /** Classe do hexágono no mapa. */
    classe: (linha, componente) => classeDiferenca(hexagono(linha, componente).delta, faixa),
  };
}
