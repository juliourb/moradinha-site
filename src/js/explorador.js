// Composição do explorador da aba Resultados (SPEC_F1). Carrega o pacote,
// cria o estado e liga mapa, resposta, painel do hexágono e gráficos.
import { criarLoja } from "./estado/loja.js";
import { estadoInicial, salvarLocalStorage, alvoComparacao } from "./estado/pergunta.js";
import { carregarJSON, carregarPacoteCompleto, escolherDominioEEdicao } from "./dados/pacote.js";
import { valorHex, incertezaHex } from "./dados/calculo.js";
import { componenteMaior } from "./dados/visaoGeral.js";
import { valorMedidaQualidade, medidaConstante, TIPO_MEDIDA, dadosDeficitIncerteza, NOME_QUADRANTE } from "./dados/qualidade.js";
import { criarMapa } from "./mapa/index.js";
import { ligarPergunta } from "./ui/pergunta.js";
import { ligarAmpliar } from "./ui/ampliar.js";
import { urlDaPaginaIrma } from "./util/endereco.js";
import { renderizarResposta } from "./ui/resposta.js";
import { renderizarHexagono } from "./ui/hexagono.js";
import { renderizarHistograma, renderizarRanking, renderizarSerie, renderizarCaixas, renderizarCorrelacao } from "./graficos/deficit.js";
import { renderizarHistogramaQualidade, renderizarDispersao, renderizarComposicao, renderizarEstoque, quadranteAtivo } from "./graficos/qualidade.js";

const NOME_MEDIDA_QUALIDADE = {
  incerteza: "Incerteza", qualidade_dado: "Qualidade do dado", ressalva_ap: "Ressalva da AP",
  cv_ap: "Precisão da amostra (CV)", imputacao: "Parte imputada", estoque: "Mudança do estoque", hex_novo: "Hexágono novo",
};
const CLAB = { total: "Total", coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };

function $(id) {
  return document.getElementById(id);
}

export async function iniciarExplorador() {
  const painel = $("pane-resultados");
  if (!painel) return;

  const catalogo = await carregarJSON(".", "catalogo.json");
  const { edicao } = escolherDominioEEdicao(catalogo);
  const dados = await carregarPacoteCompleto(edicao.origem);
  const { manifesto, totais, linhas, ap } = dados;
  const linhasArr = [...linhas.values()];

  const loja = criarLoja(estadoInicial(manifesto));
  // Seam de teste (Playwright): seleciona um hexágono sem precisar simular o
  // clique no canvas do mapa. Não faz parte da API pública do explorador.
  window.__moradinhaSelecionarHex = (h3) => loja.definir({ selecionado: h3 });
  window.__moradinhaEstado = () => loja.obter();

  const elementosPergunta = {
    question: $("f1-question"),
    segTema: $("f1-seg-tema"),
    ctlMedida: $("f1-ctl-medida"),
    ctlMedidaQualidade: $("f1-ctl-medida-qualidade"),
    selMedidaQualidade: $("f1-sel-medida-qualidade"),
    explicacaoMedidaQualidade: $("f1-medida-qualidade-explicacao"),
    segMedida: $("f1-seg-med"),
    segComponente: $("f1-seg-comp"),
    selPeriodo: $("f1-sel-per"),
    selComparar: $("f1-sel-cmp"),
  };

  function ehMedidaConstante(id) {
    return medidaConstante(linhasArr, loja.obter().periodo, id, loja.obter().componente, ap);
  }
  const { sincronizar: sincronizarPergunta } = ligarPergunta(elementosPergunta, manifesto, loja, ehMedidaConstante);

  const elementosMapa = {
    deckA: $("f1-deckA"), deckB: $("f1-deckB"), divider: $("f1-divider"),
    labA: $("f1-labA"), labB: $("f1-labB"), legend: $("f1-legend"),
    basefail: $("f1-basefail"), layers: $("f1-layers"), mapboxEl: $("f1-mapbox"), tooltip: $("f1-tooltip"),
    aoSelecionar: (h3) => loja.definir({ selecionado: h3 }),
    aoMudarRelativoModo: (relativo_modo) => loja.definir({ relativo_modo }),
  };
  const mapa = criarMapa({
    elementos: elementosMapa, manifesto, linhas, ap, totais,
    contornosAp: dados.contornosAp, contornosMunicipios: dados.contornosMunicipios, contornosFcu: dados.contornosFcu,
    contornosRecortes: dados.contornosRecortes,
  });
  window.__moradinhaMapas = mapa.instanciasMapLibre;

  const elementosResposta = { lab: $("f1-ans-lab"), big: $("f1-ans-big"), range: $("f1-ans-range"), pills: $("f1-ans-pills"), cards: $("f1-cards") };
  const elDetail = $("f1-detail");

  function obterValorMapa(estado) {
    if (estado.tema === "qualidade") {
      return { fn: (l, periodo) => valorMedidaQualidade(l, periodo, estado.medida_qualidade, estado.componente, ap), tipo: TIPO_MEDIDA[estado.medida_qualidade] };
    }
    return { fn: (l, periodo) => valorHex(l, estado.componente, periodo, estado.medida), tipo: "deficit" };
  }

  function rotuloLegenda(estado) {
    if (estado.tema === "qualidade") return `${NOME_MEDIDA_QUALIDADE[estado.medida_qualidade]} · ${CLAB[estado.componente]}`;
    const unidade = estado.medida === "relativo" ? "relativo (% dos domicílios)" : "absoluto (domicílios)";
    return `${CLAB[estado.componente]} · ${unidade}`;
  }

  function renderizarGraficos(estado) {
    const dock = $("f1-dock");
    if (dock.classList.contains("collapsed")) return;
    if (estado.conjunto_graficos === 0) {
      renderizarHistograma($("f1-hist"), estado, linhasArr, (faixa) => loja.definir({ faixa_hist: faixa }));
      renderizarRanking($("f1-rank"), estado, linhasArr, ap, (h3) => loja.definir({ selecionado: h3 }));
      renderizarSerie($("f1-series"), estado, manifesto, totais, (periodo) => loja.definir({ periodo, faixa_hist: [] }));
      renderizarCaixas($("f1-boxes"), estado, manifesto, linhasArr, (periodo) => loja.definir({ periodo, faixa_hist: [] }));
      renderizarCorrelacao($("f1-corr"), estado, manifesto, linhasArr, (periodo) => loja.definir({ periodo, faixa_hist: [] }));
    } else {
      renderizarHistogramaQualidade($("f1-qhist"), estado, linhasArr, ap, (faixa) => loja.definir({ faixa_hist: faixa }));
      renderizarDispersao($("f1-disp"), estado, linhasArr, ap, (h3) => loja.definir({ selecionado: h3 }), (id) => {
        const e = loja.obter();
        loja.definir({ quadrante: id ? { id, componente: e.componente, periodo: e.periodo, medida_qualidade: e.medida_qualidade } : null });
      });
      renderizarComposicao($("f1-comp"), manifesto, linhasArr, ap, estado);
      renderizarEstoque($("f1-estoque"), manifesto, linhasArr);
    }
  }

  /** Hexágonos do quadrante ativo do gráfico Déficit × incerteza (acréscimo C), ou null. */
  function filtroQuadrante(estado) {
    const q = estado.tema === "qualidade" ? quadranteAtivo(estado) : null;
    if (!q) return null;
    const ehCv = estado.medida_qualidade === "cv_ap";
    const dados = dadosDeficitIncerteza(
      linhasArr,
      (l) => valorHex(l, estado.componente, estado.periodo, "absoluto"),
      (l) => (ehCv ? valorMedidaQualidade(l, estado.periodo, "cv_ap", estado.componente, ap) : incertezaHex(l, estado.componente, estado.periodo)),
      ehCv
    );
    return dados ? new Set(dados.pontos.filter((d) => d.quadrante === q).map((d) => d.l.h3)) : null;
  }

  function renderizarRecorteAtivo(estado) {
    const el = $("f1-recorte-ativo");
    const faixa = estado.faixa_hist?.[0];
    const q = estado.tema === "qualidade" ? quadranteAtivo(estado) : null;
    if (q) {
      el.textContent = `Filtro ativo: hexágonos com ${NOME_QUADRANTE[q]} (gráfico Déficit × incerteza). Clique de novo no quadrante ou em "Limpar" para remover.`;
      el.removeAttribute("hidden");
      return;
    }
    if (!faixa) {
      el.setAttribute("hidden", "");
      return;
    }
    const isRel = estado.medida === "relativo";
    const dec = isRel ? 1 : 0;
    const unidade = isRel ? " %" : "";
    const [lo, hi] = faixa;
    el.textContent = `Filtro ativo: hexágonos entre ${lo.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${unidade} e ${
      hi == null ? "ou mais" : `${hi.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${unidade}`
    }. Clique fora das barras do histograma ou em "Limpar" para remover.`;
    el.removeAttribute("hidden");
  }

  // F6.4 2b: "incerteza" do total não existe no pacote (as faixas dos componentes não
  // se somam): em vez de um mapa em branco, um aviso com o atalho para um componente.
  function renderizarAvisoMapa(estado) {
    const el = $("f1-aviso-mapa");
    const semFaixa = estado.tema === "qualidade" && estado.medida_qualidade === "incerteza" && estado.componente === "total";
    el.hidden = !semFaixa;
    if (!semFaixa) return;
    const alvo = componenteMaior(totais, estado.periodo) ?? "coabitacao";
    $("f1-aviso-mapa-txt").textContent = "O total não tem faixa de incerteza; escolha um componente.";
    const btn = $("f1-aviso-mapa-btn");
    btn.textContent = `Ver ${CLAB[alvo]}`;
    btn.onclick = () => loja.definir({ componente: alvo, faixa_hist: [] });
  }

  /** Acréscimo F: lado direito da cortina — outro período ou outro componente no mesmo período. */
  function ladoCortina(estado) {
    const alvo = alvoComparacao(estado);
    if (!alvo) return null;
    const rot = (id) => manifesto.periodos.find((p) => p.id === id)?.rotulo ?? id;
    if (alvo.tipo === "periodo") return { periodo: alvo.periodo, estado, obterValor: obterValorMapa(estado).fn, rotulo: rot(alvo.periodo) };
    const estadoB = { ...estado, componente: alvo.componente };
    return {
      periodo: estado.periodo, estado: estadoB, obterValor: obterValorMapa(estadoB).fn,
      rotulo: `${CLAB[alvo.componente]} · ${rot(estado.periodo)}`,
      rotuloA: `${CLAB[estado.componente]} · ${rot(estado.periodo)}`,
    };
  }

  function renderTudo(estado) {
    sincronizarPergunta(estado);
    renderizarAvisoMapa(estado);
    renderizarRecorteAtivo(estado);
    const { fn: obterValor, tipo } = obterValorMapa(estado);
    mapa.renderizar(estado, obterValor, rotuloLegenda(estado), tipo, filtroQuadrante(estado), ladoCortina(estado));
    mapa.renderizarCamadasUI(
      estado,
      (id, ligado) => loja.definir({ camadas: { ...loja.obter().camadas, [id]: ligado } }),
      (opacidade) => loja.definir({ opacidade }),
      (mapa_base) => loja.definir({ mapa_base })
    );
    renderizarResposta(elementosResposta, estado, manifesto, totais, (componente) => loja.definir({ componente, faixa_hist: [] }));
    renderizarHexagono(elDetail, estado, linhas, ap, manifesto, totais);
    renderizarGraficos(estado);
    salvarLocalStorage(estado);
  }

  $("f1-hist-limpar").onclick = () => loja.definir({ faixa_hist: [] });
  $("f1-qhist-limpar").onclick = () => loja.definir({ faixa_hist: [], quadrante: null });

  // Carrossel e dock
  const dock = $("f1-dock");
  const dockToggle = $("f1-dock-toggle");
  const corpoDeficit = $("f1-dock-body-deficit");
  const corpoQualidade = $("f1-dock-body-qualidade");
  const titulo = $("f1-dock-titulo");
  const pontosEl = $("f1-carrossel-pontos");
  pontosEl.innerHTML = [0, 1]
    .map((i) => `<button type="button" data-i="${i}" aria-label="Conjunto ${i === 0 ? "Déficit" : "Qualidade"}"></button>`)
    .join("");

  function atualizarCarrossel(estado) {
    const qualidade = estado.conjunto_graficos === 1;
    corpoDeficit.hidden = qualidade;
    corpoQualidade.hidden = !qualidade;
    titulo.textContent = `Gráficos ligados ao mapa — ${qualidade ? "Qualidade" : "Déficit"}`;
    pontosEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.i) === estado.conjunto_graficos)));
  }
  pontosEl.querySelectorAll("button").forEach((b) => (b.onclick = () => loja.definir({ conjunto_graficos: Number(b.dataset.i) })));
  $("f1-carrossel-prev").onclick = () => loja.definir({ conjunto_graficos: loja.obter().conjunto_graficos === 0 ? 1 : 0 });
  $("f1-carrossel-next").onclick = () => loja.definir({ conjunto_graficos: loja.obter().conjunto_graficos === 0 ? 1 : 0 });

  dockToggle.onclick = () => {
    const colapsado = dock.classList.toggle("collapsed");
    painel.classList.toggle("dock-off", colapsado);
    dockToggle.textContent = colapsado ? "Mostrar gráficos" : "Minimizar todos";
    dockToggle.setAttribute("aria-expanded", String(!colapsado));
    if (!colapsado) renderizarGraficos(loja.obter());
  };
  document.querySelectorAll(".dcard header .iconbtn[aria-label^='Minimizar']").forEach((b) => {
    b.onclick = () => {
      const card = b.closest(".dcard");
      const min = card.classList.toggle("min");
      b.textContent = min ? "+" : "–";
      renderizarGraficos(loja.obter());
    };
  });
  let rt;
  new ResizeObserver(() => {
    clearTimeout(rt);
    rt = setTimeout(() => renderizarGraficos(loja.obter()), 120);
  }).observe(dock);

  // Menu "Mais" (SPEC_F1 v1.3): abaixo de 1600px, "comparar com (cortina)" só
  // aparece ao abrir o menu; acima de 1600px, o CSS mostra tudo em linha
  // (display:contents) e o botão fica escondido.
  const maisBtn = $("f1-mais-btn");
  const maisMenu = $("f1-mais-menu");
  maisBtn.onclick = () => {
    const aberto = maisMenu.hasAttribute("hidden");
    if (aberto) maisMenu.removeAttribute("hidden");
    else maisMenu.setAttribute("hidden", "");
    maisBtn.setAttribute("aria-expanded", String(aberto));
  };
  document.addEventListener("click", (e) => {
    if (!$("f1-ctl-mais").contains(e.target) && !maisMenu.hasAttribute("hidden") && matchMedia("(max-width: 1599.98px)").matches) {
      maisMenu.setAttribute("hidden", "");
      maisBtn.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !maisMenu.hasAttribute("hidden")) {
      maisMenu.setAttribute("hidden", "");
      maisBtn.setAttribute("aria-expanded", "false");
    }
  });

  // O quadro das medidas de qualidade fica na Metodologia do mesmo domínio.
  $("f1-link-quadro-qualidade").href = `${urlDaPaginaIrma("metodologia.html")}#medidas-de-qualidade`;

  // Botão "Ampliar" (depois dos botões "Minimizar", para os dois conviverem).
  const ampliar = ligarAmpliar(dock, () => renderizarGraficos(loja.obter()));
  let selecaoAnterior = loja.obter().selecionado;
  let conjuntoAnterior = loja.obter().conjunto_graficos;

  loja.assinar((estado) => {
    // Escolher um hexágono (para vê-lo no mapa) ou trocar de conjunto fecha a janela.
    const fecharAmpliado = estado.selecionado !== selecaoAnterior || estado.conjunto_graficos !== conjuntoAnterior;
    selecaoAnterior = estado.selecionado;
    conjuntoAnterior = estado.conjunto_graficos;
    if (fecharAmpliado) ampliar.fechar();
    atualizarCarrossel(estado);
    renderTudo(estado);
  });
  atualizarCarrossel(loja.obter());
  renderTudo(loja.obter());
}
