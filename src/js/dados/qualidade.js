// Medidas derivadas de qualidade (SPEC_F1 §8). Cada uma só lê campos do
// pacote ou aplica a fórmula declarada na SPEC — nenhum outro número.
import { incertezaHex } from "./calculo.js";

export const TIPO_MEDIDA = {
  incerteza: "sequencial",
  qualidade_dado: "categorica",
  ressalva_ap: "categorica",
  cv_ap: "sequencial",
  ajuste_area: "faixas_ajuste",
  imputacao: "sequencial",
  estoque: "divergente",
  hex_novo: "categorica",
};

function ressalvaComponente(linha, apMap, componente) {
  const ap = apMap.get(linha.apCod);
  if (!ap) return null;
  const comps = componente === "total" ? Object.values(ap.componentes) : [ap.componentes[componente]].filter(Boolean);
  if (!comps.length) return null;
  if (comps.some((c) => c.ressalva)) return "ressalva";
  if (comps.every((c) => c.sem_direta)) return "sem_direta";
  return "ok";
}

/**
 * @returns {number|string|null} número para sequencial/divergente; string para categórica
 */
export function valorMedidaQualidade(linha, periodo, medidaId, componente, apMap) {
  switch (medidaId) {
    case "incerteza":
      return incertezaHex(linha, componente, periodo);
    case "qualidade_dado":
      return linha.qualidadeBase[periodo] ?? null;
    case "ressalva_ap":
      return ressalvaComponente(linha, apMap, componente);
    case "cv_ap": {
      const ap = apMap.get(linha.apCod);
      const comp = componente === "total" ? ap?.componentes?.coabitacao : ap?.componentes?.[componente];
      return comp?.direta_cv ?? null;
    }
    case "ajuste_area": {
      const comp = componenteDoAjuste(componente);
      if (!componentesComModelo(apMap).has(comp)) return null;
      return apMap.get(linha.apCod)?.componentes?.[comp]?.fator_ap ?? null;
    }
    case "imputacao":
      return linha.qualidade[periodo]?.fracaoImputada ?? null;
    case "estoque":
      return linha.qualidade[periodo]?.gEstoque ?? null;
    case "hex_novo":
      return linha.qualidade[periodo]?.hexNovo === true ? "novo" : "existente";
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Ajuste da área (contrato 1.4): fator_ap = amostra do Censo ÷ previsão do
// modelo, por AP e componente, em 2022 (igual em todos os períodos). Só nos
// componentes que usam modelo (modelo.json, usado = true); com "Total", vale a
// coabitação (como no CV da AP).

/** Componente cujo ajuste o mapa mostra: com "Total", a coabitação. */
export function componenteDoAjuste(componente) {
  return componente === "total" ? "coabitacao" : componente;
}

/**
 * Componentes com modelo no pacote, guardados no mapa das APs pelo explorador
 * (lidos do modelo.json). Sem essa informação, nenhum: o site não supõe modelo.
 * @returns {Set<string>}
 */
export function componentesComModelo(apMap) {
  return apMap?.componentesComModelo ?? new Set();
}

/** Lê do modelo.json os componentes que usam modelo (usado = true). */
export function lerComponentesComModelo(modelo) {
  return new Set(Object.entries(modelo ?? {}).filter(([, m]) => m?.usado === true).map(([c]) => c));
}

/** O pacote traz o ajuste da área em algum componente com modelo? */
export function temAjusteArea(apMap) {
  const comModelo = componentesComModelo(apMap);
  for (const ap of apMap?.values?.() ?? []) {
    for (const c of comModelo) if (ap.componentes?.[c]?.fator_ap != null) return true;
  }
  return false;
}

/**
 * Faixas fixas do ajuste (pedido de Julio, 30/11). Zero cai na primeira. Cada
 * faixa diz de que lado o modelo errou em relação à amostra.
 */
export const FAIXAS_AJUSTE = Object.freeze([
  { id: "muito_a_mais", rotulo: "menor que 0,80", curto: "< 0,80", leitura: "previu bem a mais", cor: "#5e3c99" },
  { id: "a_mais", rotulo: "de 0,80 a menos de 0,90", curto: "0,80 a < 0,90", leitura: "previu a mais", cor: "#b2abd2" },
  { id: "perto", rotulo: "de 0,90 a 1,10", curto: "0,90 a 1,10", leitura: "perto da amostra", cor: "#e9e4d8" },
  { id: "a_menos", rotulo: "acima de 1,10 até 1,25", curto: "> 1,10 a 1,25", leitura: "previu a menos", cor: "#fdb863" },
  { id: "muito_a_menos", rotulo: "acima de 1,25", curto: "> 1,25", leitura: "previu bem a menos", cor: "#e66101" },
]);
export const SEM_AJUSTE = Object.freeze({ id: "sem_ajuste", rotulo: "sem ajuste", curto: "sem ajuste", leitura: "a área não tem ajuste" });

/** Faixa de um ajuste (índice em FAIXAS_AJUSTE), ou null sem valor. */
export function indiceFaixaAjuste(v) {
  if (v == null || !Number.isFinite(v)) return null;
  if (v < 0.8) return 0;
  if (v < 0.9) return 1;
  if (v <= 1.1) return 2;
  if (v <= 1.25) return 3;
  return 4;
}

/**
 * Contagem por faixa: hexágonos (pela AP dominante) e áreas de ponderação
 * (todas as APs do pacote), mais os "sem ajuste".
 */
export function resumoAjuste(linhasArr, apMap, componente) {
  const comp = componenteDoAjuste(componente);
  const comModelo = componentesComModelo(apMap).has(comp);
  const faixas = FAIXAS_AJUSTE.map((f) => ({ ...f, hex: 0, areas: 0 }));
  const sem = { ...SEM_AJUSTE, hex: 0, areas: 0 };
  for (const l of linhasArr) {
    const i = comModelo ? indiceFaixaAjuste(apMap.get(l.apCod)?.componentes?.[comp]?.fator_ap) : null;
    if (i == null) sem.hex++;
    else faixas[i].hex++;
  }
  for (const ap of apMap?.values?.() ?? []) {
    if (!ap.componentes?.[comp]) continue;
    const i = comModelo ? indiceFaixaAjuste(ap.componentes[comp].fator_ap) : null;
    if (i == null) sem.areas++;
    else faixas[i].areas++;
  }
  return { componente: comp, comModelo, faixas, sem };
}

/** Medida é constante quando todo hexágono com valor não-nulo tem o mesmo valor. */
export function medidaConstante(linhasArr, periodo, medidaId, componente, apMap) {
  let referencia;
  let visto = false;
  for (const l of linhasArr) {
    const v = valorMedidaQualidade(l, periodo, medidaId, componente, apMap);
    if (v == null) continue;
    if (!visto) {
      referencia = v;
      visto = true;
    } else if (v !== referencia) {
      return false;
    }
  }
  return visto;
}

/** Nomes dos quadrantes do gráfico Déficit × incerteza (acréscimo C, F6.5). */
export const NOME_QUADRANTE = Object.freeze({
  aa: "muito déficit e muita incerteza",
  ab: "muito déficit e pouca incerteza",
  ba: "pouco déficit e muita incerteza",
  bb: "pouco déficit e pouca incerteza",
});

/** Limiar de incerteza do protocolo quando a medida é um CV (em %). */
export const CORTE_CV_PROTOCOLO = 30;

function assimetria(vs) {
  const n = vs.length;
  if (n < 3) return 0;
  const media = vs.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  for (const v of vs) {
    const d = v - media;
    m2 += d * d;
    m3 += d * d * d;
  }
  m2 /= n;
  m3 /= n;
  return m2 > 0 ? m3 / m2 ** 1.5 : 0;
}

function mediana(vs) {
  const s = [...vs].sort((a, b) => a - b);
  const n = s.length;
  if (!n) return null;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/**
 * Dados do gráfico Déficit × incerteza (acréscimo C): pontos (hexágonos com
 * déficit ≥ 1 e incerteza conhecida), linhas de corte, quadrantes com nº de
 * hexágonos e parte do déficit, e se o eixo do déficit vai em escala log.
 * - corte do déficit: mediana do déficit dos hexágonos com déficit ≥ 1;
 * - corte da incerteza: CV de 30% (limiar do protocolo) quando a medida é CV;
 *   senão, a mediana da medida.
 * @param {(l) => number|null} deficitDe déficit absoluto do hexágono
 * @param {(l) => number|null} incertezaDe medida de incerteza do hexágono
 * @param {boolean} medidaEhCv
 */
export function dadosDeficitIncerteza(linhasArr, deficitDe, incertezaDe, medidaEhCv) {
  const comDeficit = [];
  for (const l of linhasArr) {
    const x = deficitDe(l);
    if (x != null && x >= 1) comDeficit.push({ l, x, y: incertezaDe(l) });
  }
  const corteX = mediana(comDeficit.map((d) => d.x));
  const pontos = comDeficit.filter((d) => d.y != null && Number.isFinite(d.y));
  if (!pontos.length) return null;
  const corteY = medidaEhCv ? CORTE_CV_PROTOCOLO : mediana(pontos.map((d) => d.y));
  const quadrantes = { aa: { n: 0, deficit: 0 }, ab: { n: 0, deficit: 0 }, ba: { n: 0, deficit: 0 }, bb: { n: 0, deficit: 0 } };
  let soma = 0;
  for (const d of pontos) {
    d.quadrante = (d.x > corteX ? "a" : "b") + (d.y > corteY ? "a" : "b");
    quadrantes[d.quadrante].n += 1;
    quadrantes[d.quadrante].deficit += d.x;
    soma += d.x;
  }
  for (const q of Object.values(quadrantes)) q.parteDeficit = soma > 0 ? q.deficit / soma : 0;
  const log = assimetria(pontos.map((d) => d.x)) > 1 && Math.min(...pontos.map((d) => d.x)) >= 1;
  return { pontos, corteX, corteY, tipoCorteY: medidaEhCv ? "cv" : "mediana", quadrantes, log, somaDeficit: soma };
}
