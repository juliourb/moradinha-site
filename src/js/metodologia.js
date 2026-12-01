// Composição da aba Metodologia (SPEC_F4, grafo em grupos pela SPEC_F6 B4/N18).
import { carregarJSON, carregarBinario, carregarTexto, escolherDominioEEdicao, temAnalises, temDiferenca, contratoAoMenos } from "./dados/pacote.js";
import {
  layoutCamadasEmColunas, parametrosDominio, linhasRastreio, agruparPipeline, arestasEntreGrupos, pipelineDoGrupo,
  ID_NO_EXPORTACAO, CLAB, COMPONENTES_MODELO, resumoModeloCidades, dadosCurva,
} from "./dados/metodologia.js";
import { desenharCurva } from "./graficos/curvaModelo.js";
import { dominiosPublicos } from "./dados/catalogo.js";
import { NOME_DOMINIO } from "./ui/diferenca.js";
import { analisarYamlSimples } from "./util/yamlSimples.js";
import { sha256Hex } from "./util/hash.js";
import { textoGeorreferenciadas } from "./dados/diferenca.js";
import { formatar } from "./util/formato.js";
import { instalarAjudas } from "./ui/ajuda.js";
import { ROTULO_TABELA } from "./util/rotulosTabelas.js";
import { escapar } from "./util/escapar.js";

/** Grupo (nome do método) → id da seção de texto, anexo A (SPEC_F6). */
const GRUPO_PARA_TEXTO_ID = {
  Coleta: "coleta", Grade: "grade", Classificação: "classificacao", Treino: "treino",
  "Montagem 2022": "montagem2022", "Anos t": "anost", Exportação: "exportacao",
};

function $(id) {
  return document.getElementById(id);
}
function css(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
}

const ESPACO_X = 44;
const ESPACO_Y = 12;

// Grupos: caixas compactas numa linha só (7 grupos cabem ao lado do painel).
const LARG_GRUPO = 122;
const ALT_GRUPO = 50;
const ESPACO_GRUPO = 22;

// Tabelas expandidas (F6.4 4a): layout em camadas, da esquerda para a direita, com o
// nome inteiro em até 2 linhas e colunas curtas.
const LARGURA_NO_SUB = 178;
const ALTURA_NO_SUB = 46;
const MAX_CHARS_LINHA_SUB = 26;
const MAX_POR_COLUNA = 6;

/** Quebra um nome em até 2 linhas por palavra inteira; só corta se uma linha sozinha ainda não couber. */
function quebrarNomeDuasLinhas(nome, maxCharsPorLinha) {
  if (nome.length <= maxCharsPorLinha) return [nome];
  const palavras = nome.split(" ");
  let linha1 = "";
  let i = 0;
  while (i < palavras.length) {
    const tentativa = linha1 ? `${linha1} ${palavras[i]}` : palavras[i];
    if (tentativa.length > maxCharsPorLinha && linha1) break;
    linha1 = tentativa;
    i++;
  }
  let linha2 = palavras.slice(i).join(" ");
  if (!linha2) return [linha1];
  if (linha2.length > maxCharsPorLinha) linha2 = `${linha2.slice(0, maxCharsPorLinha - 1)}…`;
  return [linha1, linha2];
}

/** Nome curto de uma etapa do pipeline: o rótulo da tabela que ela produz, ou o nome do pacote. */
export const rotuloEtapa = (etapa) => ROTULO_TABELA[etapa.saidas?.[0]] ?? etapa.nome;

/** Linhas de ligação (curvas) entre caixas posicionadas por coluna/linha. */
function desenharLigacoes(nos, arestas, larguraNo, alturaNo) {
  const porId = new Map(nos.map((n) => [n.id, n]));
  const xy = (n) => ({ x: n.camada * (larguraNo + ESPACO_X), y: n.posicao * (alturaNo + ESPACO_Y) });
  return arestas
    .map((a) => {
      const de = porId.get(a.de);
      const para = porId.get(a.para);
      if (!de || !para) return "";
      const p1 = xy(de);
      const p2 = xy(para);
      const x1 = p1.x + larguraNo;
      const y1 = p1.y + alturaNo / 2;
      const x2 = p2.x;
      const y2 = p2.y + alturaNo / 2;
      const dx = Math.max(ESPACO_X / 2, (x2 - x1) / 2);
      return `<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" fill="none" stroke="${css("--muted")}" stroke-width="1.4" opacity="0.7" marker-end="url(#met-seta)"/>`;
    })
    .join("");
}

const DEFS_SETA = `<defs><marker id="met-seta" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${"currentColor"}"/></marker></defs>`;

/** Texto de uma etapa do método (F6.4 4c): "Síntese" em destaque e "Explicação" logo abaixo. */
function textoDoGrupo(nomeGrupo) {
  const secao = $(`met-texto-${GRUPO_PARA_TEXTO_ID[nomeGrupo]}`);
  if (!secao) return { sintese: "", explicacao: "" };
  return {
    sintese: secao.querySelector(".sintese")?.innerHTML ?? "",
    explicacao: secao.querySelector(".explicacao")?.innerHTML ?? "",
  };
}

function renderizarPipeline(el, pipeline, manifesto, config) {
  const { grupos, grupoPorEtapaId } = agruparPipeline(pipeline, manifesto, config);
  const arestasGrupos = arestasEntreGrupos(pipeline, grupoPorEtapaId);
  const nomesPresentes = grupos.map((g) => g.nome);
  const estado = { grupo: -1, tabela: null };

  const nosGrupo = grupos.map((g, i) => ({ id: g.nome, camada: i, posicao: 0, grupo: g }));
  const WG = nosGrupo.length * (LARG_GRUPO + ESPACO_GRUPO) - ESPACO_GRUPO;
  const xGrupo = (i) => i * (LARG_GRUPO + ESPACO_GRUPO);
  const ligacoesGrupos = arestasGrupos
    .filter((a) => nomesPresentes.indexOf(a.para) === nomesPresentes.indexOf(a.de) + 1)
    .map((a) => {
      const i = nomesPresentes.indexOf(a.de);
      const x1 = xGrupo(i) + LARG_GRUPO;
      const x2 = xGrupo(i + 1);
      const y = ALT_GRUPO / 2;
      return `<path d="M${x1},${y} L${x2},${y}" stroke="${css("--muted")}" stroke-width="1.4" marker-end="url(#met-seta)"/>`;
    })
    .join("");

  const caixas = nosGrupo
    .map((n) => {
      const g = n.grupo;
      const nEtapas = g.etapas.filter((e) => e.id !== ID_NO_EXPORTACAO).length;
      const sub = g.nome === "Exportação" ? "pacote" : `${nEtapas} tabela${nEtapas === 1 ? "" : "s"}`;
      return `<g class="no-pipeline" tabindex="0" role="button" aria-expanded="false" data-grupo="${g.nome}" transform="translate(${xGrupo(n.camada)},0)" aria-label="${g.nome}: ${sub} — abrir o texto da etapa">
        <rect width="${LARG_GRUPO}" height="${ALT_GRUPO}" rx="8" fill="${css("--surface")}" stroke="${css("--accent")}" stroke-width="1.5"/>
        <text x="10" y="21" font-size="13" font-weight="650" fill="${css("--ink")}">${g.nome}</text>
        <text x="10" y="38" font-size="10" fill="${css("--muted")}">${sub}</text>
      </g>`;
    })
    .join("");

  el.innerHTML = `<div class="met-layout">
      <div class="met-grafo">
        <svg viewBox="0 0 ${WG} ${ALT_GRUPO}" width="100%" role="group" aria-label="Pipeline do moradinha por etapa do método, da coleta à exportação" style="color:${css("--muted")}">${DEFS_SETA}${ligacoesGrupos}${caixas}</svg>
        <div id="met-pipeline-expandido"></div>
      </div>
      <div class="met-painel" id="met-painel" role="region" aria-label="Texto da etapa" aria-live="polite"><p class="sub">Clique numa etapa do método para ler o texto dela; depois, numa tabela, para ver o nome.</p></div>
    </div>`;

  const painel = $("met-painel");

  function setas() {
    return `<span class="met-setas"><button type="button" class="iconbtn" data-seta="-1" aria-label="Anterior">←</button><button type="button" class="iconbtn" data-seta="1" aria-label="Próximo">→</button></span>`;
  }

  function desenharPainelGrupo(grupo) {
    const { sintese, explicacao } = textoDoGrupo(grupo.nome);
    painel.innerHTML = `<div class="met-painel-cab"><h4>${grupo.nome}</h4>${setas()}</div>
      <div class="met-sintese">${sintese}</div><div class="met-explicacao">${explicacao}</div>`;
  }

  function desenharPainelTabela(grupo, no) {
    painel.innerHTML = `<div class="met-painel-cab"><h4>Tabela</h4>${setas()}</div>
      <div class="met-tabela-nome">${escapar(rotuloEtapa(no))}</div>
      ${no.saidas?.[0] ? `<div class="sub">Tabela <code>${escapar(no.saidas[0])}</code></div>` : ""}
      <div class="sub">Etapa do método: ${grupo.nome}</div>
      <p><button type="button" class="iconbtn" id="met-voltar-grupo">Ver o texto da etapa ${grupo.nome}</button></p>`;
    $("met-voltar-grupo").onclick = () => selecionarGrupo(nomesPresentes.indexOf(grupo.nome));
  }

  function ligarSetas(aoMover) {
    painel.querySelectorAll("[data-seta]").forEach((b) => (b.onclick = () => aoMover(Number(b.dataset.seta))));
  }

  let nosTabela = [];

  function selecionarTabela(grupo, idx) {
    const i = Math.max(0, Math.min(nosTabela.length - 1, idx));
    estado.tabela = i;
    const no = nosTabela[i];
    document.querySelectorAll("#met-pipeline-expandido .no-tabela").forEach((g) => {
      const sel = g.dataset.id === no.id;
      g.classList.toggle("selecionado", sel);
      if (sel) g.setAttribute("aria-current", "true");
      else g.removeAttribute("aria-current");
    });
    desenharPainelTabela(grupo, no);
    ligarSetas((d) => selecionarTabela(grupo, estado.tabela + d));
  }

  function selecionarGrupo(idx) {
    const i = Math.max(0, Math.min(nomesPresentes.length - 1, idx));
    estado.grupo = i;
    estado.tabela = null;
    const grupo = grupos[i];
    el.querySelectorAll(".no-pipeline").forEach((n) => {
      const sel = n.dataset.grupo === grupo.nome;
      n.setAttribute("aria-expanded", String(sel));
      if (sel) n.setAttribute("aria-current", "true");
      else n.removeAttribute("aria-current");
    });

    const expandidoEl = $("met-pipeline-expandido");
    nosTabela = [];
    if (grupo.nome === "Exportação" && grupo.etapas.length === 1 && grupo.etapas[0].id === ID_NO_EXPORTACAO) {
      expandidoEl.innerHTML = "";
    } else {
      const sub = pipelineDoGrupo(pipeline, grupo);
      const { nos, arestas, nColunas, maiorColuna } = layoutCamadasEmColunas(sub, MAX_POR_COLUNA);
      nosTabela = [...nos].sort((x, y) => x.camada - y.camada || x.posicao - y.posicao);
      const We = nColunas * (LARGURA_NO_SUB + ESPACO_X) - ESPACO_X;
      const He = maiorColuna * (ALTURA_NO_SUB + ESPACO_Y) - ESPACO_Y;
      const caixasE = nosTabela
        .map((n) => {
          const x = n.camada * (LARGURA_NO_SUB + ESPACO_X);
          const y = n.posicao * (ALTURA_NO_SUB + ESPACO_Y);
          const rotulo = rotuloEtapa(n);
          const linhasNome = quebrarNomeDuasLinhas(rotulo, MAX_CHARS_LINHA_SUB);
          const textoNome = linhasNome.map((l, i) => `<text x="8" y="${18 + i * 13}" font-size="11" fill="${css("--ink")}">${escapar(l)}</text>`).join("");
          return `<g class="no-tabela" tabindex="0" role="button" data-id="${n.id}" transform="translate(${x},${y})" aria-label="Tabela ${escapar(rotulo)}">
            <rect width="${LARGURA_NO_SUB}" height="${ALTURA_NO_SUB}" rx="8" fill="${css("--surface")}" stroke="${css("--line")}" stroke-width="1.2"/>
            <title>${escapar(rotulo)}</title>
            ${textoNome}
          </g>`;
        })
        .join("");
      expandidoEl.innerHTML = `<header class="graf-cab"><h4>Tabelas da etapa ${grupo.nome}</h4></header><div class="grafico-dica">Cada caixa é uma tabela do pipeline; as linhas mostram de onde cada uma vem, da esquerda para a direita. Clique numa tabela para ver o nome no painel.</div>
        <svg viewBox="0 0 ${We} ${He}" width="100%" style="max-width:${We}px;color:var(--muted)" role="group" aria-label="Tabelas do grupo ${grupo.nome}">${DEFS_SETA.replace("met-seta", "met-seta2")}${desenharLigacoes(nos, arestas, LARGURA_NO_SUB, ALTURA_NO_SUB).replaceAll("met-seta", "met-seta2")}${caixasE}</svg>`;
      instalarAjudas(expandidoEl);
      expandidoEl.querySelectorAll(".no-tabela").forEach((g) => {
        const abrir = () => selecionarTabela(grupo, nosTabela.findIndex((n) => n.id === g.dataset.id));
        g.addEventListener("click", abrir);
        g.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            abrir();
          }
        });
      });
    }
    desenharPainelGrupo(grupo);
    ligarSetas((d) => selecionarGrupo(estado.grupo + d));
  }

  el.querySelectorAll(".no-pipeline").forEach((no) => {
    const abrir = () => selecionarGrupo(nomesPresentes.indexOf(no.dataset.grupo));
    no.addEventListener("click", abrir);
    no.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        abrir();
      }
    });
  });

  // ← → passam para o item seguinte do nível aberto: tabela (se uma estiver selecionada) ou grupo.
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
    if (estado.grupo === -1 || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
    const delta = ev.key === "ArrowRight" ? 1 : -1;
    if (estado.tabela != null) selecionarTabela(grupos[estado.grupo], estado.tabela + delta);
    else selecionarGrupo(estado.grupo + delta);
  });
}

function renderizarParametros(el, manifesto) {
  const { periodos, limiares } = parametrosDominio(manifesto);
  const linhasPeriodos = periodos
    .map((p) => `<tr><td>${p.rotulo}</td><td>${p.tipoRotulo}</td><td>${p.fonteEstoque}</td></tr>`)
    .join("");
  const linhasLimiares = Object.values(limiares)
    .map((l) => `<tr><td>${l.rotulo}</td><td data-num="${l.valor}">${formatar(l.valor, l.valor < 10 ? 2 : 0)}${l.unidade}</td></tr>`)
    .join("");
  el.innerHTML = `
    <h4>Períodos</h4>
    <table class="ponte"><thead><tr><th>Período</th><th>Tipo</th><th>Fonte do estoque</th></tr></thead><tbody>${linhasPeriodos}</tbody></table>
    <h4 style="margin-top:14px">Limiares do protocolo</h4>
    <table class="ponte"><thead><tr><th>Limiar</th><th>Valor</th></tr></thead><tbody>${linhasLimiares}</tbody></table>`;
}

async function renderizarRastreio(el, manifesto, edicaoOrigem, versaoSite) {
  const { edicao, commitCompleto, dataExecucao, contrato, arquivos } = linhasRastreio(manifesto);
  // Acréscimo E (F6.5): recolhido por padrão, com um resumo de uma linha.
  const inicioResumo = `edição ${edicao} · moradinha ${String(commitCompleto).slice(0, 7)}…`;
  el.innerHTML = `<details class="rastreio-dobra" id="met-rastreio-dobra">
    <summary><span class="rastreio-resumo" id="met-rastreio-resumo">${inicioResumo} · conferindo ${arquivos.length} arquivos…</span></summary>
    <div class="pills">
      <span class="pill info">edição: ${edicao}</span>
      <span class="pill info">commit do moradinha: ${commitCompleto}</span>
      <span class="pill info">executado em: ${dataExecucao.slice(0, 10)}</span>
      <span class="pill info">contrato: v${contrato}</span>
      <span class="pill info">commit deste site: ${versaoSite}</span>
    </div>
    <table class="ponte" id="met-rastreio-arquivos"><thead><tr><th>Arquivo</th><th>Hash esperado (manifesto)</th><th>Conferência</th></tr></thead><tbody>${arquivos
      .map(
        (a) =>
          `<tr data-arquivo="${a.nome}"><td>${a.nome}</td><td style="font-family:monospace;font-size:11px">${a.hashEsperado}</td><td class="status">verificando…</td></tr>`
      )
      .join("")}</tbody></table></details>`;

  const conferidos = await Promise.all(
    arquivos.map(async (a) => {
      const linha = el.querySelector(`tr[data-arquivo="${a.nome}"] .status`);
      try {
        const bytes = await carregarBinario(edicaoOrigem, a.nome);
        const real = await sha256Hex(bytes);
        const ok = real === a.hashEsperado;
        linha.innerHTML = `<span class="pill ${ok ? "ok" : "crit"}" data-status="${ok ? "ok" : "divergente"}">${ok ? "ok" : "divergente"}</span>`;
        return ok;
      } catch {
        linha.innerHTML = `<span class="pill crit" data-status="erro">erro ao buscar</span>`;
        return false;
      }
    })
  );
  const falhas = conferidos.filter((ok) => !ok).length;
  el.querySelector("#met-rastreio-resumo").textContent = falhas
    ? `${inicioResumo} · ${falhas} de ${arquivos.length} arquivos não conferem`
    : `${inicioResumo} · ${arquivos.length} arquivos conferidos`;
  if (falhas) el.querySelector("#met-rastreio-dobra").open = true;
}

/**
 * Monta o HTML da seção interna — função pura (testável sem DOM). Só é chamada
 * quando `#met-interna` existe, ou seja, só no build `--profile interno`
 * (no build público o bloco inteiro é removido do HTML por `when-profile`,
 * SPEC_F4 item 5). Os dois pacotes fictícios são `manifesto.publico = true`,
 * e o validador (V10) proíbe `interno` em modelo.json nesse caso — por isso,
 * com eles, esta função sempre cai no "sem dados internos registrados".
 */
export function montarInternaHtml(modelo) {
  const cartoes = COMPONENTES_MODELO.map((c) => {
    const interno = modelo[c]?.interno;
    if (!interno) return `<div class="cartao-f3"><div class="k">${CLAB[c]}</div><div class="sub">sem dados internos registrados</div></div>`;
    const itens = Object.entries(interno)
      .map(([k, v]) => `<span class="pill info">${k}: ${typeof v === "number" ? formatar(v, 2) : v}</span>`)
      .join("");
    return `<div class="cartao-f3"><div class="k">${CLAB[c]}</div><div class="pills">${itens}</div></div>`;
  }).join("");
  return `<div class="aviso-interno">Atenção: desfecho interno, não publicado.</div><div class="cartoes-f3">${cartoes}</div>`;
}

function renderizarInterna(el, modelo) {
  if (!el) return; // ausente no build público: o bloco quarto inteiro é removido no render (when-profile)
  el.innerHTML = montarInternaHtml(modelo);
}

/** Notas da diferença moradinha − Cadastro Único (pacote 1.3); some nos pacotes anteriores. */
function renderizarTextoDiferenca(bloco, manifesto, cad) {
  if (!bloco) return;
  if (!temDiferenca(manifesto) || !cad.diferenca) {
    bloco.remove();
    return;
  }
  const d = cad.domicilios_ibge;
  const preencher = (chave, texto) => bloco.querySelectorAll(`[data-dif="${chave}"]`).forEach((e) => (e.textContent = texto));
  preencher("ano", manifesto.periodos.find((p) => p.id === cad.periodo_comparacao)?.rotulo ?? cad.periodo_comparacao);
  preencher("faixa", formatar(cad.diferenca.faixa_parecidos, 0));
  preencher("ocupados", formatar(d.ocupados, 0));
  preencher("censo", formatar(d.censo_2022, 0));
  preencher("retrato", String(cad.retrato).split("-").reverse().join("/"));
  preencher("setores_sem", `${formatar(d.setores_sem_domicilios, 0)} ${d.setores_sem_domicilios === 1 ? "setor" : "setores"}`);
  preencher("familias_sem", `${formatar(100 * d.familias_sem_domicilios, 2)}%`);
  preencher("min_familias", formatar(cad.min_familias, 0));
  const geo = textoGeorreferenciadas(cad.georreferenciadas);
  if (geo) preencher("georreferenciadas", geo);
  bloco.hidden = false;
}

/**
 * Textos de Agrupamentos e Cadastro Único: só para pacotes que os trazem; os
 * números das regras vêm do pacote (SPEC_00 §8).
 */
async function renderizarTextosAnalises(manifesto, origem) {
  const caixa = $("met-analises");
  if (!caixa) return;
  if (!temAnalises(manifesto)) {
    caixa.remove();
    return;
  }
  const [lisa, cad] = await Promise.all([carregarJSON(origem, "lisa.json"), carregarJSON(origem, "cadunico.json")]);
  const preencher = (seletor, texto) => caixa.querySelectorAll(seletor).forEach((e) => (e.textContent = texto));
  preencher('[data-lisa="permutacoes"]', formatar(lisa.parametros.permutacoes, 0));
  preencher('[data-lisa="q"]', `${formatar(100 * lisa.parametros.q, 0)}%`);
  preencher('[data-lisa="min_domicilios"]', formatar(lisa.parametros.min_domicilios, 0));
  preencher('[data-cad="min_familias"]', formatar(cad.min_familias, 0));
  preencher('[data-cad="ano"]', manifesto.periodos.find((p) => p.id === cad.periodo_comparacao)?.rotulo ?? cad.periodo_comparacao);
  preencher('[data-cad="limiar_forte"]', formatar(cad.regra.limiar_forte, 1));
  preencher('[data-cad="limiar_parcial"]', formatar(cad.regra.limiar_parcial, 1));
  const NOME = { coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };
  caixa.querySelector("#met-quadro-cadunico tbody").innerHTML = cad.indicadores
    .map((i) => `<tr><th scope="row">${NOME[i.componente] ?? escapar(i.componente)}</th><td>${escapar(i.rotulo)}</td></tr>`)
    .join("");
  renderizarTextoDiferenca(caixa.querySelector("#met-cadunico-diferenca"), manifesto, cad);
  caixa.dataset.pronto = "true";
}

/**
 * "O modelo em cada cidade" — função pura (testável sem DOM). Tudo vem do
 * modelo.json da edição padrão de cada cidade.
 */
export function componentesComPeso(resumo) {
  return [...new Set(resumo.colunas.map((c) => c.componente))];
}

export function montarModeloCidadesHtml(resumo, componenteAtivo = componentesComPeso(resumo)[0]) {
  const { treino } = resumo;
  // Peso das variáveis: um componente por vez (decisão de Julio, 30/11); as cidades em colunas.
  const colunas = resumo.colunas.filter((c) => c.componente === componenteAtivo);
  const variaveis = resumo.variaveis.filter((v) => colunas.some((c) => v.pesos[c.id] != null));
  if (!treino.length) return `<p class="empty">Nenhuma cidade com modelo publicado.</p>`;
  const fmtInt = (v) => (v == null ? "—" : formatar(v, 0));
  const linhasTreino = treino
    .map((t) => {
      const desenho = t.usado
        ? `${escapar(t.desenho)}: ${fmtInt(t.nVariaveis)} variáveis${t.nContinuas ? `, ${fmtInt(t.nContinuas)} delas do território` : ""}`
        : `<b>sem modelo</b> (vale a taxa única). Testado: ${escapar(t.desenho)}. Motivo: ${escapar(t.motivo)}`;
      const motor = t.motor ? `${escapar(String(t.motor).toUpperCase())}${t.versao ? ` ${escapar(t.versao)}` : ""}` : "—";
      return `<tr data-componente="${t.componente}" data-cidade="${escapar(t.cidadeId)}"><th scope="row">${CLAB[t.componente]}</th><td>${escapar(t.cidade)}</td><td>${desenho}</td><td class="num">${fmtInt(t.domicilios)}</td><td class="num">${fmtInt(t.areas)}</td><td class="num">${fmtInt(t.dobras)}</td><td>${motor}</td></tr>`;
    })
    .join("");
  const tabelaTreino = `<div class="tabela-rolavel"><table class="ponte" id="met-modelo-treino"><thead><tr><th>Componente</th><th>Cidade</th><th>Desenho usado</th><th>Domicílios da amostra no treino</th><th>Áreas de ponderação</th><th>Partes da validação</th><th>Motor e versão</th></tr></thead><tbody>${linhasTreino}</tbody></table></div>`;

  const celula = (v) =>
    v == null
      ? `<td class="num vazio">—</td>`
      : `<td class="num"><span class="peso-barra" style="--w:${Math.max(0, Math.min(100, v)).toFixed(1)}%"></span>${v < 0.1 ? "< 0,1" : formatar(v, 1)}%</td>`;
  const somaTerritorio = {};
  for (const c of colunas) {
    const t = variaveis.filter((v) => v.territorio && v.pesos[c.id] != null);
    somaTerritorio[c.id] = t.length ? t.reduce((s, v) => s + v.pesos[c.id], 0) : null;
  }
  const temTerritorio = Object.values(somaTerritorio).some((v) => v != null);
  const linhasPeso = variaveis
    .map((v) => `<tr data-variavel="${escapar(v.variavel)}"${v.territorio ? ' class="territorio"' : ""}><th scope="row">${resumo.curvasLiberadas ? `<button type="button" class="link-curva" data-variavel="${escapar(v.variavel)}" aria-haspopup="dialog" title="Ver a curva">${escapar(v.rotulo)}</button>` : escapar(v.rotulo)}${v.territorio ? ` <span class="sub">(território)</span>` : ""}</th>${colunas.map((c) => celula(v.pesos[c.id])).join("")}</tr>`)
    .join("");
  const linhaSoma = temTerritorio
    ? `<tr class="soma-territorio"><th scope="row">território, soma</th>${colunas.map((c) => celula(somaTerritorio[c.id])).join("")}</tr>`
    : "";
  const comps = componentesComPeso(resumo);
  const seletor = `<div class="seg" role="group" aria-label="Componente do peso das variáveis" id="met-modelo-comp">${comps
    .map((c) => `<button type="button" data-v="${c}" aria-pressed="${c === componenteAtivo}">${CLAB[c]}</button>`)
    .join("")}</div>`;
  const tabelaPesos = colunas.length
    ? `<div class="tabela-rolavel"><table class="ponte tabela-pesos" id="met-modelo-pesos" data-componente="${componenteAtivo}"><thead><tr><th scope="col">Variável${resumo.curvasLiberadas ? ' <span class="sub">(clique para ver a curva)</span>' : ""}</th>${colunas.map((c) => `<th scope="col">${escapar(c.cidade)}</th>`).join("")}</tr></thead><tbody>${linhasPeso}${linhaSoma}</tbody></table></div>`
    : `<p class="empty">Nenhum componente usa modelo.</p>`;

  // Avisos de leitura. A frase das variáveis diferentes só aparece quando os conjuntos diferem.
  const avisos = [];
  if (componenteAtivo === "onus") avisos.push(
    "No ônus, o modelo prevê quem <b>pode ter</b> ônus (inquilino em área urbana, com renda do domicílio até 3 salários mínimos), não quem gasta mais de 30% da renda com aluguel: essa parte é feita depois, pela parte com ônus de cada área."
  );
  for (const componente of [componenteAtivo]) {
    const usados = treino.filter((t) => t.componente === componente && t.usado);
    if (usados.length > 1 && new Set(usados.map((t) => t.nVariaveis)).size > 1) {
      avisos.push(`Os pesos não se comparam direto entre cidades quando as variáveis diferem: ${CLAB[componente].toLowerCase()} usa ${usados.map((t) => `${fmtInt(t.nVariaveis)} em ${escapar(t.cidade)}`).join(" e ")}. Uma variável a mais divide o peso com as outras.`);
    }
  }
  avisos.push("Peso não é causa: diz quanto o modelo usa a variável para separar os domicílios com déficit dos sem déficit, não que ela provoque o déficit.");
  if (componenteAtivo === "coabitacao") avisos.push("Na coabitação, a espécie do domicílio inclui o cômodo, que faz parte da própria definição do déficit; parte do peso dessa variável vem daí.");
  if (variaveis.some((v) => /\bFCU\b/.test(v.rotulo))) avisos.push("FCU: favelas e comunidades urbanas, na delimitação do IBGE (Instituto Brasileiro de Geografia e Estatística).");
  return `<h4>Treino</h4><div class="como-ler">Partes da validação: as áreas de ponderação são divididas em grupos; cada grupo fica uma vez de fora do treino e serve de prova. Os números da prova estão em Confiabilidade.</div>${tabelaTreino}<h4 style="margin-top:14px">Peso das variáveis</h4><div class="como-ler">Quanto cada variável pesa dentro do modelo de cada cidade, em % da soma dos pesos do modelo (cada coluna soma 100%). "—": a variável não entra naquele modelo.${resumo.curvasLiberadas ? " Clique no nome de uma variável para ver a curva: quanto cada categoria soma ou tira." : ""}</div>${seletor}${tabelaPesos}${resumo.curvasLiberadas ? "" : '<p class="sub" id="met-curvas-aviso">As curvas (quanto cada categoria soma ou tira) aparecem quando as edições de todas as cidades esconderem as categorias com menos de 30 domicílios da amostra.</p>'}<ul class="avisos-modelo">${avisos.map((a) => `<li>${a}</li>`).join("")}</ul>`;
}

/** Quadro das medidas de qualidade: esconde as que o pacote não traz e acerta a contagem no texto. */
function ajustarQuadroQualidade(manifesto) {
  const quadro = $("met-quadro-qualidade");
  if (!quadro) return;
  quadro.querySelectorAll("tr[data-contrato-min]").forEach((tr) => {
    if (!contratoAoMenos(manifesto, tr.dataset.contratoMin)) tr.remove();
  });
  const n = quadro.querySelectorAll("tbody tr").length;
  const PALAVRA = { 6: "seis", 7: "sete", 8: "oito", 9: "nove", 10: "dez" };
  const el = $("met-n-medidas");
  if (el) el.textContent = PALAVRA[n] ?? String(n);
}

/** Lê o modelo.json da edição padrão de cada cidade pública e monta a seção. */
async function renderizarModeloCidades(el, catalogo) {
  if (!el) return;
  const cidades = (
    await Promise.all(
      dominiosPublicos(catalogo).map(async (d) => {
        const edicao = d.edicoes.find((e) => e.padrao) ?? d.edicoes[0];
        if (!edicao) return null;
        const [modelo, manifesto] = await Promise.all([
          carregarJSON(edicao.origem, "modelo.json").catch(() => null),
          carregarJSON(edicao.origem, "manifesto.json").catch(() => null),
        ]);
        // categorias.json (contrato 1.5): só pede se o manifesto o declarar.
        const categorias = "categorias.json" in (manifesto?.arquivos ?? {})
          ? await carregarJSON(edicao.origem, "categorias.json").catch(() => null)
          : null;
        return modelo ? { id: d.conjunto_id, nome: NOME_DOMINIO[d.conjunto_id] ?? d.nome, edicao: edicao.edicao, modelo, categorias } : null;
      })
    )
  ).filter(Boolean);
  const resumo = resumoModeloCidades(cidades);
  let ativo = componentesComPeso(resumo)[0];
  const desenhar = () => {
    el.innerHTML = montarModeloCidadesHtml(resumo, ativo);
  };
  desenhar();
  el.addEventListener("click", (e) => {
    const botaoComp = e.target.closest("#met-modelo-comp button[data-v]");
    if (botaoComp) {
      ativo = botaoComp.dataset.v;
      desenhar();
      el.querySelector(`#met-modelo-comp button[data-v="${ativo}"]`)?.focus();
      return;
    }
    const botaoCurva = e.target.closest("button.link-curva");
    if (botaoCurva) abrirCurva(dadosCurva(cidades, ativo, botaoCurva.dataset.variavel), botaoCurva);
  });
  el.dataset.pronto = "true";
}

/** "20261113" → "13/11/2026". */
function dataVersao(v) {
  const m = String(v).match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
}

/** Pop-up da curva de uma variável (Metodologia). */
function abrirCurva(dados, origem) {
  const fundo = $("met-curva-backdrop");
  if (!fundo) return;
  $("met-curva-titulo").textContent = `${dados.rotulo}: ${CLAB[dados.componente].toLowerCase()}`;
  const notas = [
    dados.continua
      ? "No território, o valor é a média da área de ponderação (AP); todos os hexágonos da AP recebem o mesmo ponto da curva."
      : 'Categoria com "sem curva" numa cidade: pouca amostra ali (escondida por sigilo) ou categoria que não existe naquele modelo.',
    ...(dados.continua
      ? []
      : dados.prefixo
        ? [`Todas as categorias começam por "${dados.prefixo}"; passe o mouse ou toque na linha para ler o nome inteiro.`]
        : []),
    ...(dados.continua
      ? []
      : dados.versao
        ? [`Nomes do dicionário do IBGE dos dados por setor (versão de ${dataVersao(dados.versao)}); na caixa do nome inteiro, o código da categoria vem entre parênteses.`]
        : Object.values(dados.nomeCategoria ?? {}).some((n) => n.nome)
          ? []
          : ["As categorias aparecem com o código do dicionário do IBGE."]),
  ];
  $("met-curva-nota").innerHTML = notas.map((n) => `<span>${n}</span>`).join(" ");
  fundo.removeAttribute("hidden");
  desenharCurva($("met-curva-grafico"), dados);
  const fechar = () => {
    fundo.setAttribute("hidden", "");
    document.removeEventListener("keydown", tecla);
    origem?.focus();
  };
  const tecla = (e) => {
    if (e.key === "Escape") fechar();
  };
  $("met-curva-fechar").onclick = fechar;
  fundo.onclick = (e) => {
    if (e.target === fundo) fechar();
  };
  document.addEventListener("keydown", tecla);
  $("met-curva-fechar").focus();
}

export async function iniciarMetodologia() {
  const painel = $("met-pipeline");
  if (!painel) return;

  const catalogo = await carregarJSON(".", "catalogo.json");
  const { edicao } = escolherDominioEEdicao(catalogo);
  const [manifesto, pipeline, modelo, configTexto] = await Promise.all([
    carregarJSON(edicao.origem, "manifesto.json"),
    carregarJSON(edicao.origem, "pipeline.json"),
    carregarJSON(edicao.origem, "modelo.json"),
    carregarTexto("textos/metodologia/grupos_pipeline.yml"),
  ]);
  const config = analisarYamlSimples(configTexto);

  renderizarPipeline(painel, pipeline, manifesto, config);
  renderizarParametros($("met-parametros"), manifesto);
  ajustarQuadroQualidade(manifesto);
  await Promise.all([renderizarTextosAnalises(manifesto, edicao.origem), renderizarModeloCidades($("met-modelo-cidades"), catalogo)]);
  // Chegada pelo link "Como cada medida funciona" (Resultados): o grafo, desenhado
  // acima do quadro, muda a altura da página; rola de novo até o quadro.
  if (["#medidas-de-qualidade", "#agrupamentos", "#cadastro-unico", "#modelo-em-cada-cidade"].includes(window.location.hash)) $(window.location.hash.slice(1))?.scrollIntoView();
  await renderizarRastreio($("met-rastreio"), manifesto, edicao.origem, __VERSAO_SITE__);
  renderizarInterna($("met-interna"), modelo);
}
