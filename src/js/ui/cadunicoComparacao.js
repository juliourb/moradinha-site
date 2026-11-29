// Seção "Cadastro Único" da aba Confiabilidade (pacote 1.2): o mapa e o
// cadastro de programas sociais concordam sobre onde há mais problema?
import * as d3 from "d3";
import { formatar, formatarPercentual } from "../util/formato.js";
import { escapar } from "../util/escapar.js";
import { instalarAjudas, ligarDica, ligarDicaPorAtributos, marcarGrafico, htmlDica, attr } from "./ajuda.js";
import { pontosComparacao } from "../dados/analises.js";
import { textoDelta } from "./diferenca.js";

const CLAB = { coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };
const NOME_NIVEL = { ap: "áreas de ponderação", hexagono: "hexágonos" };
const NOME_FAIXA = { todas: "Todas", baixa: "Cobertura baixa", media: "Cobertura média", alta: "Cobertura alta" };
const FAIXAS = ["todas", "baixa", "media", "alta"];
const CLASSE_LEITURA = { concordam: "ok", "concordam em parte": "warn", "quase não concordam": "crit" };

function css(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
}

// -0,001 sairia como "-0,00".
const correlacao = (v) => formatar(Math.abs(v) < 0.005 ? 0 : v, 2);

/** Frase do alto da seção: a comparação principal da regra. */
export function frasePrincipal(cad) {
  const { componente, indicador, nivel } = cad.regra.principal;
  const r = cad.comparacao.find((x) => x.componente === componente && x.indicador === indicador && x.nivel === nivel && x.faixa_cobertura === "todas");
  const rotulo = cad.indicadores.find((i) => i.id === indicador)?.rotulo ?? indicador;
  if (!r || r.spearman == null) {
    return `Comparação principal (${CLAB[componente].toLowerCase()} × “${rotulo}”, por ${NOME_NIVEL[nivel]}): sem unidades suficientes para calcular.`;
  }
  return `Comparação principal (${CLAB[componente].toLowerCase()} × “${rotulo}”, por ${NOME_NIVEL[nivel]}): correlação de Spearman ${correlacao(r.spearman)} em ${formatar(r.n, 0)} ${NOME_NIVEL[nivel]} — ${r.leitura}.`;
}

/** Pacote 1.3: a diferença em pontos é a medida principal; a correlação vem depois, como apoio. */
function resumoDiferenca(cad, dif, ano) {
  if (!dif) return "";
  const corpo = ["onus", "coabitacao", "precariedade"]
    .filter((c) => dif.componentes.includes(c))
    .map((c) => {
      const r = dif.resumo(c);
      const cem = (f) => (f == null ? "—" : formatar(100 * f, 0));
      return `<tr data-componente="${c}"><th scope="row">${CLAB[c]}<br><span class="note">${escapar(dif.indicador(c)?.rotulo ?? "")}</span></th>
        <td class="num">${formatar(r.taxa_moradinha, 1)}</td><td class="num">${formatar(r.taxa_mds, 1)}</td><td class="num"><b>${textoDelta(r.delta)}</b></td>
        <td class="num">${formatar(r.mediana_abs, 1)}</td><td class="num">${cem(r.frac_mds_maior)}</td><td class="num">${cem(r.frac_parecidos)}</td></tr>`;
    })
    .join("");
  const nAp = Math.max(0, ...dif.componentes.map((c) => dif.resumo(c).n_ap));
  return `<h3 id="f3-dif-titulo">Quanto diferem (medida principal)</h3>
    <div class="tabela-rolavel"><table class="ponte" id="f3-dif-tabela"><thead><tr><th></th><th>Taxa moradinha</th><th>Taxa MDS</th><th>Delta moradinha − MDS</th><th>Metade das AP difere até</th><th>AP com MDS maior, em cada 100</th><th>AP parecidas, em cada 100</th></tr></thead><tbody>${corpo}</tbody></table></div>
    <div class="como-ler">${ano}. Taxas por 100 domicílios no domínio inteiro: moradinha sobre os domicílios do mapa; MDS (Ministério do Desenvolvimento e Assistência Social) sobre os domicílios ocupados do Censo 2022. AP = área de ponderação (até ${formatar(nAp, 0)} com comparação); “MDS maior” conta qualquer diferença; “parecidas” = até ${formatar(dif.faixa, 0)} pontos para um lado ou outro.</div>
    <h3>Apoio: a ordem das áreas é a mesma?</h3>`;
}

/**
 * @param {HTMLElement} el
 * @param {{analises, linhas, apMap, manifesto}} p
 */
export function renderizarComparacaoCadunico(el, { analises, linhas, apMap, manifesto }) {
  const cad = analises.cadunico;
  const ano = manifesto.periodos.find((p) => p.id === cad.periodo_comparacao)?.rotulo ?? cad.periodo_comparacao;
  const escolha = { indicador: cad.regra.principal.indicador, nivel: cad.regra.principal.nivel, faixa: "todas" };
  const linha = (indicador, nivel, faixa) => cad.comparacao.find((x) => x.indicador === indicador && x.nivel === nivel && x.faixa_cobertura === faixa);
  const c = cad.cobertura;
  const retrato = String(cad.retrato).split("-").reverse().join("/");

  const corpoTabela = cad.indicadores
    .flatMap((ind) =>
      ["ap", "hexagono"].map((nivel, i) => {
        const celulas = FAIXAS.map((faixa) => {
          const r = linha(ind.id, nivel, faixa);
          if (!r) return `<td class="note">—</td>`;
          const faixaCob = r.cobertura_min == null ? "" : `${formatar(r.cobertura_min, 0)} a ${formatar(r.cobertura_max, 0)} famílias por 100 domicílios`;
          return `<td><button type="button" class="celcad ${CLASSE_LEITURA[r.leitura] ?? ""}" data-indicador="${attr(ind.id)}" data-nivel="${nivel}" data-faixa="${faixa}" data-dica-titulo="${attr(`${NOME_FAIXA[faixa]} · ${NOME_NIVEL[nivel]}`)}" data-dica-valor="${attr(r.spearman == null ? "sem unidades suficientes" : `Spearman ${correlacao(r.spearman)}`)}" data-dica-base="${attr(`${formatar(r.n, 0)} ${NOME_NIVEL[nivel]}${faixaCob ? ` · ${faixaCob}` : ""}`)}"><span class="numero">${r.spearman == null ? "—" : correlacao(r.spearman)}</span><span class="palavra">${r.leitura}</span></button></td>`;
        }).join("");
        const cabeca = i === 0 ? `<th scope="rowgroup" rowspan="2">${CLAB[ind.componente]} no mapa ×<br><span class="note">${escapar(ind.rotulo)}</span></th>` : "";
        return `<tr>${cabeca}<th scope="row">por ${nivel === "ap" ? "AP" : "hexágono"}</th>${celulas}</tr>`;
      })
    )
    .join("");

  el.innerHTML = `${resumoDiferenca(cad, analises.diferenca, ano)}
    <p class="sub" id="f3-resposta-cad">${escapar(frasePrincipal(cad))}</p>
    <div class="como-ler"><b>A regra, definida antes de olhar o resultado:</b> correlação de Spearman (compara só a ordem: quem tem mais num lado também tem mais no outro; 1 = mesma ordem, 0 = sem relação) de ${formatar(cad.regra.limiar_forte, 1)} ou mais = “concordam”; de ${formatar(cad.regra.limiar_parcial, 1)} até ${formatar(cad.regra.limiar_forte, 1)} = “concordam em parte”; abaixo disso = “quase não concordam”. Só entram áreas com ${formatar(cad.min_familias, 0)} famílias ou mais e comparações com ${formatar(cad.regra.min_unidades, 0)} áreas ou mais. AP = área de ponderação.</div>
    <div class="tabela-rolavel"><table class="grade-cad"><thead><tr><th></th><th></th>${FAIXAS.map((f) => `<th>${NOME_FAIXA[f]}</th>`).join("")}</tr></thead><tbody>${corpoTabela}</tbody></table></div>
    <div class="como-ler">Cobertura = famílias do cadastro por 100 domicílios do mapa. As três faixas dividem as áreas em terços, da menor para a maior cobertura. Clique numa célula para ver os pontos dela abaixo.</div>
    <h3>Ponto a ponto</h3>
    <div class="ctl-cad">
      <label>Indicador do cadastro <select id="f3-cad-ind">${cad.indicadores.map((i) => `<option value="${attr(i.id)}">${CLAB[i.componente]}: ${escapar(i.rotulo)}</option>`).join("")}</select></label>
      <div class="seg" role="group" aria-label="Unidade da comparação" id="f3-cad-nivel"><button type="button" data-v="ap">Por AP</button><button type="button" data-v="hexagono">Por hexágono</button></div>
      <div class="seg" role="group" aria-label="Faixa de cobertura" id="f3-cad-faixa">${FAIXAS.map((f) => `<button type="button" data-v="${f}">${NOME_FAIXA[f]}</button>`).join("")}</div>
    </div>
    <div class="grafico-dica">Cada ponto é uma área: na horizontal, o que o mapa diz (déficit do componente por 100 domicílios); na vertical, a parte das famílias do cadastro naquela situação. As duas medidas não são a mesma coisa nem a mesma população: espera-se que andem juntas, não que tenham o mesmo valor. Passe o mouse num ponto para ver os números.</div>
    <div id="f3-cad-grafico"></div>
    <p class="note" id="f3-cad-leitura"></p>
    <div class="como-ler">Cadastro Único de ${ano} (retrato de ${retrato}), do Ministério do Desenvolvimento e Assistência Social. O ministério publica por setor censitário; ${formatar(c.setores, 0)} setores foram repartidos nos hexágonos pelos endereços residenciais do CNEFE (Cadastro Nacional de Endereços para Fins Estatísticos): ${formatar(c.setores_por_endereco, 0)} pelos endereços, ${formatar(c.setores_por_area, 0)} pela área e ${formatar(c.setores_sem_hexagono, 0)} sem hexágono. ${formatarPercentual(c.fracao_alocada == null ? null : 100 * c.fracao_alocada, 1)} das famílias ficaram em algum hexágono. O cadastro não entrou no treino do modelo. Um cadastro depende de quem procurou se cadastrar: discordância não prova que o mapa erra, e concordância não prova que acerta.</div>`;

  const $ = (id) => el.querySelector(`#${id}`);
  function desenhar() {
    const { indicador, nivel, faixa } = escolha;
    $("f3-cad-ind").value = indicador;
    for (const b of $("f3-cad-nivel").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.v === nivel));
    for (const b of $("f3-cad-faixa").querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(b.dataset.v === faixa));
      b.disabled = b.dataset.v !== "todas" && !linha(indicador, nivel, b.dataset.v);
    }
    for (const b of el.querySelectorAll(".celcad")) {
      if (b.dataset.indicador === indicador && b.dataset.nivel === nivel && b.dataset.faixa === faixa) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    }
    const ind = cad.indicadores.find((i) => i.id === indicador);
    const todos = pontosComparacao(analises, linhas, apMap, indicador, nivel);
    const caixa = $("f3-cad-grafico");
    const r = linha(indicador, nivel, faixa);
    $("f3-cad-leitura").textContent = r
      ? `${NOME_FAIXA[faixa]}, ${formatar(r.n, 0)} ${NOME_NIVEL[nivel]}: ${r.spearman == null ? "sem unidades suficientes para calcular" : `Spearman ${correlacao(r.spearman)} — ${r.leitura}`}.`
      : "";
    if (!todos.length) {
      caixa.innerHTML = `<p class="empty">Nenhuma área com famílias suficientes neste indicador.</p>`;
      return;
    }
    const W = Math.max(280, caixa.clientWidth || 640);
    const H = Math.min(420, Math.max(260, W * 0.5));
    const m = { l: 46, r: 12, t: 18, b: 36 };
    const x = d3.scaleLinear().domain([0, d3.max(todos, (d) => d.modelo) || 1]).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(todos, (d) => d.cadastro) || 1]).nice().range([H - m.b, m.t]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("role", "img").attr("aria-label", "Mapa e Cadastro Único, área por área");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat((v) => formatar(v, x.domain()[1] < 5 ? 1 : 0)));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => formatar(v, y.domain()[1] < 5 ? 1 : 0)));
    svg.append("text").attr("x", W - m.r).attr("y", H - 4).attr("text-anchor", "end").text(`mapa: ${CLAB[ind.componente].toLowerCase()} por 100 domicílios`);
    svg.append("text").attr("x", 4).attr("y", 11).text("cadastro: % das famílias");
    const dentro = (d) => faixa === "todas" || d.faixa === faixa;
    const gp = svg.append("g").selectAll("circle").data([...todos].sort((a, b) => dentro(a) - dentro(b))).join("circle")
      .attr("cx", (d) => x(d.modelo)).attr("cy", (d) => y(d.cadastro)).attr("r", nivel === "ap" ? 4 : 2.5)
      .attr("data-dentro", (d) => String(dentro(d)))
      .attr("fill", (d) => (dentro(d) ? css("--accent") : css("--muted")))
      .attr("opacity", (d) => (dentro(d) ? 0.7 : 0.12));
    ligarDica(gp, (d) => htmlDica({
      titulo: nivel === "ap" ? d.nome : `Hexágono ${d.id.slice(-8)} · ${d.nome}`,
      valor: `mapa ${formatar(d.modelo, 1)} por 100 domicílios · cadastro ${formatarPercentual(d.cadastro, 1)} das famílias`,
      base: `${formatar(d.familias, 0)} famílias · cobertura ${formatar(d.cobertura, 0)} por 100 domicílios`,
    }));
    marcarGrafico(svg.node(), "comparacao-cadunico");
    caixa.replaceChildren(svg.node());
  }

  $("f3-cad-ind").onchange = (e) => {
    Object.assign(escolha, { indicador: e.target.value, faixa: "todas" });
    desenhar();
  };
  for (const b of $("f3-cad-nivel").querySelectorAll("button")) {
    b.onclick = () => {
      Object.assign(escolha, { nivel: b.dataset.v, faixa: "todas" });
      desenhar();
    };
  }
  for (const b of $("f3-cad-faixa").querySelectorAll("button")) {
    b.onclick = () => {
      escolha.faixa = b.dataset.v;
      desenhar();
    };
  }
  for (const b of el.querySelectorAll(".celcad")) {
    b.onclick = () => {
      Object.assign(escolha, { indicador: b.dataset.indicador, nivel: b.dataset.nivel, faixa: b.dataset.faixa });
      desenhar();
    };
  }
  instalarAjudas(el);
  ligarDicaPorAtributos(el);
  desenhar();
  // A seção abre depois (fica escondida): redesenha quando ganhar largura.
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("f3-cad-grafico").clientWidth;
    if (w && w !== largura) {
      largura = w;
      desenhar();
    }
  }).observe($("f3-cad-grafico"));
}
