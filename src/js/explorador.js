// Composição do explorador da aba Resultados (SPEC_F1). Carrega o pacote,
// cria o estado e liga mapa, resposta, painel do hexágono e gráficos.
import { criarLoja } from "./estado/loja.js";
import { estadoInicial, salvarLocalStorage, alvoComparacao } from "./estado/pergunta.js";
import { carregarJSON, carregarPacoteCompleto, carregarAnalises, temAnalises, escolherDominioEEdicao } from "./dados/pacote.js";
import { indexarComunidades } from "./dados/comunidades.js";
import { grupoEmFoco, NOME_CLASSE } from "./dados/analises.js";
import { renderizarRespostaGrupos, renderizarPainelGrupo, blocoComunidade } from "./ui/agrupamentos.js";
import { renderizarRespostaDiferenca, renderizarPainelDiferenca } from "./ui/diferenca.js";
import { renderizarPorque, renderizarComposicaoGrupo, renderizarSerieGrupo, renderizarCadunicoGrupo } from "./graficos/agrupamentos.js";
import { valorHex, incertezaHex } from "./dados/calculo.js";
import { componenteMaior } from "./dados/visaoGeral.js";
import {
  valorMedidaQualidade, medidaConstante, TIPO_MEDIDA, dadosDeficitIncerteza, NOME_QUADRANTE,
  lerComponentesComModelo, temAjusteArea, componenteDoAjuste,
} from "./dados/qualidade.js";
import { criarMapa } from "./mapa/index.js";
import { ligarPergunta, ajustesDaDiferenca } from "./ui/pergunta.js";
import { ligarAmpliar } from "./ui/ampliar.js";
import { urlDaPaginaIrma } from "./util/endereco.js";
import { renderizarResposta } from "./ui/resposta.js";
import { renderizarHexagono } from "./ui/hexagono.js";
import { abrirFicha } from "./ui/ficha.js";
import { temFicha } from "./dados/ficha.js";
import { NOME_DOMINIO } from "./ui/diferenca.js";
import { renderizarHistograma, renderizarRanking, renderizarSerie, renderizarCaixas, renderizarCorrelacao } from "./graficos/deficit.js";
import { renderizarHistogramaQualidade, renderizarDispersao, renderizarComposicao, renderizarEstoque, quadranteAtivo } from "./graficos/qualidade.js";

const NOME_MEDIDA_QUALIDADE = {
  incerteza: "Incerteza", qualidade_dado: "Qualidade do dado", ressalva_ap: "Ressalva da AP",
  cv_ap: "Precisão da amostra (CV)", ajuste_area: "Ajuste da área", imputacao: "Parte imputada", estoque: "Mudança do estoque", hex_novo: "Hexágono novo",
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

  // Ajuste da área (contrato 1.4): só nos componentes que usam modelo (modelo.json).
  const modelo = await carregarJSON(edicao.origem, "modelo.json").catch(() => null);
  ap.componentesComModelo = lerComponentesComModelo(modelo);
  const comAjuste = temAjusteArea(ap);
  // Ficha do hexágono (contrato 1.6): os arquivos só baixam no primeiro "Ver ficha".
  const fichaDoHex = temFicha(manifesto)
    ? (h3, botao) =>
        abrirFicha({
          h3, origem: edicao.origem, manifesto, modelo, botao,
          cidade: { id: manifesto.conjunto_id, nome: NOME_DOMINIO[manifesto.conjunto_id] ?? manifesto.nome },
          componente: loja.obter().componente, origemFoco: botao,
        })
    : null;

  const comAnalises = temAnalises(manifesto);
  let analises = null; // chegam depois do mapa principal
  const comunidades = dados.contornosFcu ? indexarComunidades(dados.contornosFcu) : null;

  const dock = $("f1-dock");
  const inicial = estadoInicial(manifesto);
  // Medida guardada de uma edição que a tinha, aberta numa que não tem: volta para a incerteza.
  if (inicial.medida_qualidade === "ajuste_area" && !comAjuste) inicial.medida_qualidade = "incerteza";
  const loja = criarLoja(inicial);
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
    ctlMais: $("f1-ctl-mais"),
  };

  function ehMedidaConstante(id) {
    return medidaConstante(linhasArr, loja.obter().periodo, id, loja.obter().componente, ap);
  }
  const { sincronizar: sincronizarPergunta } = ligarPergunta(
    elementosPergunta, manifesto, loja, ehMedidaConstante, () => analises?.diferenca?.periodo,
    (id) => id !== "ajuste_area" || comAjuste
  );

  const elementosMapa = {
    deckA: $("f1-deckA"), deckB: $("f1-deckB"), divider: $("f1-divider"),
    labA: $("f1-labA"), labB: $("f1-labB"), legend: $("f1-legend"),
    basefail: $("f1-basefail"), layers: $("f1-layers"), mapboxEl: $("f1-mapbox"), tooltip: $("f1-tooltip"),
    aoSelecionar: (h3) => loja.definir({ selecionado: h3 }),
    aoMudarRelativoModo: (relativo_modo) => loja.definir({ relativo_modo }),
    aoFiltrarClasse: (filtro_classe) => loja.definir({ filtro_classe }),
  };
  const mapa = criarMapa({
    elementos: elementosMapa, manifesto, linhas, ap, totais,
    contornosAp: dados.contornosAp, contornosMunicipios: dados.contornosMunicipios, contornosFcu: dados.contornosFcu,
    contornosRecortes: dados.contornosRecortes, comunidades, obterAnalises: () => analises,
  });
  window.__moradinhaMapas = mapa.instanciasMapLibre;

  const elementosResposta = { lab: $("f1-ans-lab"), big: $("f1-ans-big"), range: $("f1-ans-range"), pills: $("f1-ans-pills"), cards: $("f1-cards") };
  const elDetail = $("f1-detail");

  function obterValorMapa(estado) {
    if (estado.tema === "qualidade") {
      return { fn: (l, periodo) => valorMedidaQualidade(l, periodo, estado.medida_qualidade, estado.componente, ap), tipo: TIPO_MEDIDA[estado.medida_qualidade] };
    }
    if (estado.tema === "agrupamentos") {
      return { fn: (l, periodo) => analises?.mapa(estado.componente, estado.medida, periodo).get(l.h3)?.classe ?? null, tipo: "agrupamentos" };
    }
    if (estado.tema === "diferenca") {
      return { fn: (l) => analises?.diferenca?.classe(l, estado.componente) ?? null, tipo: "diferenca" };
    }
    return { fn: (l, periodo) => valorHex(l, estado.componente, periodo, estado.medida), tipo: "deficit" };
  }

  function rotuloLegenda(estado) {
    if (estado.tema === "qualidade" && estado.medida_qualidade === "ajuste_area" && estado.componente === "total") return `${NOME_MEDIDA_QUALIDADE.ajuste_area} · Total (mostra a coabitação)`;
    if (estado.tema === "qualidade") return `${NOME_MEDIDA_QUALIDADE[estado.medida_qualidade]} · ${CLAB[estado.componente]}`;
    const unidade = estado.medida === "relativo" ? "relativo (% dos domicílios)" : "absoluto (domicílios)";
    if (estado.tema === "agrupamentos") return `Agrupamentos · ${CLAB[estado.componente]} · ${estado.medida}`;
    if (estado.tema === "diferenca") return "Diferença: moradinha − MDS, por 100 domicílios";
    return `${CLAB[estado.componente]} · ${unidade}`;
  }

  function renderizarGraficos(estado) {
    const dock = $("f1-dock");
    if (dock.hidden || dock.classList.contains("collapsed")) return;
    if (estado.conjunto_graficos === 2) {
      renderizarGraficosGrupos(estado);
    } else if (estado.conjunto_graficos === 0) {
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

  function renderizarGraficosGrupos(estado) {
    if (!analises) {
      for (const id of ["f1-porque", "f1-gcomp", "f1-gserie", "f1-gcad"]) $(id).innerHTML = `<p class="empty">Carregando os agrupamentos…</p>`;
      return;
    }
    const grupos = analises.grupos(estado.componente, estado.medida, estado.periodo, linhas, ap);
    const { grupo } = grupoEmFoco(grupos, estado.selecionado);
    const mudarComponente = (componente) => loja.definir({ componente, faixa_hist: [] });
    renderizarPorque($("f1-porque"), estado, analises, linhas, ap, grupo, (h3) => loja.definir({ selecionado: h3 }));
    renderizarComposicaoGrupo($("f1-gcomp"), estado, analises, grupo, mudarComponente);
    renderizarSerieGrupo($("f1-gserie"), estado, manifesto, analises, grupo, (periodo) => loja.definir({ periodo, faixa_hist: [] }));
    renderizarCadunicoGrupo($("f1-gcad"), estado, manifesto, analises, grupo, mudarComponente);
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
    const faixa = estado.tema === "agrupamentos" || estado.tema === "diferenca" ? null : estado.faixa_hist?.[0];
    const q = estado.tema === "qualidade" ? quadranteAtivo(estado) : null;
    if (estado.tema === "agrupamentos" && estado.filtro_classe) {
      el.textContent = `Filtro ativo: destaque para "${NOME_CLASSE[estado.filtro_classe]}". Clique de novo na linha da legenda para tirar.`;
      el.removeAttribute("hidden");
      return;
    }
    if (q) {
      el.textContent = `Filtro ativo: hexágonos com ${NOME_QUADRANTE[q]} (gráfico Déficit × incerteza). Clique de novo no quadrante ou em "Limpar" para remover.`;
      el.removeAttribute("hidden");
      return;
    }
    if (!faixa) {
      el.setAttribute("hidden", "");
      return;
    }
    const ehAjuste = estado.tema === "qualidade" && estado.medida_qualidade === "ajuste_area";
    const isRel = !ehAjuste && estado.medida === "relativo";
    const dec = ehAjuste ? 2 : isRel ? 1 : 0;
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
    // Ajuste da área num componente sem modelo (hoje, a precariedade): não há ajuste.
    const semModelo = estado.tema === "qualidade" && estado.medida_qualidade === "ajuste_area" && !ap.componentesComModelo.has(componenteDoAjuste(estado.componente));
    if (semModelo) {
      const alvo = ["onus", "coabitacao"].find((c) => ap.componentesComModelo.has(c));
      el.hidden = false;
      $("f1-aviso-mapa-txt").textContent = `${CLAB[componenteDoAjuste(estado.componente)]} não usa modelo nesta cidade: vale uma taxa única, sem ajuste da área.`;
      const btn = $("f1-aviso-mapa-btn");
      btn.hidden = !alvo;
      if (alvo) {
        btn.textContent = `Ver ${CLAB[alvo]}`;
        btn.onclick = () => loja.definir({ componente: alvo, faixa_hist: [] });
      }
      return;
    }
    $("f1-aviso-mapa-btn").hidden = false;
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
    if (estado.tema === "diferenca") return null;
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
    // Os gráficos de baixo falam do déficit por período: não entram na comparação com o cadastro.
    const semGraficos = estado.tema === "diferenca";
    dock.hidden = semGraficos;
    painel.classList.toggle("dock-off", semGraficos || dock.classList.contains("collapsed"));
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
    const mudarComponente = (componente) => loja.definir({ componente, faixa_hist: [] });
    const enderecoComparacao = `${urlDaPaginaIrma("metodologia.html")}#cadastro-unico`;
    if (estado.tema === "diferenca") {
      renderizarRespostaDiferenca(elementosResposta, estado, analises, manifesto, mudarComponente, enderecoComparacao);
      renderizarPainelDiferenca(elDetail, estado, { analises, linhas, apMap: ap, manifesto, comunidades, blocoComunidade, endereco: enderecoComparacao });
    } else if (estado.tema === "agrupamentos") {
      renderizarRespostaGrupos(elementosResposta, estado, analises, manifesto, mudarComponente, `${urlDaPaginaIrma("metodologia.html")}#agrupamentos`);
      renderizarPainelGrupo(elDetail, estado, {
        analises, manifesto, linhas, apMap: ap, comunidades, aoSelecionar: (h3) => { loja.definir({ selecionado: h3 }); mapa.moverPara(h3); },
      });
    } else {
      renderizarResposta(elementosResposta, estado, manifesto, totais, mudarComponente);
      renderizarHexagono(elDetail, estado, linhas, ap, manifesto, totais, { comunidades, analises, enderecoComparacao, abrirFicha: fichaDoHex });
    }
    renderizarGraficos(estado);
    salvarLocalStorage(estado);
  }

  $("f1-hist-limpar").onclick = () => loja.definir({ faixa_hist: [] });
  $("f1-qhist-limpar").onclick = () => loja.definir({ faixa_hist: [], quadrante: null });

  // Carrossel e dock
  const dockToggle = $("f1-dock-toggle");
  const corpoDeficit = $("f1-dock-body-deficit");
  const corpoQualidade = $("f1-dock-body-qualidade");
  const titulo = $("f1-dock-titulo");
  const pontosEl = $("f1-carrossel-pontos");
  const corpoGrupos = $("f1-dock-body-agrupamentos");
  const conjuntos = [
    { corpo: corpoDeficit, nome: "Déficit" },
    { corpo: corpoQualidade, nome: "Qualidade" },
    ...(comAnalises ? [{ corpo: corpoGrupos, nome: "Agrupamentos" }] : []),
  ];
  pontosEl.innerHTML = conjuntos
    .map((c, i) => `<button type="button" data-i="${i}" aria-label="Conjunto ${c.nome}"></button>`)
    .join("");

  function atualizarCarrossel(estado) {
    conjuntos.forEach((c, i) => (c.corpo.hidden = i !== estado.conjunto_graficos));
    titulo.textContent = `Gráficos ligados ao mapa — ${conjuntos[estado.conjunto_graficos]?.nome ?? "Déficit"}`;
    pontosEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.i) === estado.conjunto_graficos)));
  }
  pontosEl.querySelectorAll("button").forEach((b) => (b.onclick = () => loja.definir({ conjunto_graficos: Number(b.dataset.i) })));
  const girar = (passo) => loja.definir({ conjunto_graficos: (loja.obter().conjunto_graficos + passo + conjuntos.length) % conjuntos.length });
  $("f1-carrossel-prev").onclick = () => girar(-1);
  $("f1-carrossel-next").onclick = () => girar(1);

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

  if (comAnalises) {
    const botaoTema = elementosPergunta.segTema.querySelector('button[data-v="agrupamentos"]');
    try {
      analises = await carregarAnalises(edicao.origem, manifesto);
      botaoTema.hidden = false;
      if (analises.diferenca) elementosPergunta.segTema.querySelector('button[data-v="diferenca"]').hidden = false;
      painel.dataset.analises = "prontas";
      // tema guardado de uma visita anterior: põe componente e ano dentro do que ele aceita
      if (loja.obter().tema === "diferenca") {
        loja.definir(analises.diferenca ? ajustesDaDiferenca(loja.obter(), analises.diferenca.periodo) : { tema: "deficit" });
      } else renderTudo(loja.obter());
    } catch (erro) {
      console.warn("agrupamentos e Cadastro Único não carregaram", erro);
      if (["agrupamentos", "diferenca"].includes(loja.obter().tema)) loja.definir({ tema: "deficit", conjunto_graficos: 0 });
    }
  }
}
