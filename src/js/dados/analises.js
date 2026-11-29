// Agrupamentos (LISA) e Cadastro Único do pacote 1.2. Funções puras sobre as
// linhas já lidas: nada é recalculado além de somas e divisões por domicílios
// (SPEC_00 §8); quem marca os grupos é o moradinha.

export const CLASSES = ["alto_alto", "baixo_baixo", "alto_baixo", "baixo_alto", "sem_marca", "fora"];
export const NOME_CLASSE = {
  alto_alto: "alto cercado de altos",
  baixo_baixo: "baixo cercado de baixos",
  alto_baixo: "alto cercado de baixos",
  baixo_alto: "baixo cercado de altos",
  sem_marca: "sem agrupamento",
  fora: "fora do cálculo",
};
export const COR_CLASSE = {
  alto_alto: "#b2182b",
  baixo_baixo: "#2166ac",
  alto_baixo: "#ef8a62",
  baixo_alto: "#8fc3dd",
  sem_marca: "#d9d9d4",
  fora: "#8c8c88",
};
export const CLASSES_DE_GRUPO = ["alto_alto", "baixo_baixo"];
export const NOME_TIPO_GRUPO = { alto_alto: "Grupo alto", baixo_baixo: "Grupo baixo" };

import { montarDiferenca } from "./diferenca.js";

const chaveMapa = (componente, medida, periodo) => `${componente}|${medida}|${periodo}`;
const chaveGrupo = (componente, medida, periodo, classe, grupo) => `${chaveMapa(componente, medida, periodo)}|${classe}|${grupo}`;
const numero = (v) => (v == null ? null : Number(v));

/**
 * Índices por mapa, grupo e hexágono.
 * @param {{lisa, lisaHexRows, grupoRows, cadunico, cadHexRows, cadGrupoRows, cadAreaRows?}} p
 */
export function montarAnalises({ lisa, lisaHexRows, grupoRows, cadunico, cadHexRows, cadGrupoRows, cadAreaRows = null }) {
  const mapas = new Map();
  for (const r of lisaHexRows) {
    const chave = chaveMapa(r.componente, r.medida, r.periodo);
    let m = mapas.get(chave);
    if (!m) mapas.set(chave, (m = new Map()));
    m.set(r.h3, {
      classe: r.classe,
      grupo: Number(r.grupo),
      valor: numero(r.valor),
      vizinhos: numero(r.valor_vizinhos),
      nVizinhos: Number(r.n_vizinhos),
      p: numero(r.p),
    });
  }
  const resumoMapas = new Map(lisa.mapas.map((m) => [chaveMapa(m.componente, m.medida, m.periodo), m]));
  const cidade = new Map(lisa.cidade.map((c) => [`${c.periodo}|${c.componente}`, c]));
  const series = new Map();
  for (const r of grupoRows) {
    const chave = chaveGrupo(r.componente, r.medida, r.periodo, r.classe, Number(r.grupo));
    let s = series.get(chave);
    if (!s) series.set(chave, (s = new Map()));
    s.set(`${r.periodo_serie}|${r.componente_serie}`, {
      nHex: Number(r.n_hex), nComValor: Number(r.n_com_valor),
      domicilios: numero(r.domicilios), absoluto: numero(r.absoluto),
    });
  }
  const cadHex = new Map();
  for (const r of cadHexRows) {
    let h = cadHex.get(r.h3);
    if (!h) cadHex.set(r.h3, (h = new Map()));
    h.set(r.indicador, {
      base: numero(r.familias_base), familias: numero(r.familias), fracao: numero(r.fracao),
      domiciliosIbge: numero(r.domicilios_ibge), familiasTaxa: numero(r.familias_taxa), taxa: numero(r.taxa),
    });
  }
  const cadGrupos = new Map();
  for (const r of cadGrupoRows) {
    const chave = chaveGrupo(r.componente, r.medida, r.periodo, r.classe, Number(r.grupo));
    let g = cadGrupos.get(chave);
    if (!g) cadGrupos.set(chave, (g = new Map()));
    g.set(r.indicador, { domicilios: numero(r.domicilios), base: numero(r.familias_base), familias: numero(r.familias), fracao: numero(r.fracao) });
  }

  const gruposCache = new Map();
  return {
    lisa,
    cadunico,
    /** Diferença moradinha − cadastro (pacote 1.3); null nos pacotes anteriores. */
    diferenca: montarDiferenca({ cadunico, cadHex, areaRows: cadAreaRows }),
    /** Map(h3 → classe, grupo, valor…) do mapa pedido. */
    mapa: (componente, medida, periodo) => mapas.get(chaveMapa(componente, medida, periodo)) ?? new Map(),
    resumo: (componente, medida, periodo) => resumoMapas.get(chaveMapa(componente, medida, periodo)) ?? null,
    cidade: (periodo, componente) => cidade.get(`${periodo}|${componente}`) ?? null,
    serie: (componente, medida, periodo, classe, grupo) => series.get(chaveGrupo(componente, medida, periodo, classe, grupo)) ?? new Map(),
    cadHex: (h3) => cadHex.get(h3) ?? new Map(),
    cadGrupo: (componente, medida, periodo, classe, grupo) => cadGrupos.get(chaveGrupo(componente, medida, periodo, classe, grupo)) ?? new Map(),
    /** Grupos do mapa (altos primeiro, depois baixos, na ordem do número). */
    grupos(componente, medida, periodo, linhas, apMap) {
      const chave = chaveMapa(componente, medida, periodo);
      if (gruposCache.has(chave)) return gruposCache.get(chave);
      const porGrupo = new Map();
      for (const [h3, r] of mapas.get(chave) ?? []) {
        if (!r.grupo) continue;
        const id = `${r.classe}|${r.grupo}`;
        let g = porGrupo.get(id);
        if (!g) porGrupo.set(id, (g = { id, classe: r.classe, grupo: r.grupo, hexes: [] }));
        g.hexes.push(h3);
      }
      const lista = [...porGrupo.values()].sort(
        (a, b) => CLASSES_DE_GRUPO.indexOf(a.classe) - CLASSES_DE_GRUPO.indexOf(b.classe) || a.grupo - b.grupo
      );
      for (const g of lista) {
        g.hexes.sort();
        g.nome = nomeDoGrupo(g, linhas, apMap);
      }
      gruposCache.set(chave, lista);
      return lista;
    },
  };
}

/** Rótulo do grupo: tipo, número e a área de ponderação com mais hexágonos dele. */
export function nomeDoGrupo(g, linhas, apMap) {
  const contagem = new Map();
  for (const h3 of g.hexes) {
    const cod = linhas?.get(h3)?.apCod;
    if (cod == null) continue;
    contagem.set(cod, (contagem.get(cod) ?? 0) + 1);
  }
  const nomes = [...contagem].map(([cod, n]) => ({ nome: apMap?.get(cod)?.ap_nome ?? cod, n }));
  nomes.sort((a, b) => b.n - a.n || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  const base = `${NOME_TIPO_GRUPO[g.classe] ?? "Grupo"} ${g.grupo}`;
  if (!nomes.length) return base;
  return `${base} · ${nomes[0].nome}${nomes.length > 1 ? ` e mais ${nomes.length - 1}` : ""}`;
}

/**
 * Grupo em foco: o do hexágono selecionado; sem ele, o primeiro da lista (o
 * maior grupo alto). `escolhido` diz se veio da seleção.
 */
export function grupoEmFoco(grupos, selecionado) {
  const doHex = selecionado ? grupos.find((g) => g.hexes.includes(selecionado)) : null;
  if (doHex) return { grupo: doHex, escolhido: true };
  return { grupo: grupos[0] ?? null, escolhido: false };
}

/** 100 × parte ÷ todo, ou nulo. */
export function percentual(parte, todo) {
  return parte == null || todo == null || !(todo > 0) ? null : (100 * parte) / todo;
}

/** "menos de 0,001" para o menor valor; senão o próprio número, com 3 casas. */
export function textoChance(p, formatar) {
  if (p == null) return "—";
  return p < 0.001 ? "menos de 1 em 1.000" : `${formatar(100 * p, p < 0.01 ? 2 : 1)} em 100`;
}

/**
 * Pontos "mapa × cadastro" de um indicador no ano de comparação, com a faixa de
 * cobertura de cada um. Por AP vêm prontos do pacote; por hexágono, o valor do
 * mapa é o déficit do componente dividido pelos domicílios. As faixas seguem o
 * moradinha: ordem de cobertura (empates pela ordem do código) e o número de
 * áreas de cada faixa declarado no pacote. As correlações não são recalculadas:
 * vêm de cadunico.json.
 */
export function pontosComparacao(analises, linhas, apMap, indicador, nivel) {
  const cad = analises.cadunico;
  const ind = cad.indicadores.find((i) => i.id === indicador);
  if (!ind) return [];
  let pontos;
  if (nivel === "ap") {
    pontos = cad.pontos_ap
      .filter((p) => p.indicador === indicador)
      .map((p) => ({ id: p.ap_cod, nome: apMap.get(p.ap_cod)?.ap_nome ?? p.ap_cod, modelo: p.modelo, cadastro: p.cadastro, cobertura: p.cobertura, familias: p.familias_base }));
  } else {
    const periodo = cad.periodo_comparacao;
    pontos = [];
    for (const l of linhas.values()) {
      const absoluto = l.hex[periodo]?.[ind.componente]?.absoluto;
      const dom = l.dom[periodo];
      const dados = analises.cadHex(l.h3);
      const v = dados.get(indicador);
      if (absoluto == null || dom == null || dom < 1 || v?.fracao == null) continue;
      pontos.push({
        id: l.h3, nome: apMap.get(l.apCod)?.ap_nome ?? l.apCod,
        modelo: (100 * absoluto) / dom, cadastro: 100 * v.fracao,
        cobertura: (100 * (dados.get("consideradas")?.base ?? 0)) / dom, familias: v.base,
      });
    }
  }
  pontos.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const quantos = (faixa) => cad.comparacao.find((x) => x.indicador === indicador && x.nivel === nivel && x.faixa_cobertura === faixa)?.n;
  const nBaixa = quantos("baixa");
  const nMedia = quantos("media");
  const ordem = [...pontos].sort((a, b) => a.cobertura - b.cobertura); // estável: empates ficam na ordem do código
  ordem.forEach((p, i) => {
    p.faixa = nBaixa == null || nMedia == null ? null : i < nBaixa ? "baixa" : i < nBaixa + nMedia ? "media" : "alta";
  });
  return pontos;
}
