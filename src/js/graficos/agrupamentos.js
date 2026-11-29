// Quatro gráficos do tema Agrupamentos: "por que foi marcado", composição do
// grupo × cidade, a mesma área no tempo e o Cadastro Único do grupo × cidade.
import * as d3 from "d3";
import { formatar, formatarPercentual, rotuloCurto, yRotuloPeriodo, margemEsquerda } from "../util/formato.js";
import { ligarDica, marcarGrafico, htmlDica } from "../ui/ajuda.js";
import { eixoSerie } from "../util/eixoSerie.js";
import { marcarEixoSemZero, medidasGrafico } from "./deficit.js";
import { COMPONENTES_BASE } from "../dados/calculo.js";
import { COR_CLASSE, NOME_CLASSE, percentual, textoChance } from "../dados/analises.js";
import { CLAB } from "../ui/agrupamentos.js";

const COR_COMPONENTE = { coabitacao: "#7a5da8", onus: "#c9772f", precariedade: "#3d8076" };

function css(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
}
const minimizado = (box) => box.closest(".dcard")?.classList.contains("min");
const vazio = (box, texto) => {
  box.innerHTML = `<p class="empty">${texto}</p>`;
};
const novoSvg = (W, H, rotulo) => d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("role", "img").attr("aria-label", rotulo);
const cortar = (texto, n) => (texto.length > n ? `${texto.slice(0, Math.max(1, n - 1))}…` : texto);

/** Um ponto por hexágono: valor dele × média dos vizinhos, com as médias da cidade. */
export function renderizarPorque(box, estado, analises, linhas, apMap, grupo, aoSelecionar) {
  if (minimizado(box)) return;
  const mapa = analises.mapa(estado.componente, estado.medida, estado.periodo);
  const resumo = analises.resumo(estado.componente, estado.medida, estado.periodo);
  const pontos = [...mapa].filter(([, r]) => r.classe !== "fora" && r.valor != null && r.vizinhos != null).map(([h3, r]) => ({ h3, ...r }));
  if (!pontos.length || resumo?.media == null) return vazio(box, "Nenhum hexágono entrou no cálculo.");
  const rel = estado.medida === "relativo";
  const unidade = rel ? "% dos domicílios" : "domicílios";
  const f = (v) => (rel ? formatarPercentual(v, 1) : formatar(v, 1));
  const { W, H } = medidasGrafico(box, 260, 300, 176);
  const m = { l: 36, r: 10, t: 14, b: 32 };
  // Raiz quadrada nos dois eixos: poucos hexágonos muito altos não espremem os outros.
  const topoX = Math.max(d3.max(pontos, (d) => d.valor), resumo.media, 1e-9);
  const topoY = Math.max(d3.max(pontos, (d) => d.vizinhos), resumo.media, 1e-9);
  const x = d3.scaleSqrt().domain([0, topoX]).nice().range([m.l, W - m.r]);
  const y = d3.scaleSqrt().domain([0, topoY]).nice().range([H - m.b, m.t]);
  // Marcas redondas que não se encostam na escala de raiz.
  const marcas = (escala, folga) => {
    const candidatas = [0, ...[1, 2.5, 5, 10, 25, 50, 100, 200, 400, 600, 1000, 2000, 4000, 6000, 10000, 20000]].filter((v) => v <= escala.domain()[1]);
    const escolhidas = [];
    for (const v of candidatas) {
      if (!escolhidas.length || Math.abs(escala(v) - escala(escolhidas.at(-1))) >= folga) escolhidas.push(v);
    }
    return escolhidas;
  };
  const svg = novoSvg(W, H, "Valor de cada hexágono e média dos vizinhos");
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(marcas(x, 30)).tickFormat((v) => formatar(v, v % 1 ? 1 : 0)));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(marcas(y, 16)).tickFormat((v) => formatar(v, v % 1 ? 1 : 0)));
  const cx = x(resumo.media);
  const cy = y(resumo.media);
  svg.append("line").attr("class", "corte").attr("x1", cx).attr("x2", cx).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", css("--ink")).attr("stroke-dasharray", "3,3");
  svg.append("line").attr("class", "corte").attr("x1", m.l).attr("x2", W - m.r).attr("y1", cy).attr("y2", cy).attr("stroke", css("--ink")).attr("stroke-dasharray", "3,3");
  const noFoco = new Set(grupo?.hexes ?? []);
  const apagado = (d) => estado.filtro_classe && d.classe !== estado.filtro_classe;
  // sem marca por baixo; marcados, grupo em foco e escolhido por cima
  pontos.sort((a, b) => (a.classe === "sem_marca" ? 0 : 1) - (b.classe === "sem_marca" ? 0 : 1) || noFoco.has(a.h3) - noFoco.has(b.h3) || (a.h3 === estado.selecionado) - (b.h3 === estado.selecionado));
  const gp = svg.append("g").selectAll("circle").data(pontos).join("circle")
    .attr("data-classe", (d) => d.classe)
    .attr("cx", (d) => x(d.valor)).attr("cy", (d) => y(d.vizinhos))
    .attr("r", (d) => (d.h3 === estado.selecionado ? 5 : 2.5))
    .attr("fill", (d) => COR_CLASSE[d.classe])
    .attr("stroke", (d) => (d.h3 === estado.selecionado || noFoco.has(d.h3) ? css("--ink") : d.classe === "sem_marca" ? css("--muted") : "none"))
    .attr("stroke-width", (d) => (d.h3 === estado.selecionado ? 2 : noFoco.has(d.h3) ? 1 : 0.4))
    .attr("opacity", (d) => (apagado(d) ? 0.12 : 0.85))
    .style("cursor", "pointer")
    .on("click", (e, d) => {
      e.stopPropagation();
      aoSelecionar(d.h3);
    });
  ligarDica(gp, (d) => htmlDica({
    titulo: apMap.get(linhas.get(d.h3)?.apCod)?.ap_nome ?? d.h3.slice(-8),
    valor: `hexágono ${f(d.valor)} · vizinhos ${f(d.vizinhos)}`,
    base: `${NOME_CLASSE[d.classe]} · chance por sorteio: ${textoChance(d.p, formatar)}`,
  }));
  svg.append("text").attr("class", "rotulo-eixo").attr("x", W - m.r).attr("y", H - 3).attr("text-anchor", "end").attr("font-size", 9).text(`valor do hexágono (${unidade})`);
  svg.append("text").attr("class", "rotulo-eixo").attr("x", 2).attr("y", 9).attr("font-size", 9).text("média dos vizinhos");
  svg.append("text").attr("class", "rotulo-corte").attr("x", W - m.r).attr("y", cy - 3).attr("text-anchor", "end").attr("font-size", 8.5)
    .attr("stroke", css("--surface")).attr("stroke-width", 3).attr("paint-order", "stroke").text(`média da cidade: ${f(resumo.media)}`);
  marcarGrafico(svg.node(), "porque-marcado");
  box.replaceChildren(svg.node());
}

/** Duas barras de 100%: de que componentes é feito o déficit no grupo e na cidade. */
export function renderizarComposicaoGrupo(box, estado, analises, grupo, aoClicarComponente) {
  if (minimizado(box)) return;
  if (!grupo) return vazio(box, "Este mapa não tem nenhum grupo.");
  const serie = analises.serie(estado.componente, estado.medida, estado.periodo, grupo.classe, grupo.grupo);
  const linhasDados = [
    { id: "grupo", nome: "Grupo", valores: COMPONENTES_BASE.map((c) => serie.get(`${estado.periodo}|${c}`)) },
    { id: "cidade", nome: "Cidade", valores: COMPONENTES_BASE.map((c) => analises.cidade(estado.periodo, c)) },
  ];
  const segmentos = [];
  for (const l of linhasDados) {
    const soma = d3.sum(l.valores, (v) => v?.absoluto ?? 0);
    let acum = 0;
    COMPONENTES_BASE.forEach((c, i) => {
      const v = l.valores[i];
      const fracao = soma > 0 ? (v?.absoluto ?? 0) / soma : 0;
      segmentos.push({ linha: l.id, nome: l.nome, componente: c, x0: acum, fracao, absoluto: v?.absoluto, taxa: percentual(v?.absoluto, v?.domicilios) });
      acum += fracao;
    });
  }
  if (!segmentos.some((s) => s.fracao > 0)) return vazio(box, "Sem déficit para dividir em componentes.");
  const { W, H } = medidasGrafico(box, 260, 300, 150);
  const m = { l: 44, r: 8, t: 6, b: 34 };
  const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
  const y = d3.scaleBand().domain(["grupo", "cidade"]).range([m.t, H - m.b]).padding(0.25);
  const svg = novoSvg(W, H, "Composição do déficit no grupo e na cidade");
  svg.append("g").selectAll("text").data(linhasDados).join("text").attr("x", m.l - 5).attr("y", (d) => y(d.id) + y.bandwidth() / 2 + 4).attr("text-anchor", "end").text((d) => d.nome);
  const g = svg.append("g").selectAll("g").data(segmentos).join("g").style("cursor", "pointer")
    .attr("data-componente", (d) => d.componente)
    .on("click", (e, d) => {
      e.stopPropagation();
      aoClicarComponente(estado.componente === d.componente ? "total" : d.componente);
    });
  g.append("rect").attr("x", (d) => x(d.x0)).attr("width", (d) => Math.max(0, x(d.x0 + d.fracao) - x(d.x0))).attr("y", (d) => y(d.linha)).attr("height", y.bandwidth())
    .attr("fill", (d) => COR_COMPONENTE[d.componente])
    .attr("opacity", (d) => (estado.componente === "total" || estado.componente === d.componente ? 1 : 0.4));
  g.filter((d) => x(d.x0 + d.fracao) - x(d.x0) > 28).append("text").attr("x", (d) => x(d.x0 + d.fracao / 2)).attr("y", (d) => y(d.linha) + y.bandwidth() / 2 + 4)
    .attr("text-anchor", "middle").style("fill", "#fff").style("pointer-events", "none").text((d) => formatarPercentual(100 * d.fracao, 0));
  ligarDica(g, (d) => htmlDica({
    titulo: `${d.nome} · ${CLAB[d.componente]}`,
    valor: `${formatarPercentual(100 * d.fracao, 1)} do déficit`,
    base: `${formatar(d.absoluto, 0)} domicílios · ${formatar(d.taxa, 1)} por 100 domicílios · clique para ver o componente no mapa`,
  }));
  const passo = (W - m.l - 4) / COMPONENTES_BASE.length;
  const leg = svg.append("g").selectAll("g").data(COMPONENTES_BASE).join("g").attr("transform", (_c, i) => `translate(${m.l + i * passo},${H - 14})`);
  leg.append("rect").attr("width", 9).attr("height", 9).attr("rx", 2).attr("fill", (c) => COR_COMPONENTE[c]);
  leg.append("text").attr("x", 12).attr("y", 8).attr("font-size", 9).text((c) => CLAB[c]);
  marcarGrafico(svg.node(), "composicao-grupo");
  box.replaceChildren(svg.node());
}

/** Déficit por 100 domicílios na área do grupo e na cidade, período a período. */
export function renderizarSerieGrupo(box, estado, manifesto, analises, grupo, aoClicarPeriodo) {
  if (minimizado(box)) return;
  if (!grupo) return vazio(box, "Este mapa não tem nenhum grupo.");
  const serie = analises.serie(estado.componente, estado.medida, estado.periodo, grupo.classe, grupo.grupo);
  const dados = manifesto.periodos.map((p) => {
    const g = serie.get(`${p.id}|${estado.componente}`);
    const c = analises.cidade(p.id, estado.componente);
    return {
      id: p.id, rotulo: p.rotulo, media: p.tipo === "media", critico: p.marcas?.includes("fonte_estoque_diferente"),
      grupo: percentual(g?.absoluto, g?.domicilios), cidade: percentual(c?.absoluto, c?.domicilios), g, c,
    };
  });
  const { W, H } = medidasGrafico(box, 260, 300, 150);
  const m = { l: 34, r: 8, t: 14, b: 26 };
  const eixo = eixoSerie(dados.flatMap((d) => [d.grupo, d.cidade]), 4);
  if (!eixo) return vazio(box, "Sem valores para esta área.");
  m.l = margemEsquerda(eixo.marcas.map((v) => formatar(v, 1)), 34);
  const x = d3.scalePoint().domain(dados.map((d) => d.id)).range([m.l + 14, W - m.r - 14]);
  const y = d3.scaleLinear().domain(eixo.dominio).range([H - m.b, m.t]);
  const svg = novoSvg(W, H, "Déficit por 100 domicílios no grupo e na cidade, no tempo");
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(eixo.marcas).tickFormat((v) => formatar(v, 1)));
  marcarEixoSemZero(svg, eixo, m.l, H - m.b, W - m.r);
  svg.append("g").selectAll("text").data(dados).join("text").attr("x", (d) => x(d.id)).attr("y", (_d, i) => yRotuloPeriodo(i, x.step(), H - 8))
    .attr("text-anchor", "middle").attr("font-weight", (d) => (d.id === estado.periodo ? 700 : 400)).text((d) => rotuloCurto(d.rotulo));
  const series = [
    { id: "grupo", nome: "Grupo", cor: COR_CLASSE[grupo.classe] },
    { id: "cidade", nome: "Cidade", cor: css("--muted") },
  ];
  for (const s of series) {
    const anos = dados.filter((d) => !d.media);
    const linha = d3.line().defined((d) => d[s.id] != null).x((d) => x(d.id)).y((d) => y(d[s.id]));
    svg.append("path").attr("d", linha(anos)).attr("fill", "none").attr("stroke", s.cor).attr("stroke-width", 2);
    const pts = svg.append("g").selectAll("path").data(dados.filter((d) => d[s.id] != null)).join("path")
      .attr("d", d3.symbol().type((d) => (d.media ? d3.symbolDiamond : d3.symbolCircle)).size((d) => (d.id === estado.periodo ? 90 : 42)))
      .attr("transform", (d) => `translate(${x(d.id)},${y(d[s.id])})`)
      .attr("fill", (d) => (d.critico ? css("--crit") : s.cor))
      .attr("stroke", (d) => (d.id === estado.periodo ? css("--ink") : css("--surface")))
      .style("cursor", "pointer")
      .on("click", (e, d) => {
        e.stopPropagation();
        aoClicarPeriodo(d.id);
      });
    ligarDica(pts, (d) => {
      const v = s.id === "grupo" ? d.g : d.c;
      return htmlDica({
        titulo: `${s.nome} · ${d.rotulo}`,
        valor: `${formatar(d[s.id], 1)} por 100 domicílios`,
        base: `${formatar(v?.absoluto, 0)} de ${formatar(v?.domicilios, 0)} domicílios${d.critico ? " · estoque de outra fonte: não comparar" : ""} · clique para levar o período ao mapa`,
      });
    });
  }
  const leg = svg.append("g").selectAll("g").data(series).join("g").attr("transform", (_s, i) => `translate(${m.l + 6 + i * 52},0)`);
  leg.append("rect").attr("width", 9).attr("height", 9).attr("rx", 2).attr("fill", (s) => s.cor);
  leg.append("text").attr("x", 12).attr("y", 8).attr("font-size", 9).text((s) => s.nome);
  marcarGrafico(svg.node(), "serie-grupo");
  box.replaceChildren(svg.node());
}

/** Parte das famílias do Cadastro Único em cada situação: grupo × cidade. */
export function renderizarCadunicoGrupo(box, estado, manifesto, analises, grupo, aoClicarComponente) {
  if (minimizado(box)) return;
  if (!grupo) return vazio(box, "Este mapa não tem nenhum grupo.");
  const cad = analises.cadunico;
  const valores = analises.cadGrupo(estado.componente, estado.medida, estado.periodo, grupo.classe, grupo.grupo);
  const cidade = new Map(cad.dominio.map((d) => [d.indicador, d]));
  const dados = cad.indicadores.map((ind) => ({ ...ind, g: valores.get(ind.id), c: cidade.get(ind.id) }));
  const ano = manifesto.periodos.find((p) => p.id === cad.periodo_comparacao)?.rotulo ?? cad.periodo_comparacao;
  const { W, H: alturaBase } = medidasGrafico(box, 260, 300, 150);
  const H = Math.max(alturaBase, 16 + dados.length * 44);
  const m = { l: 6, r: 46, t: 4, b: 12 };
  const max = d3.max(dados.flatMap((d) => [d.g?.fracao, d.c?.fracao])) || 0.01;
  const x = d3.scaleLinear().domain([0, max]).range([m.l, W - m.r]);
  const passo = (H - m.t - m.b) / dados.length;
  const svg = novoSvg(W, H, `Cadastro Único de ${ano}: grupo e cidade`);
  const bloco = svg.append("g").selectAll("g").data(dados).join("g")
    .attr("data-indicador", (d) => d.id)
    .attr("transform", (_d, i) => `translate(0,${m.t + i * passo})`)
    .style("cursor", "pointer")
    .on("click", (e, d) => {
      e.stopPropagation();
      aoClicarComponente(estado.componente === d.componente ? "total" : d.componente);
    });
  const destaque = (d) => estado.componente === "total" || estado.componente === d.componente;
  bloco.attr("opacity", (d) => (destaque(d) ? 1 : 0.45));
  bloco.append("rect").attr("x", 0).attr("width", W).attr("height", passo - 2).attr("fill", "transparent");
  bloco.append("text").attr("x", m.l).attr("y", 10).attr("font-size", 9.5).attr("font-weight", (d) => (estado.componente === d.componente ? 700 : 400))
    .text((d) => cortar(`${CLAB[d.componente]}: ${d.rotulo}`, Math.floor((W - 8) / 5.4)));
  const barra = (chave, desloc, cor) => {
    bloco.append("rect").attr("x", m.l).attr("y", desloc).attr("height", 9).attr("rx", 2).attr("fill", cor)
      .attr("width", (d) => (d[chave]?.fracao == null ? 0 : Math.max(1, x(d[chave].fracao) - m.l)));
    bloco.append("text").attr("x", (d) => (d[chave]?.fracao == null ? m.l : x(d[chave].fracao)) + 4).attr("y", desloc + 8).attr("font-size", 9)
      .text((d) => (d[chave]?.fracao == null ? "poucas famílias" : formatarPercentual(100 * d[chave].fracao, 1)) + (chave === "g" ? " grupo" : " cidade"));
  };
  // espaço à direita para o número e a palavra "cidade"
  x.range([m.l, Math.max(m.l + 40, W - 84)]);
  barra("g", 15, COR_CLASSE[grupo.classe]);
  barra("c", 26, css("--muted"));
  ligarDica(bloco, (d) => htmlDica({
    titulo: d.rotulo,
    valor: d.g?.fracao == null
      ? `grupo: menos de ${formatar(cad.min_familias, 0)} famílias`
      : `grupo: ${formatarPercentual(100 * d.g.fracao, 1)} (${formatar(d.g.familias, 0)} de ${formatar(d.g.base, 0)} famílias)`,
    base: `cidade: ${formatarPercentual(d.c?.fracao == null ? null : 100 * d.c.fracao, 1)} · cadastro de ${ano} sobre a área do grupo · clique para ver ${CLAB[d.componente].toLowerCase()} no mapa`,
  }));
  marcarGrafico(svg.node(), "cadunico-grupo");
  box.replaceChildren(svg.node());
}
