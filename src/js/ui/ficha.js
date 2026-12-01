// Ficha do hexágono (contrato 1.6): janela aberta pelo botão "Ver ficha" no
// painel do hexágono. Os quatro arquivos da ficha só são baixados no primeiro
// clique e ficam guardados para os próximos hexágonos.
import { consultar, urlParquet, carregarJSON } from "../dados/pacote.js";
import {
  ARQUIVOS_FICHA, COMPONENTES_FICHA, indexarFicha, etapasDaConta, contribuicoes, perfilDaVariavel,
  nomeVariavel, ehDoCenso,
} from "../dados/ficha.js";
import { dadosCurva } from "../dados/metodologia.js";
import { desenharCurva } from "../graficos/curvaModelo.js";
import { formatar } from "../util/formato.js";
import { urlDaPaginaIrma } from "../util/endereco.js";

const CLAB = { coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };
const sinal = (v) => (v == null ? "—" : Math.abs(v) < 0.005 ? formatar(0, 2) : `${v > 0 ? "+" : "−"}${formatar(Math.abs(v), 2)}`);
const n1 = (v) => (v == null ? "—" : formatar(v, 1));
const pct = (v) => (v == null ? "—" : `${formatar(100 * v, 1)}%`);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const cache = new Map(); // origem → Promise<{ indice, categorias }>

/** Baixa (uma vez por edição) e indexa os quatro arquivos da ficha. */
export function carregarFicha(origem, manifesto) {
  if (!cache.has(origem)) {
    const ler = (a) => consultar(`SELECT * FROM read_parquet('${urlParquet(origem, a)}')`);
    cache.set(
      origem,
      Promise.all([
        ...ARQUIVOS_FICHA.map(ler),
        "categorias.json" in (manifesto?.arquivos ?? {}) ? carregarJSON(origem, "categorias.json").catch(() => []) : [],
      ]).then(([conta, setores, perfil, contrib, categorias]) => ({ indice: indexarFicha({ conta, setores, perfil, contrib }), categorias }))
    );
  }
  return cache.get(origem);
}

const ROTULO_ETAPA = {
  domicilios: "Domicílios no hexágono (Censo 2022)",
  sem_limite: "Previsão do modelo antes do limite de 0 a 100%",
  modelo: "Previsão do modelo: taxa de cada setor × domicílios",
  taxa_unica: "Taxa única da cidade × domicílios (este componente não usa modelo)",
  ajuste_area: "Depois do ajuste da área de ponderação (AP)",
  parte_onus: "Parte com ônus excessivo com aluguel (taxa da PNADc)",
  teto: "Teto da área",
  ajuste_total: "Ajuste ao total do domínio pela PNADc",
  mapa: "Número do mapa",
};
const AJUDA_ETAPA = {
  sem_limite: "Em algum setor a taxa prevista ficou abaixo de 0 ou acima de 100%; a linha seguinte é a conta com a taxa limitada.",
  ajuste_area: "A amostra do Censo na AP ÷ o que o modelo previu para a AP inteira; vale para todos os hexágonos da AP.",
  parte_onus: "O modelo prevê quem pode ter ônus (inquilino urbano com renda até 3 salários mínimos); a Pesquisa Nacional por Amostra de Domicílios Contínua (PNADc) diz que parte deles gasta mais de 30% da renda com aluguel.",
  teto: "Nenhum pedaço (setor × hexágono) pode ter mais déficit que domicílios; o que passa vai para os outros pedaços da mesma AP. Positivo = o hexágono recebeu; negativo = cedeu.",
  ajuste_total: "Multiplica todos os hexágonos para que a soma bata com o total do domínio.",
};

function htmlConta(c, componente) {
  const linhas = etapasDaConta(c, componente).map((e) => {
    const nota = AJUDA_ETAPA[e.id] ? `<div class="nota-conta">${AJUDA_ETAPA[e.id]}</div>` : "";
    let valor = n1(e.valor);
    let por100 = e.por100 == null ? "" : formatar(e.por100, 2);
    if (e.id === "teto") valor = sinal(e.valor);
    if (e.id === "ajuste_total") {
      valor = `× ${formatar(e.valor, 3)}`;
      por100 = "";
    }
    if (e.id === "domicilios") valor = e.valor == null ? "sigilo" : n1(e.valor);
    return `<tr data-etapa="${e.id}"${e.id === "mapa" ? ' class="resultado"' : ""}><th scope="row">${ROTULO_ETAPA[e.id]}${nota}</th><td class="num">${valor}</td><td class="num">${por100}</td></tr>`;
  });
  return `<table class="ficha-conta"><thead><tr><th scope="col">Etapa</th><th scope="col">Domicílios em déficit</th><th scope="col">Por 100 domicílios</th></tr></thead><tbody>${linhas.join("")}</tbody></table>`;
}

function htmlContribuicoes(h, componente, modelo) {
  const m = modelo?.[componente];
  const c = h.conta[componente];
  if (!m?.usado) {
    const taxa = c?.modelo != null && c?.domicilios > 0 ? (100 * c.modelo) / c.domicilios : null;
    return `<p class="sub" data-sem-modelo>${CLAB[componente]} não usa modelo nesta cidade: todos os domicílios recebem a mesma taxa${taxa == null ? "" : `, ${formatar(taxa, 2)} por 100 domicílios`}. Não há contribuição por variável.</p>`;
  }
  const { partida, variaveis, soma } = contribuicoes(h, componente);
  if (partida == null) return `<p class="empty">Sem domicílios neste hexágono: o modelo não foi aplicado aqui.</p>`;
  const maior = Math.max(1e-9, ...variaveis.map((v) => Math.abs(v.pontos)));
  const barra = (v) =>
    `<span class="barra-contrib ${v < 0 ? "neg" : "pos"}" style="--w:${Math.round((100 * Math.abs(v)) / maior)}%"></span>`;
  const linhas = variaveis.map(
    (v) => `<tr data-variavel="${esc(v.variavel)}"><th scope="row"><button type="button" class="link-curva" aria-expanded="false" data-variavel="${esc(v.variavel)}">${esc(nomeVariavel(modelo, v.variavel))}</button></th><td class="num">${sinal(v.pontos)}</td><td class="barra">${barra(v.pontos)}</td></tr>
     <tr class="detalhe-variavel" data-detalhe="${esc(v.variavel)}" hidden><td colspan="3"></td></tr>`
  );
  return `<table class="ponte ficha-contrib"><thead><tr><th scope="col">Variável (clique para ver o perfil e a curva)</th><th scope="col">Pontos por 100 domicílios</th><th scope="col"><span class="sr-only">Barra</span></th></tr></thead><tbody>
    <tr class="partida"><th scope="row">Ponto de partida do modelo</th><td class="num">${formatar(partida, 2)}</td><td></td></tr>
    ${linhas.join("")}
    <tr class="resultado"><th scope="row">Taxa do modelo antes do limite de 0 a 100%</th><td class="num">${formatar(soma, 2)}</td><td></td></tr>
  </tbody></table>${variaveis.some((v) => v.variavel === "fracao_fcu") ? `<p class="nota-conta">FCU: Favelas e Comunidades Urbanas, delimitadas pelo IBGE.</p>` : ""}`;
}

function htmlPerfil(ctx, variavel, componente) {
  const { indice, h3, modelo, categorias, cidade } = ctx;
  const p = perfilDaVariavel(indice, h3, variavel);
  const dados = dadosCurva([{ id: cidade.id, nome: cidade.nome, modelo, categorias }], componente, variavel);
  const pontos = new Map((dados.series[0]?.pontos ?? []).map((q) => [q.rotulo, q.pontos]));
  if (p.oculta) {
    return {
      html: `<p class="aviso-oculto">Perfil oculto neste hexágono: a variável tem categoria com menos de 30 domicílios na amostra do Censo. A curva abaixo é a da cidade inteira.</p>`,
      dados,
    };
  }
  if (!ehDoCenso(variavel)) {
    const l = p.linhas[0];
    dados.posicao = { valor: l?.valor };
    return {
      html: `<p class="sub">Valor aqui: <strong>${l ? formatar(l.valor, Math.abs(l.valor) < 10 ? 3 : 1) : "—"}</strong>${dados.unidade ? ` ${esc(dados.unidade)}` : ""} (média da área de ponderação, que o modelo usa); média da cidade: ${l?.media == null ? "—" : formatar(l.media, Math.abs(l.media) < 10 ? 3 : 1)}. A linha tracejada marca este hexágono na curva.</p>`,
      dados,
    };
  }
  dados.posicao = { fracoes: new Map(p.linhas.map((l) => [l.rotulo, l.valor])) };
  const nome = (r) => dados.nomeCategoria?.[r]?.curto ?? r;
  const linhas = p.linhas
    .slice()
    .sort((a, b) => b.valor - a.valor)
    .map((l) => `<tr><th scope="row" title="${esc(dados.nomeCategoria?.[l.rotulo]?.nome ?? l.rotulo)}">${esc(nome(l.rotulo))}</th><td class="num">${pct(l.valor)}</td><td class="num">${pct(l.media)}</td><td class="num">${sinal(pontos.get(l.rotulo))}</td></tr>`);
  return {
    html: `<table class="ponte ficha-perfil"><thead><tr><th scope="col">Categoria${dados.prefixo ? ` (${esc(dados.prefixo)}…)` : ""}</th><th scope="col">Aqui</th><th scope="col">Média da cidade</th><th scope="col">Soma ou tira (curva)</th></tr></thead><tbody>${linhas.join("")}</tbody></table>
      <p class="nota-conta">"Aqui" é a parte dos domicílios do hexágono em cada categoria (dados do Censo por setor). A média da cidade é a dos hexágonos com o dado. "Soma ou tira" é o ponto da curva, em pontos por 100 domicílios.</p>`,
    dados,
  };
}

function htmlSetores(h) {
  const oculto = Object.values(h.conta).some((c) => c.oculto);
  const linhas = h.setores
    .slice()
    .sort((a, b) => (b.domicilios ?? -1) - (a.domicilios ?? -1) || a.setor.localeCompare(b.setor))
    .map((s) => `<tr><td class="num">${s.setor}</td><td class="num">${s.ap}</td><td class="num">${s.sigilo ? "sigilo" : s.domicilios == null ? "oculto" : n1(s.domicilios)}</td></tr>`);
  return `<p class="sub">${h.setores.length} setor${h.setores.length === 1 ? "" : "es"} do Censo toca${h.setores.length === 1 ? "" : "m"} este hexágono.${oculto ? " Os domicílios de cada setor estão ocultos (ver o aviso no alto)." : ""}</p>
    <div class="tabela-rolavel"><table class="ponte ficha-setores"><thead><tr><th scope="col">Setor</th><th scope="col">Área de ponderação</th><th scope="col">Domicílios no hexágono</th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
}

function montarJanela() {
  let fundo = document.getElementById("f1-ficha-backdrop");
  if (fundo) return fundo;
  fundo = document.createElement("div");
  fundo.className = "dlg-backdrop";
  fundo.id = "f1-ficha-backdrop";
  fundo.hidden = true;
  fundo.innerHTML = `<div class="dlg dlg-ficha" id="f1-ficha" role="dialog" aria-modal="true" aria-labelledby="f1-ficha-titulo">
    <div class="dlg-head"><h2 id="f1-ficha-titulo">Ficha do hexágono</h2><button type="button" class="iconbtn" id="f1-ficha-fechar" aria-label="Fechar">✕</button></div>
    <div id="f1-ficha-corpo"><p class="empty">Carregando a ficha…</p></div>
  </div>`;
  document.body.appendChild(fundo);
  return fundo;
}

/**
 * Abre a ficha de `h3`. `cidade` = { id, nome } do domínio; `modelo` = o
 * modelo.json da edição; `origemFoco` recebe o foco ao fechar.
 */
export async function abrirFicha({ h3, origem, manifesto, modelo, cidade, componente, origemFoco }) {
  const fundo = montarJanela();
  const corpo = document.getElementById("f1-ficha-corpo");
  document.getElementById("f1-ficha-titulo").textContent = `Ficha do hexágono ${h3}`;
  corpo.innerHTML = `<p class="empty">Carregando a ficha…</p>`;
  fundo.hidden = false;
  const fechar = () => {
    fundo.hidden = true;
    document.removeEventListener("keydown", tecla);
    origemFoco?.focus();
  };
  const tecla = (e) => {
    if (e.key === "Escape") fechar();
  };
  document.getElementById("f1-ficha-fechar").onclick = fechar;
  fundo.onclick = (e) => {
    if (e.target === fundo) fechar();
  };
  document.addEventListener("keydown", tecla);
  document.getElementById("f1-ficha-fechar").focus();

  let dadosFicha;
  try {
    dadosFicha = await carregarFicha(origem, manifesto);
  } catch {
    corpo.innerHTML = `<p class="empty">Não foi possível carregar a ficha desta edição.</p>`;
    return;
  }
  const { indice, categorias } = dadosFicha;
  const h = indice.porHex.get(h3);
  if (!h) {
    corpo.innerHTML = `<p class="empty">Este hexágono não tem ficha nesta edição.</p>`;
    return;
  }
  const ctx = { indice, h3, modelo, categorias, cidade };
  let ativo = COMPONENTES_FICHA.includes(componente) ? componente : "coabitacao";
  const oculto = Object.values(h.conta).some((c) => c.oculto);
  const desenhar = () => {
    corpo.innerHTML = `<p class="sub">Como o número do mapa de 2022 foi feito neste hexágono. 2022 é o ano do Censo; os anos seguintes partem desta conta.</p>
      ${oculto ? `<p class="aviso-oculto" data-oculto>Detalhe oculto: há neste hexágono categoria com menos de 30 domicílios na amostra do Censo. Para não revelar dados desses domicílios, a ficha não mostra o perfil das variáveis com essa categoria nem os domicílios de cada setor. A conta e a soma de cada variável aparecem inteiras.</p>` : ""}
      <div class="seg" role="group" aria-label="Componente da ficha" id="f1-ficha-comp">${COMPONENTES_FICHA.map(
        (c) => `<button type="button" data-v="${c}" aria-pressed="${c === ativo}">${CLAB[c]}</button>`
      ).join("")}</div>
      <h3>A conta até o número do mapa</h3>
      ${htmlConta(h.conta[ativo], ativo)}
      <h3>O que cada variável somou na taxa</h3>
      <div class="grafico-dica">A taxa que o modelo prevê para um setor começa no ponto de partida e cada característica soma ou tira pontos. Aqui, a soma de cada variável na média dos setores do hexágono (pesada pelos domicílios). Barra laranja soma; roxa tira.</div>
      ${htmlContribuicoes(h, ativo, modelo)}
      <h3>Setores do Censo</h3>
      ${htmlSetores(h)}
      <p class="sub"><a href="${urlDaPaginaIrma("metodologia.html")}#modelo-em-cada-cidade">Como o modelo funciona em cada cidade</a></p>`;
  };
  desenhar();
  corpo.onclick = (e) => {
    const bComp = e.target.closest("#f1-ficha-comp button[data-v]");
    if (bComp) {
      ativo = bComp.dataset.v;
      desenhar();
      corpo.querySelector(`#f1-ficha-comp button[data-v="${ativo}"]`)?.focus();
      return;
    }
    const bVar = e.target.closest("button.link-curva[data-variavel]");
    if (!bVar) return;
    const v = bVar.dataset.variavel;
    const linha = corpo.querySelector(`tr[data-detalhe="${CSS.escape(v)}"]`);
    const abrir = linha.hidden;
    linha.hidden = !abrir;
    bVar.setAttribute("aria-expanded", String(abrir));
    if (abrir && !linha.dataset.pronto) {
      const { html, dados } = htmlPerfil(ctx, v, ativo);
      const celula = linha.querySelector("td");
      celula.innerHTML = `${html}<div class="curva-ficha"></div>`;
      desenharCurva(celula.querySelector(".curva-ficha"), dados);
      linha.dataset.pronto = "1";
    }
  };
}
