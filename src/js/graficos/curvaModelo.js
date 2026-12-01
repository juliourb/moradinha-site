// Curva do modelo (pop-up da Metodologia, "O modelo em cada cidade"): quanto
// cada categoria ou faixa soma ou tira da taxa prevista, em pontos por 100
// domicílios, uma cor por cidade. Números lidos do modelo.json (escore × 100).
import * as d3 from "d3";
import { formatar } from "../util/formato.js";
import { ligarDica, marcarGrafico, htmlDica } from "../ui/ajuda.js";

export const CORES_CIDADE = Object.freeze(["#1f7a72", "#c2560d", "#5e3c99", "#8a6d00", "#2f6aa8", "#a2361f"]);

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
const sinal = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatar(Math.abs(v), 2)}`;
const fmtLimite = (v) => (Number.isFinite(v) ? formatar(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : 4) : v > 0 ? "+∞" : "−∞");
export const rotuloFaixa = (p) => `${fmtLimite(p.a)} a ${fmtLimite(p.b)}`;

function legenda(dados) {
  return `<div class="curva-legenda">${dados.series
    .map((s, i) => `<span><span class="sw" style="background:${CORES_CIDADE[i % CORES_CIDADE.length]}"></span>${s.cidade}</span>`)
    .join("")}</div>`;
}

/** Desenha a curva em `el` (substitui o conteúdo). */
export function desenharCurva(el, dados) {
  if (!dados.series.length) {
    el.innerHTML = `<p class="empty">Nenhuma cidade usa esta variável neste componente.</p>`;
    return;
  }
  el.innerHTML = legenda(dados);
  const W = Math.max(320, Math.min(el.clientWidth || 760, 900));
  if (dados.continua) desenharContinua(el, dados, W);
  else desenharCategorias(el, dados, W);
}

/** Nome curto da categoria para o eixo (até 38 caracteres) e nome inteiro para a dica. */
export function rotuloCategoria(dados, cat) {
  const n = dados.nomeCategoria?.[cat];
  const curto = n?.curto ?? cat;
  return {
    eixo: curto.length > 38 ? `${curto.slice(0, 37).trimEnd()}…` : curto,
    inteiro: n?.nome ? `${n.nome} (${cat})` : cat,
  };
}

function desenharCategorias(el, dados, W) {
  const n = dados.series.length;
  const alturaLinha = n * 12 + 10;
  const maiorRotulo = d3.max(dados.categorias, (c) => rotuloCategoria(dados, c).eixo.length) ?? 8;
  const m = { t: 8, r: 56, b: 28, l: Math.max(90, Math.min(240, 12 + 6.2 * maiorRotulo)) };
  const H = m.t + m.b + dados.categorias.length * alturaLinha;
  const todos = dados.series.flatMap((s) => s.pontos.map((p) => p.pontos));
  const lim = Math.max(0.01, d3.max(todos, (v) => Math.abs(v)));
  const x = d3.scaleLinear().domain([-lim, lim]).nice().range([m.l, W - m.r]);
  const y = d3.scaleBand().domain(dados.categorias).range([m.t, H - m.b]).paddingInner(0.15);
  const yi = d3.scaleBand().domain(dados.series.map((s) => s.id)).range([0, y.bandwidth()]).padding(0.08);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("role", "img")
    .attr("aria-label", `Curva de ${dados.rotulo}: pontos por 100 domicílios por categoria e cidade`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat((v) => sinal(v)));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickSize(0).tickFormat((c) => rotuloCategoria(dados, c).eixo)).call((g) => g.select(".domain").remove());
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", css("--ink")).attr("stroke-width", 1);
  const linhas = dados.categorias.flatMap((cat) =>
    dados.series.map((s, i) => ({ cat, s, i, p: s.pontos.find((q) => q.rotulo === cat) ?? null }))
  );
  const g = svg.append("g");
  g.selectAll("rect").data(linhas.filter((d) => d.p)).join("rect")
    .attr("x", (d) => Math.min(x(0), x(d.p.pontos))).attr("width", (d) => Math.abs(x(d.p.pontos) - x(0)))
    .attr("y", (d) => y(d.cat) + yi(d.s.id)).attr("height", yi.bandwidth())
    .attr("fill", (d) => CORES_CIDADE[d.i % CORES_CIDADE.length]);
  g.selectAll("text.sem").data(linhas.filter((d) => !d.p)).join("text").attr("class", "sem")
    .attr("x", x(0) + 4).attr("y", (d) => y(d.cat) + yi(d.s.id) + yi.bandwidth() * 0.8).attr("font-size", 9).attr("fill", css("--muted"))
    .text((d) => `${d.s.cidade}: sem curva`);
  // Ficha do hexágono: a parte dos domicílios do hexágono em cada categoria, na margem direita.
  const fr = dados.posicao?.fracoes;
  if (fr) {
    svg.append("g").attr("class", "posicao-hex").selectAll("text").data(dados.categorias.filter((c) => fr.has(c))).join("text")
      .attr("x", W - 4).attr("y", (c) => y(c) + y.bandwidth() / 2 + 4).attr("text-anchor", "end").attr("font-size", 11)
      .attr("font-weight", (c) => (fr.get(c) > 0 ? 700 : 400)).attr("fill", (c) => (fr.get(c) > 0 ? css("--ink") : css("--muted")))
      .text((c) => `${formatar(100 * fr.get(c), 0)}%`);
    svg.append("text").attr("x", W - 4).attr("y", m.t - 1).attr("text-anchor", "end").attr("font-size", 10).attr("fill", css("--muted")).text("aqui");
  }
  // alvo da caixa de valor: a linha inteira da categoria
  svg.append("g").selectAll("rect").data(dados.categorias).join("rect")
    .attr("x", m.l).attr("width", W - m.l - m.r).attr("y", (c) => y(c)).attr("height", y.bandwidth()).attr("fill", "transparent")
    .call((sel) => ligarDica(sel, (c) => htmlDica({
      titulo: rotuloCategoria(dados, c).inteiro,
      valor: dados.series.map((s) => { const p = s.pontos.find((q) => q.rotulo === c); return `${s.cidade}: ${p ? sinal(p.pontos) : "sem curva"}`; }).join(" · "),
      base: fr?.has(c) ? `pontos por 100 domicílios · neste hexágono: ${formatar(100 * fr.get(c), 1)}% dos domicílios` : "pontos por 100 domicílios",
    })));
  marcarGrafico(svg.node(), "curva-modelo");
  el.appendChild(svg.node());
}

function desenharContinua(el, dados, W) {
  const m = { t: 10, r: 20, b: 36, l: 52 };
  const H = 300;
  const finitos = dados.series.flatMap((s) => s.pontos.flatMap((p) => [p.a, p.b])).filter(Number.isFinite);
  let [x0, x1] = d3.extent(finitos);
  if (x0 === x1) x1 = x0 + 1;
  const folga = (x1 - x0) * 0.04;
  x0 -= folga;
  x1 += folga;
  const todos = dados.series.flatMap((s) => s.pontos.map((p) => p.pontos));
  const lim = Math.max(0.01, d3.max(todos, (v) => Math.abs(v)));
  const x = d3.scaleLinear().domain([x0, x1]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([-lim, lim]).nice().range([H - m.b, m.t]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("role", "img")
    .attr("aria-label", `Curva de ${dados.rotulo}: pontos por 100 domicílios por faixa de valor`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat((v) => formatar(v, Math.abs(x1 - x0) < 5 ? 2 : 0)));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => sinal(v)));
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", css("--ink"));
  svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", css("--muted"))
    .text(`${dados.rotulo} (média da área de ponderação${dados.unidade ? `; ${dados.unidade}` : ""})`);
  const vx = dados.posicao?.valor;
  if (Number.isFinite(vx)) {
    const px = x(Math.min(Math.max(vx, x0), x1));
    svg.append("line").attr("class", "posicao-hex").attr("x1", px).attr("x2", px).attr("y1", m.t).attr("y2", H - m.b)
      .attr("stroke", css("--ink")).attr("stroke-dasharray", "4 3");
    svg.append("text").attr("x", px + 4).attr("y", m.t + 10).attr("font-size", 11).attr("fill", css("--ink"))
      .text(`este hexágono: ${formatar(vx, Math.abs(vx) < 10 ? 2 : 0)}`);
  }
  dados.series.forEach((s, i) => {
    const cor = CORES_CIDADE[i % CORES_CIDADE.length];
    const segs = s.pontos.map((p) => ({ ...p, xa: x(Math.max(p.a, x0)), xb: x(Math.min(p.b, x1)), cidade: s.cidade }));
    const gs = svg.append("g");
    gs.selectAll("line").data(segs).join("line").attr("x1", (d) => d.xa).attr("x2", (d) => d.xb).attr("y1", (d) => y(d.pontos)).attr("y2", (d) => y(d.pontos))
      .attr("stroke", cor).attr("stroke-width", 2.5);
    gs.selectAll("rect").data(segs).join("rect").attr("x", (d) => d.xa).attr("width", (d) => Math.max(1, d.xb - d.xa)).attr("y", m.t).attr("height", H - m.t - m.b)
      .attr("fill", "transparent")
      .call((sel) => ligarDica(sel, (d) => htmlDica({ titulo: `${d.cidade}: ${rotuloFaixa(d)}`, valor: sinal(d.pontos), base: "pontos por 100 domicílios" })));
  });
  marcarGrafico(svg.node(), "curva-modelo");
  el.appendChild(svg.node());
}
