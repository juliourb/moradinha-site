// Painéis do tema Agrupamentos e os blocos "Comunidade" e "Cadastro Único"
// usados também no painel do hexágono. Nada aqui diz por que o déficit está
// alto num lugar: mostra os números que fizeram o lugar ser marcado.
import { formatar, formatarPercentual } from "../util/formato.js";
import { escapar } from "../util/escapar.js";
import { instalarAjudas, ligarDicaPorAtributos, attr } from "./ajuda.js";
import { COMPONENTES_BASE } from "../dados/calculo.js";
import { NOME_CLASSE, COR_CLASSE, grupoEmFoco, percentual, textoChance } from "../dados/analises.js";

export const CLAB = { total: "Total", coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };
const DE_COMPONENTE = { total: "total", coabitacao: "de coabitação", onus: "de ônus", precariedade: "de precariedade" };

const rotuloDo = (manifesto, id) => manifesto.periodos.find((p) => p.id === id)?.rotulo ?? id;
const nGrupos = (n, tipo) => `${formatar(n, 0)} ${n === 1 ? `grupo ${tipo}` : `grupos ${tipo}s`}`;
/** Fração → percentual; abaixo de 10% ganha uma casa, para não virar "0 %". */
const pct = (f, casas = null) => {
  if (f == null) return "—";
  const v = 100 * f;
  if (casas != null) return formatarPercentual(v, casas);
  if (v > 0 && v < 0.1) return "menos de 0,1 %";
  return formatarPercentual(v, v > 0 && v < 10 ? 1 : 0);
};

// Um grupo pequeno é uma parte ínfima da cidade: nunca escrever "0,0 %" para ela.
const parteDaCidade = (parte, todo) => {
  const v = percentual(parte, todo);
  return v != null && v > 0 && v < 0.1 ? "menos de 0,1 %" : formatarPercentual(v, 1);
};

/** Painel de resposta (à direita do mapa) no tema Agrupamentos. */
export function renderizarRespostaGrupos(elementos, estado, analises, manifesto, aoClicarCartao, enderecoMetodologia) {
  const medida = estado.medida === "relativo" ? "relativo" : "absoluto";
  elementos.lab.textContent = `Agrupamentos · ${CLAB[estado.componente]} · ${medida} · ${rotuloDo(manifesto, estado.periodo)}`;
  const m = analises?.resumo(estado.componente, estado.medida, estado.periodo);
  if (!m) {
    elementos.big.textContent = analises ? "—" : "carregando…";
    elementos.range.innerHTML = "";
    elementos.pills.innerHTML = "";
    elementos.cards.innerHTML = "";
    return;
  }
  elementos.big.textContent = nGrupos(m.altos.n_grupos, "alto");
  const frases = [];
  if (m.altos.n_hex) {
    frases.push(`${m.altos.n_grupos === 1 ? "Reúne" : "Reúnem"} <b>${pct(m.altos.frac_domicilios)}</b> dos domicílios e <b>${pct(m.altos.frac_deficit)}</b> do déficit ${DE_COMPONENTE[estado.componente]} (${formatar(m.altos.n_hex, 0)} hexágonos).`);
  } else {
    frases.push("Nenhum hexágono ficou alto o bastante, junto com os vizinhos, para formar um grupo.");
  }
  frases.push(`Baixos: ${nGrupos(m.baixos.n_grupos, "baixo")}, com ${pct(m.baixos.frac_domicilios)} dos domicílios e ${pct(m.baixos.frac_deficit)} do déficit.`);
  if (m.periodo_referencia !== estado.periodo && m.frac_ja_marcados_referencia != null) {
    const ref = rotuloDo(manifesto, m.periodo_referencia);
    frases.push(
      m.mesmos_lugares_referencia
        ? `São <b>os mesmos lugares</b> marcados em ${ref}.`
        : `${pct(m.frac_ja_marcados_referencia)} dos hexágonos marcados já estavam marcados, do mesmo tipo, em ${ref}.`
    );
  }
  if (enderecoMetodologia) frases.push(`<a href="${attr(enderecoMetodologia)}">Como os grupos são marcados</a>`);
  elementos.range.innerHTML = frases.join("<br>");
  elementos.pills.innerHTML = m.n_fora ? `<span class="pill info">${formatar(m.n_fora, 0)} hexágonos fora do cálculo (menos de 1 domicílio ou sem valor)</span>` : "";
  elementos.cards.innerHTML = COMPONENTES_BASE.map((c) => {
    const r = analises.resumo(c, estado.medida, estado.periodo);
    return `<button type="button" class="card" data-c="${c}" aria-pressed="${estado.componente === c}"><div class="k">${CLAB[c]}</div><div class="v num">${
      r ? formatar(r.altos.n_grupos, 0) : "—"
    }</div><div class="k">${r?.altos.n_grupos === 1 ? "grupo alto" : "grupos altos"}</div></button>`;
  }).join("");
  elementos.cards.querySelectorAll(".card").forEach((b) => {
    b.onclick = () => aoClicarCartao(estado.componente === b.dataset.c ? "total" : b.dataset.c);
  });
}

/** Bloco "Comunidade": nomes das favelas e comunidades urbanas que tocam os hexágonos. */
export function blocoComunidade(comunidades, hexes, onde) {
  if (!comunidades?.total) return "";
  const nomes = [...new Set(hexes.flatMap((h) => comunidades.noHexagono(h)))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
  const lista = nomes.length
    ? `<ul class="lista-comunidades" tabindex="0" aria-label="Nomes das comunidades">${nomes.map((n) => `<li>${escapar(n)}</li>`).join("")}</ul>`
    : `<p class="note">Nenhuma favela ou comunidade urbana do IBGE (Instituto Brasileiro de Geografia e Estatística) toca ${onde}.</p>`;
  const contagem = nomes.length > 1 ? ` (${formatar(nomes.length, 0)})` : "";
  return `<div class="bloco bloco-comunidade"><div class="sub titulo-bloco">Comunidade${contagem}</div>${
    nomes.length ? `<div class="note">Favelas e comunidades urbanas que tocam ${onde}, pelo contorno do mapa.</div>` : ""
  }${lista}</div>`;
}

/**
 * Bloco "Cadastro Único".
 * @param {object} analises
 * @param {Map} valores indicador → {base, familias, fracao, domicilios?}
 * @param {number|null} domicilios domicílios do ano de comparação na mesma área
 * @param {string} rotuloArea "no hexágono" | "no grupo"
 * @param {object} manifesto
 */
export function blocoCadunico(analises, valores, domicilios, rotuloArea, manifesto) {
  const cad = analises?.cadunico;
  if (!cad) return "";
  const ano = rotuloDo(manifesto, cad.periodo_comparacao);
  const cidade = new Map(cad.dominio.map((d) => [d.indicador, d]));
  const consideradas = valores.get("consideradas")?.base ?? 0;
  const cobertura = percentual(consideradas, domicilios);
  const coberturaCidade = percentual(cidade.get("consideradas")?.familias_base, cad.cobertura.domicilios);
  const linhas = cad.indicadores
    .map((ind) => {
      const v = valores.get(ind.id);
      const c = cidade.get(ind.id);
      const aqui = v?.fracao == null ? `<span class="note" title="menos de ${cad.min_familias} famílias">poucas famílias</span>` : pct(v.fracao, 1);
      const dica = v?.fracao == null
        ? `menos de ${formatar(cad.min_familias, 0)} famílias: percentual não publicado`
        : `${formatar(v.familias, 0)} de ${formatar(v.base, 0)} famílias ${rotuloArea}`;
      return `<tr data-dica-titulo="${attr(ind.rotulo)}" data-dica-valor="${attr(dica)}" data-dica-base="${attr(`cidade: ${pct(c?.fracao, 1)}`)}"><td>${escapar(ind.rotulo)}<div class="note">compare com ${CLAB[ind.componente].toLowerCase()}</div></td><td class="num">${aqui}</td><td class="num">${pct(c?.fracao, 1)}</td></tr>`;
    })
    .join("");
  return `<div class="bloco bloco-cadunico"><div class="sub titulo-bloco">Cadastro Único (${ano})</div>
    <div class="note">Parte das famílias do cadastro de programas sociais (Ministério do Desenvolvimento e Assistência Social) em cada situação. Não entrou no modelo.</div>
    <table class="tabela-cad"><thead><tr><th></th><th>${rotuloArea.replace(/^n[oa] /, "")}</th><th>cidade</th></tr></thead><tbody>${linhas}</tbody></table>
    <div class="note">Cobertura: ${formatar(consideradas, 0)} famílias consideradas ${rotuloArea}${
      cobertura == null ? "" : ` (${formatar(cobertura, 0)} por 100 domicílios; cidade: ${formatar(coberturaCidade, 0)})`
    }.</div></div>`;
}

/** Hexágono do grupo com o maior valor: destino do seletor "ir para o grupo". */
function hexRepresentante(grupo, mapaHex) {
  const alto = grupo.classe === "alto_alto";
  return grupo.hexes.reduce((melhor, h) => {
    const v = mapaHex.get(h)?.valor ?? (alto ? -Infinity : Infinity);
    const vm = mapaHex.get(melhor)?.valor ?? (alto ? -Infinity : Infinity);
    return (alto ? v > vm : v < vm) ? h : melhor;
  }, grupo.hexes[0]);
}

function blocoHexagono(estado, mapaHex, resumo, linha, apMap) {
  if (!linha) {
    return `<div class="bloco bloco-hex"><div class="sub titulo-bloco">Hexágono</div><p class="empty">Clique num hexágono do mapa ou do gráfico "Por que foi marcado" para ver os números dele.</p></div>`;
  }
  const r = mapaHex.get(linha.h3);
  const relativo = estado.medida === "relativo";
  const f = (v) => (v == null ? "—" : relativo ? formatarPercentual(v, 1) : `${formatar(v, 1)} domicílios`);
  const classe = r?.classe ?? "fora";
  const cabeca = `<div class="sub titulo-bloco">Hexágono <span class="num">${linha.h3}</span></div>
    <div class="pills"><span class="pill classe-hex"><span class="sw" style="background:${COR_CLASSE[classe]};border-color:${COR_CLASSE[classe]}"></span> ${NOME_CLASSE[classe]}</span></div>
    <div class="note">${escapar(apMap.get(linha.apCod)?.ap_nome ?? linha.apCod)} · ${escapar(linha.municipioNome)}</div>`;
  if (classe === "fora") {
    return `<div class="bloco bloco-hex">${cabeca}<p class="note">Fora do cálculo: menos de 1 domicílio ou sem valor neste período.</p></div>`;
  }
  return `<div class="bloco bloco-hex">${cabeca}
    <dl class="num porque"><dt>Valor do hexágono</dt><dd>${f(r.valor)}</dd><dt>Média dos ${formatar(r.nVizinhos, 0)} vizinhos</dt><dd>${f(r.vizinhos)}</dd><dt>Média da cidade (por hexágono)</dt><dd>${f(resumo?.media)}</dd><dt>Chance de acontecer por sorteio</dt><dd>${textoChance(r.p, formatar)}</dd></dl>
    <div class="note">${
      r.grupo
        ? "Foi marcado porque ele e os vizinhos fogem juntos da média da cidade de um jeito que o sorteio quase nunca repete."
        : r.classe === "sem_marca"
          ? "Não foi marcado: um arranjo assim aparece com facilidade quando os valores são sorteados entre os hexágonos."
          : "Atípico: o valor dele vai para um lado e o dos vizinhos para o outro."
    }</div></div>`;
}

/**
 * Painel de clique no tema Agrupamentos: Grupo, Comunidade, Cadastro Único e Hexágono.
 */
export function renderizarPainelGrupo(el, estado, { analises, manifesto, linhas, apMap, comunidades, aoSelecionar }) {
  if (!analises) {
    el.innerHTML = `<h2>Grupo</h2><p class="empty">Carregando os agrupamentos…</p>`;
    return;
  }
  const { componente, medida, periodo } = estado;
  const grupos = analises.grupos(componente, medida, periodo, linhas, apMap);
  const mapaHex = analises.mapa(componente, medida, periodo);
  const resumo = analises.resumo(componente, medida, periodo);
  const linha = estado.selecionado ? linhas.get(estado.selecionado) : null;
  const { grupo, escolhido } = grupoEmFoco(grupos, estado.selecionado);
  const blocoHex = blocoHexagono(estado, mapaHex, resumo, linha, apMap);
  if (!grupo) {
    el.innerHTML = `<h2>Grupo</h2><p class="empty">Este mapa não tem nenhum grupo.</p>${blocoHex}`;
    return;
  }
  const serie = analises.serie(componente, medida, periodo, grupo.classe, grupo.grupo);
  const doGrupo = (c) => serie.get(`${periodo}|${c}`);
  const g = doGrupo(componente);
  const cidade = analises.cidade(periodo, componente);
  const taxa = (x) => percentual(x?.absoluto, x?.domicilios);
  const somaComp = COMPONENTES_BASE.reduce((s, c) => s + (doGrupo(c)?.absoluto ?? 0), 0);
  const composicao = COMPONENTES_BASE.map((c) => {
    const a = doGrupo(c)?.absoluto;
    return `<dt>${CLAB[c]}</dt><dd>${a == null ? "—" : `${formatar(a, 0)} (${formatarPercentual(percentual(a, somaComp), 0)})`}</dd>`;
  }).join("");
  const aviso = linha && !escolhido ? `<p class="note aviso-foco">O hexágono escolhido não faz parte de um grupo. Abaixo, o primeiro grupo da lista.</p>` : "";
  const opcoes = grupos.map((x) => `<option value="${x.id}" ${x.id === grupo.id ? "selected" : ""}>${escapar(x.nome)} (${formatar(x.hexes.length, 0)} hex.)</option>`).join("");

  const cad = analises.cadGrupo(componente, medida, periodo, grupo.classe, grupo.grupo);
  el.innerHTML = `<h2 class="titulo-grupo"><span class="sw" style="background:${COR_CLASSE[grupo.classe]};border-color:${COR_CLASSE[grupo.classe]}"></span> ${escapar(grupo.nome)}</h2>
    <label class="ir-grupo">Ir para o grupo <select id="f1-sel-grupo">${opcoes}</select></label>
    ${aviso}
    <div class="bloco bloco-grupo"><div class="sub titulo-bloco">Grupo em ${rotuloDo(manifesto, periodo)}</div>
      <dl class="num"><dt>Hexágonos</dt><dd>${formatar(grupo.hexes.length, 0)}</dd>
      <dt>Domicílios</dt><dd>${g?.domicilios == null ? "—" : `${formatar(g.domicilios, 0)} (${parteDaCidade(g.domicilios, cidade?.domicilios)} da cidade)`}</dd>
      <dt>Déficit ${DE_COMPONENTE[componente]}</dt><dd>${g?.absoluto == null ? "—" : `${formatar(g.absoluto, 0)} (${parteDaCidade(g.absoluto, cidade?.absoluto)} da cidade)`}</dd>
      <dt>Por 100 domicílios</dt><dd>${formatar(taxa(g), 1)} (cidade: ${formatar(taxa(cidade), 1)})</dd></dl>
      <div class="sub">Composição do grupo</div><dl class="num">${composicao}</dl>
      <div class="note">Soma dos hexágonos do grupo, sem faixa de 95%. O contorno é aproximado: segue os hexágonos.</div></div>
    ${blocoComunidade(comunidades, grupo.hexes, "o grupo")}
    ${blocoCadunico(analises, cad, cad.get("consideradas")?.domicilios ?? null, "no grupo", manifesto)}
    ${blocoHex}`;
  el.querySelector("#f1-sel-grupo").onchange = (e) => {
    const alvo = grupos.find((x) => x.id === e.target.value);
    if (alvo) aoSelecionar(hexRepresentante(alvo, mapaHex));
  };
  instalarAjudas(el);
  ligarDicaPorAtributos(el);
}
